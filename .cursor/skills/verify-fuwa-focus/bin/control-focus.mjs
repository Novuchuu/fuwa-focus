#!/usr/bin/env node
/**
 * Drive Fuwa Focus at http://localhost:1420 and wrap the checks the repo already has.
 * This is not a test runner. `verify` runs `npm run verify` in app/ and `cargo test` in sibling fuwa-core.
 */
import { spawn, execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(import.meta.url);
const SKILL_ROOT = path.resolve(path.dirname(SCRIPT), '..');
const REPO = path.resolve(SKILL_ROOT, '..', '..', '..');
const APP = path.join(REPO, 'app');
const CORE_SRC = path.resolve(REPO, '..', 'fuwa-core', 'src');
const CORE_RUST = path.resolve(REPO, '..', 'fuwa-core', 'rust');
const EVIDENCE = path.join(SKILL_ROOT, 'evidence');
const TMP = path.join(os.tmpdir(), 'fuwa-focus-verify');
const DATA_DIR = path.join(TMP, 'data');
const SOCK = path.join(TMP, 'control.sock');
const RUN_FILE = path.join(TMP, 'run.json');
const FAIL_FILE = path.join(TMP, 'failed.json');
const ENGINE_PID = path.join(TMP, 'engine.pid');
const ENGINE_LOG = path.join(TMP, 'engine.log');
const PAGE_URL = 'http://localhost:1420/';
const PORT = 1420;
const TITLE = 'Fuwa Focus';

function dailyDataDir() {
  if (process.platform === 'win32') {
    const base = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(base, 'app.fuwafocus');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'app.fuwafocus');
  }
  const base = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  return path.join(base, 'app.fuwafocus');
}

const DAILY = dailyDataDir();

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function out(obj) {
  process.stdout.write(JSON.stringify(obj, null, 2) + '\n');
}

function fail(message, extra = {}) {
  out({ ok: false, error: message, ...extra });
  process.exit(1);
}

function parseFlags(args) {
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith('--')) throw new Error(`unexpected argument ${a}`);
    const key = a.slice(2);
    const next = args[i + 1];
    if (next === undefined || next.startsWith('--')) flags[key] = true;
    else {
      flags[key] = next;
      i++;
    }
  }
  return flags;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function cmdline(pid) {
  try {
    return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').replace(/\0/g, ' ').trim();
  } catch {
    try {
      return execFileSync('ps', ['-p', String(pid), '-o', 'args='], { encoding: 'utf8' }).trim();
    } catch {
      return '';
    }
  }
}

function alive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function portPid(port) {
  try {
    const text = execFileSync('ss', ['-ltnpH', `sport = :${port}`], { encoding: 'utf8' });
    const m = text.match(/pid=(\d+)/);
    if (m) return Number(m[1]);
  } catch {
    /* ss missing or empty */
  }
  try {
    const text = execFileSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], { encoding: 'utf8' });
    const line = text.trim().split('\n').find(Boolean);
    return line ? Number(line) : null;
  } catch {
    return null;
  }
}

function isInTree(root, pid) {
  if (!root || !pid) return false;
  if (root === pid) return true;
  let text = '';
  try {
    text = execFileSync('ps', ['-eo', 'pid=,ppid='], { encoding: 'utf8' });
  } catch {
    return false;
  }
  const children = new Map();
  for (const line of text.split('\n')) {
    const [p, parent] = line.trim().split(/\s+/).map(Number);
    if (!p || !parent) continue;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(p);
  }
  const stack = [root];
  const seen = new Set();
  while (stack.length) {
    const cur = stack.pop();
    if (seen.has(cur)) continue;
    seen.add(cur);
    for (const child of children.get(cur) || []) {
      if (child === pid) return true;
      stack.push(child);
    }
  }
  return false;
}

function fingerprint(dir) {
  if (!fs.existsSync(dir)) return { exists: false, sha256: null, files: 0 };
  const files = [];
  const walk = (d) => {
    for (const name of fs.readdirSync(d)) {
      const p = path.join(d, name);
      const st = fs.lstatSync(p);
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) walk(p);
      else if (st.isFile()) files.push(p);
    }
  };
  walk(dir);
  files.sort();
  const hash = crypto.createHash('sha256');
  for (const file of files) {
    hash.update(file);
    hash.update(fs.readFileSync(file));
  }
  return { exists: true, sha256: hash.digest('hex'), files: files.length };
}

function sameFingerprint(a, b) {
  return !!a && !!b && a.exists === b.exists && a.sha256 === b.sha256 && a.files === b.files;
}

function assertIsolated(dataDir) {
  const data = path.resolve(dataDir);
  const daily = path.resolve(DAILY);
  if (data === daily || data.startsWith(daily + path.sep) || daily.startsWith(data + path.sep)) {
    throw new Error(`isolated data dir ${data} overlaps the daily data dir ${daily}`);
  }
}

function assertDaily(recorded, where) {
  const now = fingerprint(DAILY);
  if (recorded && !sameFingerprint(recorded, now)) {
    throw new Error(
      `daily data dir ${DAILY} changed during ${where}. Verification must not touch it. before=${JSON.stringify(recorded)} after=${JSON.stringify(now)}`
    );
  }
  return now;
}

function evidencePath(p) {
  if (!p) throw new Error('missing --path');
  const abs = path.resolve(REPO, p);
  const root = path.resolve(EVIDENCE);
  if (abs !== root && !abs.startsWith(root + path.sep)) {
    throw new Error(`refusing to write outside ${root}: ${abs}`);
  }
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  return abs;
}

function logLine(entry) {
  fs.mkdirSync(EVIDENCE, { recursive: true });
  fs.appendFileSync(path.join(EVIDENCE, 'commands.log'), JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n');
}

function tail(file, n = 50) {
  try {
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    return lines.slice(-n).join('\n');
  } catch {
    return '';
  }
}

function gitRev(dir) {
  try {
    return execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
}

function appVersion() {
  return JSON.parse(fs.readFileSync(path.join(APP, 'package.json'), 'utf8')).version;
}

function requireCore() {
  if (!fs.existsSync(path.join(CORE_SRC, 'saver.svelte.ts'))) {
    throw new Error(
      `fuwa-core is not next to fuwa-focus (expected ${CORE_SRC}). Clone https://github.com/Novuchuu/fuwa-core so app/'s @fuwa/core alias resolves. Do not point this run at another app's tree.`
    );
  }
}

function help() {
  process.stdout.write(`control-focus drives Fuwa Focus at ${PAGE_URL} on an isolated browser profile.

The daily data dir (${DAILY}, including backups/) is never the profile. If it changes, the command fails.

  control-focus launch
  control-focus doctor
  control-focus browser click --role button --name "Nice to meet you!"
  control-focus browser click --role button --name "Next without a name"
  control-focus browser click --role button --name "Hana it is!"
  control-focus browser click --role button --name "Reading"
  control-focus browser click --role button --name "Add Reading"
  control-focus browser click --role button --name "Got it"
  control-focus browser click --role button --name "Look around first"
  control-focus browser storage --key fuwa-focus-v1 --contains "Reading" --path .cursor/skills/verify-fuwa-focus/evidence/first-habit/storage-before.json
  control-focus browser reload
  control-focus browser click --role button --name "Habits"
  control-focus browser click --role button --name "Edit"
  control-focus browser wait --role button --name "Mark Reading done today"
  control-focus browser snapshot --aria --path .cursor/skills/verify-fuwa-focus/evidence/first-habit/after-reload.aria.txt
  control-focus browser screenshot --path .cursor/skills/verify-fuwa-focus/evidence/first-habit/after-reload.png --role button --name "Mark Reading done today"
  control-focus cleanup
  control-focus verify

Paths are relative to the fuwa-focus repo root and must stay inside the evidence directory.
Run from anywhere. Every command prints JSON. verify wraps app/ npm run verify and sibling fuwa-core cargo test.
`);
}

function send(cmd, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const sock = net.createConnection(SOCK);
    const timer = setTimeout(() => {
      sock.destroy();
      reject(new Error('control socket timed out. If the page is stuck, run control-focus cleanup and launch again.'));
    }, timeoutMs);
    let buf = '';
    sock.on('connect', () => sock.write(JSON.stringify(cmd) + '\n'));
    sock.on('data', (d) => {
      buf += d.toString();
      const i = buf.indexOf('\n');
      if (i >= 0) {
        clearTimeout(timer);
        sock.end();
        try {
          resolve(JSON.parse(buf.slice(0, i)));
        } catch (e) {
          reject(e);
        }
      }
    });
    sock.on('error', (err) => {
      clearTimeout(timer);
      if (err.code === 'ENOENT' || err.code === 'ECONNREFUSED') {
        reject(new Error('Focus is not launched for verification. Run control-focus launch first.'));
      } else reject(err);
    });
  });
}

async function clientBrowser(args) {
  const [sub, ...rest] = args;
  if (!sub) fail('usage: control-focus browser <click|fill|wait|press|reload|name|storage|snapshot|screenshot>');
  const flags = parseFlags(rest);
  const cmd = { cmd: sub, ...flags };
  const timeout = sub === 'reload' ? 180000 : 30000;
  let res;
  try {
    res = await send(cmd, timeout);
  } catch (e) {
    logLine({ cmd: sub, ok: false, error: e.message });
    fail(e.message);
  }
  logLine({ cmd: sub, ...res });
  out(res);
  if (!res.ok) process.exit(1);
}

function doctor() {
  const problems = [];
  let run = null;
  if (!fs.existsSync(RUN_FILE)) problems.push('no verification run is recorded. Run control-focus launch.');
  else {
    try {
      run = readJson(RUN_FILE);
    } catch {
      problems.push(`could not read ${RUN_FILE}`);
    }
  }
  if (run) {
    if (!alive(run.pid) || !cmdline(run.pid).includes('--engine')) problems.push(`engine pid ${run.pid} is not the verification engine`);
    const listener = portPid(PORT);
    if (!listener) problems.push(`nothing is listening on port ${PORT}`);
    else if (!isInTree(run.pid, listener) && !isInTree(run.vitePid, listener)) {
      problems.push(`port ${PORT} is taken by pid ${listener} (${cmdline(listener) || 'unknown'}), which this run did not start. It was left alone.`);
    }
    try {
      assertIsolated(run.dataDir);
    } catch (e) {
      problems.push(e.message);
    }
    if (!fs.existsSync(run.dataDir)) problems.push(`isolated data dir is missing: ${run.dataDir}`);
    try {
      assertDaily(run.dailyFingerprint, 'doctor');
    } catch (e) {
      problems.push(e.message);
    }
    if (appVersion() !== run.version) problems.push(`app version is ${appVersion()} but this run launched ${run.version}`);
  }
  const report = {
    ok: false,
    url: PAGE_URL,
    port: PORT,
    dataDir: run?.dataDir ?? null,
    dailyDataDir: DAILY,
    dailyUntouched: true,
    version: run?.version ?? null,
    revision: run?.revision ?? null,
    coreRevision: run?.coreRevision ?? null,
    pid: run?.pid ?? null,
    auth: 'none'
  };
  if (problems.length) {
    report.dailyUntouched = !problems.some((p) => p.includes('daily data dir'));
    report.problems = problems;
    logLine({ cmd: 'doctor', ...report });
    out(report);
    process.exit(1);
  }
  return send({ cmd: 'status' }, 10000).then((status) => {
    if (!status.ok) problems.push(status.error || 'status failed');
    if (status.title !== TITLE) problems.push(`document title is ${JSON.stringify(status.title)}, expected ${TITLE}`);
    if (!status.url || !status.url.startsWith('http://localhost:1420')) problems.push(`page url is ${status.url}`);
    if (status.text && String(status.text).includes('already open')) problems.push('page says Fuwa Focus is already open in another window');
    report.title = status.title;
    report.pageUrl = status.url;
    report.stored = status.stored;
    report.ok = problems.length === 0;
    report.problems = problems;
    logLine({ cmd: 'doctor', ...report });
    out(report);
    if (!report.ok) process.exit(1);
  }).catch((e) => {
    report.problems = [e.message];
    logLine({ cmd: 'doctor', ...report });
    out(report);
    process.exit(1);
  });
}

function reclaimStale() {
  const pid = fs.existsSync(ENGINE_PID) ? Number(fs.readFileSync(ENGINE_PID, 'utf8')) : null;
  if (pid && alive(pid) && cmdline(pid).includes('--engine')) {
    fail(`a verification engine is already running (pid ${pid}). Run control-focus cleanup before launching another.`);
  }
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
  for (const file of [SOCK, RUN_FILE, FAIL_FILE, ENGINE_PID]) {
    fs.rmSync(file, { force: true });
  }
}

function ffmpegReady() {
  const root = path.join(os.homedir(), '.cache', 'ms-playwright');
  if (!fs.existsSync(root)) return false;
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop();
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      if (fs.statSync(p).isDirectory()) stack.push(p);
      else if (name.startsWith('ffmpeg')) return true;
    }
  }
  return false;
}

async function launch() {
  requireCore();
  if (!ffmpegReady()) {
    fail('session video needs Playwright ffmpeg. From the repo root run: npx --prefix .cursor/skills/verify-fuwa-focus playwright install ffmpeg');
  }
  reclaimStale();
  const listener = portPid(PORT);
  if (listener) {
    fail(`port ${PORT} is already taken by pid ${listener} (${cmdline(listener) || 'unknown'}). Refusing to start a second Focus. This process was left alone. Free http://localhost:${PORT} and run control-focus launch again.`);
  }
  assertIsolated(DATA_DIR);
  const dailyBefore = fingerprint(DAILY);
  fs.mkdirSync(TMP, { recursive: true });
  fs.writeFileSync(path.join(TMP, 'daily-before.json'), JSON.stringify(dailyBefore));
  const engine = spawn(process.execPath, [SCRIPT, '--engine'], {
    detached: true,
    stdio: 'ignore',
    cwd: REPO,
    env: process.env
  });
  engine.unref();
  const deadline = Date.now() + 180000;
  while (Date.now() < deadline) {
    if (fs.existsSync(RUN_FILE)) {
      const run = readJson(RUN_FILE);
      assertDaily(run.dailyFingerprint, 'launch');
      const result = {
        ok: true,
        url: PAGE_URL,
        dataDir: run.dataDir,
        dailyDataDir: DAILY,
        dailyUntouched: true,
        version: run.version,
        revision: run.revision,
        coreRevision: run.coreRevision,
        pid: run.pid,
        ready: run.ready
      };
      logLine({ cmd: 'launch', ...result });
      out(result);
      return;
    }
    if (fs.existsSync(FAIL_FILE)) {
      const failed = readJson(FAIL_FILE);
      logLine({ cmd: 'launch', ok: false, error: failed.error });
      fail(failed.error || 'launch failed', { log: tail(ENGINE_LOG) });
    }
    if (!alive(engine.pid)) {
      logLine({ cmd: 'launch', ok: false, error: 'engine exited before ready' });
      fail('verification engine exited before Focus was usable', { log: tail(ENGINE_LOG) });
    }
    await sleep(200);
  }
  if (alive(engine.pid) && cmdline(engine.pid).includes('--engine')) {
    try { process.kill(engine.pid, 'SIGTERM'); } catch { /* already gone */ }
  }
  logLine({ cmd: 'launch', ok: false, error: 'timed out' });
  fail('timed out waiting for Fuwa Focus to become usable at http://localhost:1420/', { log: tail(ENGINE_LOG) });
}

async function cleanup() {
  let run = null;
  if (fs.existsSync(RUN_FILE)) {
    try { run = readJson(RUN_FILE); } catch { /* recorded state is unreadable; still stop the engine */ }
  }
  let dailyProblem = '';
  if (run?.dailyFingerprint) {
    try { assertDaily(run.dailyFingerprint, 'cleanup'); }
    catch (e) { dailyProblem = e.message; }
  }
  let shutdownError = '';
  if (fs.existsSync(SOCK)) {
    try {
      const res = await send({ cmd: 'shutdown' }, 20000);
      if (!res.ok) shutdownError = res.error || 'shutdown failed';
      if (res.videoError) shutdownError = shutdownError || res.videoError;
    } catch (e) {
      shutdownError = e.message;
    }
  }
  const pid = fs.existsSync(ENGINE_PID) ? Number(fs.readFileSync(ENGINE_PID, 'utf8')) : run?.pid;
  if (pid && alive(pid)) {
    const line = cmdline(pid);
    if (line.includes('control-focus') && line.includes('--engine')) {
      try { process.kill(pid, 'SIGTERM'); } catch { /* already gone */ }
      for (let i = 0; i < 20 && alive(pid); i++) await sleep(100);
      if (alive(pid)) {
        try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ }
      }
    }
  }
  if (run?.vitePid && alive(run.vitePid) && cmdline(run.vitePid).includes('npm')) {
    try { process.kill(-run.vitePid, 'SIGTERM'); } catch { /* group already gone */ }
  }
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
  for (const file of [SOCK, RUN_FILE, FAIL_FILE, ENGINE_PID]) fs.rmSync(file, { force: true });
  let afterProblem = '';
  if (run?.dailyFingerprint) {
    try { assertDaily(run.dailyFingerprint, 'cleanup'); }
    catch (e) { afterProblem = e.message; }
  }
  const evidence = fs.existsSync(EVIDENCE) ? fs.readdirSync(EVIDENCE) : [];
  const result = {
    ok: !dailyProblem && !afterProblem && !shutdownError,
    dailyDataDir: DAILY,
    dailyUntouched: !dailyProblem && !afterProblem,
    evidenceDir: EVIDENCE,
    evidenceRemains: evidence,
    error: dailyProblem || afterProblem || shutdownError || undefined
  };
  logLine({ cmd: 'cleanup', ...result });
  out(result);
  if (!result.ok) process.exit(1);
}

function rustcNewerThan184() {
  try {
    const text = execFileSync('rustc', ['+stable', '--version'], { encoding: 'utf8' });
    const m = text.match(/rustc (\d+)\.(\d+)/);
    if (!m) return false;
    const major = Number(m[1]);
    const minor = Number(m[2]);
    return major > 1 || (major === 1 && minor >= 85);
  } catch {
    return false;
  }
}

function runCmd(cmd, args, cwd, env) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(cmd, args, { cwd, env, stdio: ['ignore', 'inherit', 'inherit'] });
    child.on('error', (err) => resolve({ code: 127, ms: Date.now() - started, error: err.message }));
    child.on('exit', (code) => resolve({ code: code ?? 1, ms: Date.now() - started }));
  });
}

async function verify() {
  requireCore();
  if (!fs.existsSync(path.join(APP, 'node_modules'))) {
    fail(`dependencies are missing in ${APP}. Run npm ci there, then control-focus verify.`);
  }
  const env = { ...process.env };
  delete env.TAURI_DEV_HOST;
  const dailyBefore = fingerprint(DAILY);
  const plan = await runCmd('npm', ['run', 'verify'], APP, env);
  let cargo = { code: 1, ms: 0, error: '' };
  if (!rustcNewerThan184()) {
    cargo.error = 'fuwa-core uses Rust edition 2024, which needs rustc 1.85 or newer. Install stable with rustup and run control-focus verify again. This command did not fall back to a different test runner.';
  } else {
    cargo = await runCmd('cargo', ['+stable', 'test'], CORE_RUST, env);
  }
  const result = {
    ok: plan.code === 0 && cargo.code === 0,
    plan: { cmd: 'npm run verify', cwd: APP, exit: plan.code, seconds: Math.round(plan.ms / 10) / 100 },
    core: { cmd: 'cargo +stable test', cwd: CORE_RUST, exit: cargo.code, seconds: Math.round(cargo.ms / 10) / 100, error: cargo.error || undefined },
    node: process.version,
    dailyDataDir: DAILY,
    dailyUntouched: true
  };
  try { assertDaily(dailyBefore, 'verify'); }
  catch (e) {
    result.ok = false;
    result.dailyUntouched = false;
    result.dailyError = e.message;
  }
  logLine({ cmd: 'verify', ...result });
  out(result);
  if (!result.ok) process.exit(1);
}

async function engine() {
  fs.mkdirSync(TMP, { recursive: true });
  fs.writeFileSync(ENGINE_PID, String(process.pid));
  const log = fs.createWriteStream(ENGINE_LOG, { flags: 'w' });
  const note = (s) => log.write(s + '\n');
  let vite = null;
  let context = null;
  let page = null;
  let shutting = false;
  const dailyBefore = fs.existsSync(path.join(TMP, 'daily-before.json'))
    ? readJson(path.join(TMP, 'daily-before.json'))
    : fingerprint(DAILY);

  function die(error) {
    const short = String(error).slice(0, 1500);
    note(short);
    fs.writeFileSync(FAIL_FILE, JSON.stringify({ ok: false, error: short }));
    shutdown(error).finally(() => process.exit(1));
  }

  async function shutdown(why) {
    if (shutting) return { ok: true, already: true };
    shutting = true;
    note(`shutdown: ${why || 'requested'}`);
    let videoError = '';
    const videoDest = path.join(EVIDENCE, 'session.webm');
    let saving = null;
    try {
      if (page?.video()) {
        fs.mkdirSync(EVIDENCE, { recursive: true });
        saving = page.video().saveAs(videoDest);
      }
      if (context) {
        await context.close();
        context = null;
      }
      if (saving) await saving;
      if (fs.existsSync(videoDest)) {
        for (const name of fs.readdirSync(EVIDENCE)) {
          if (/^[a-f0-9]{32}\.webm$/.test(name)) fs.rmSync(path.join(EVIDENCE, name), { force: true });
        }
      }
    } catch (e) {
      videoError = e.message;
      note(`video: ${videoError}`);
    }
    if (vite && vite.pid && alive(vite.pid)) {
      try { process.kill(-vite.pid, 'SIGTERM'); } catch { /* group already gone */ }
      await sleep(400);
      if (alive(vite.pid)) {
        try { process.kill(-vite.pid, 'SIGKILL'); } catch { /* group already gone */ }
      }
    }
    fs.rmSync(DATA_DIR, { recursive: true, force: true });
    fs.rmSync(SOCK, { force: true });
    fs.rmSync(RUN_FILE, { force: true });
    fs.rmSync(ENGINE_PID, { force: true });
    let dailyError = '';
    try { assertDaily(dailyBefore, 'engine shutdown'); }
    catch (e) { dailyError = e.message; }
    return { ok: !dailyError && !videoError, error: dailyError || videoError || undefined, video: fs.existsSync(videoDest) ? videoDest : undefined, evidence: EVIDENCE };
  }

  process.on('SIGTERM', () => { shutdown('signal').finally(() => process.exit(0)); });

  try {
    requireCore();
    assertIsolated(DATA_DIR);
    fs.rmSync(DATA_DIR, { recursive: true, force: true });
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const listener = portPid(PORT);
    if (listener) throw new Error(`port ${PORT} is already taken by pid ${listener}. Refusing to start.`);
    const env = { ...process.env };
    delete env.TAURI_DEV_HOST;
    vite = spawn('npm', ['run', 'dev'], { cwd: APP, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env });
    vite.stdout.on('data', (d) => log.write(d));
    vite.stderr.on('data', (d) => log.write(d));
    vite.on('exit', (code) => {
      if (!shutting) die(`dev server exited (${code}) before shutdown. ${tail(ENGINE_LOG)}`);
    });
    const httpDeadline = Date.now() + 180000;
    let up = false;
    while (Date.now() < httpDeadline) {
      if (vite.exitCode != null) throw new Error('dev server exited before it accepted connections');
      try {
        const res = await fetch('http://127.0.0.1:1420/');
        if (res.ok) { up = true; break; }
      } catch { /* not up yet */ }
      await sleep(250);
    }
    if (!up) throw new Error('timed out waiting for the dev server on 127.0.0.1:1420. Vite strictPort means this run will not switch ports.');
    const { chromium } = await import('playwright');
    const browserOpts = {
      headless: true,
      viewport: { width: 460, height: 820 },
      recordVideo: { dir: EVIDENCE, size: { width: 460, height: 820 } },
      args: [
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--disable-background-networking',
        '--disable-component-update',
        '--disable-sync',
        '--no-first-run',
        '--disable-default-apps',
        '--host-resolver-rules=MAP localhost 127.0.0.1'
      ]
    };
    try {
      context = await chromium.launchPersistentContext(DATA_DIR, { ...browserOpts, channel: 'chrome' });
    } catch (e) {
      note(`channel chrome failed: ${e.message}`);
      context = await chromium.launchPersistentContext(DATA_DIR, { ...browserOpts, executablePath: '/usr/bin/google-chrome-stable' });
    }
    page = context.pages()[0] || await context.newPage();
    page.setDefaultTimeout(15000);
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    async function waitForShell() {
      const hello = page.getByRole('button', { name: 'Nice to meet you!', exact: true });
      const habits = page.getByRole('button', { name: 'Habits', exact: true });
      const already = page.getByRole('heading', { name: 'Fuwa Focus is already open' });
      await Promise.race([
        hello.waitFor({ state: 'visible', timeout: 30000 }),
        habits.waitFor({ state: 'visible', timeout: 30000 }),
        already.waitFor({ state: 'visible', timeout: 30000 })
      ]);
      if (await already.isVisible().catch(() => false)) {
        throw new Error('Fuwa Focus is already open in another window. This profile is not a fresh run.');
      }
    }
    await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: 180000 });
    await page.locator('[aria-busy="true"]').waitFor({ state: 'detached', timeout: 30000 }).catch(() => {});
    await waitForShell();
    await page.getByRole('button', { name: 'Nice to meet you!', exact: true }).waitFor({ state: 'visible', timeout: 5000 });
    const seeded = await page.evaluate(() => localStorage.getItem('fuwa-focus-v1') || '');
    if (seeded.includes('"onboarded":true')) throw new Error('isolated profile already finished onboarding. Launch must start from an empty data dir.');
    if ((await page.title()) !== TITLE) throw new Error(`document title is ${JSON.stringify(await page.title())}`);
    const here = new URL(page.url());
    if (here.hostname !== 'localhost' || here.port !== '1420') throw new Error(`landed on ${page.url()} instead of ${PAGE_URL}`);
    if (pageErrors.length) throw new Error(`page error: ${pageErrors.join('; ')}`);
    assertDaily(dailyBefore, 'ready');
    const ready = 'Onboarding is usable: Nice to meet you! is visible, the document title is Fuwa Focus, and the isolated profile has not finished onboarding.';
    const run = {
      pid: process.pid,
      vitePid: vite.pid,
      dataDir: DATA_DIR,
      dailyDataDir: DAILY,
      dailyFingerprint: dailyBefore,
      url: PAGE_URL,
      version: appVersion(),
      revision: gitRev(REPO),
      coreRevision: gitRev(path.resolve(REPO, '..', 'fuwa-core')),
      ready,
      startedAt: new Date().toISOString()
    };
    fs.writeFileSync(RUN_FILE, JSON.stringify(run, null, 2));
    note(`ready ${ready}`);

    const locator = (flags) => {
      if (!flags.role || !flags.name) throw new Error('need --role and --name');
      return page.getByRole(flags.role, { name: flags.name, exact: !!flags.exact });
    };
    const one = async (flags) => {
      const loc = locator(flags);
      const n = await loc.count();
      if (n !== 1) throw new Error(`expected 1 ${flags.role} named ${JSON.stringify(flags.name)}${flags.exact ? ' (exact)' : ''}, found ${n}`);
      return loc;
    };
    const assertHere = () => {
      const u = new URL(page.url());
      if (u.hostname !== 'localhost' || u.port !== '1420') throw new Error(`page is ${page.url()}, expected ${PAGE_URL}`);
    };

    let queue = Promise.resolve();
    const enqueue = (fn) => {
      const run = queue.then(fn, fn);
      queue = run.then(() => {}, () => {});
      return run;
    };

    await new Promise((resolve, reject) => {
      fs.rmSync(SOCK, { force: true });
      const server = net.createServer((sock) => {
        let buf = '';
        sock.on('data', (d) => {
          buf += d.toString();
          let i;
          while ((i = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, i);
            buf = buf.slice(i + 1);
            enqueue(async () => {
              let res;
              try {
                const req = JSON.parse(line);
                assertDaily(dailyBefore, req.cmd || 'command');
                if (req.cmd === 'shutdown') {
                  res = await shutdown('cleanup');
                  sock.write(JSON.stringify(res) + '\n');
                  server.close();
                  resolve();
                  return;
                }
                if (req.cmd === 'status') {
                  assertHere();
                  const stored = await page.evaluate(() => localStorage.getItem('fuwa-focus-v1'));
                  const text = await page.locator('body').innerText();
                  res = { ok: true, title: await page.title(), url: page.url(), stored: !!stored, text: text.slice(0, 400), dataDir: DATA_DIR };
                } else if (req.cmd === 'click') {
                  assertHere();
                  await (await one(req)).click();
                  res = { ok: true };
                } else if (req.cmd === 'fill') {
                  assertHere();
                  if (typeof req.value !== 'string') throw new Error('need --value');
                  await (await one(req)).fill(req.value);
                  res = { ok: true };
                } else if (req.cmd === 'press') {
                  assertHere();
                  if (!req.key) throw new Error('need --key');
                  await page.keyboard.press(req.key);
                  res = { ok: true, key: req.key };
                } else if (req.cmd === 'reload') {
                  await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
                  await page.locator('[aria-busy="true"]').waitFor({ state: 'detached', timeout: 30000 }).catch(() => {});
                  await waitForShell();
                  assertHere();
                  res = { ok: true, title: await page.title(), url: page.url() };
                } else if (req.cmd === 'wait') {
                  assertHere();
                  const timeout = Number(req.timeout || 15000);
                  if (req.text) {
                    await page.getByText(req.text, { exact: !!req.exact }).first().waitFor({ state: 'visible', timeout });
                    res = { ok: true, text: req.text };
                  } else {
                    await (await one(req)).waitFor({ state: 'visible', timeout });
                    res = { ok: true, role: req.role, name: req.name };
                  }
                } else if (req.cmd === 'name') {
                  assertHere();
                  const loc = await one(req);
                  const snap = await loc.ariaSnapshot();
                  res = { ok: true, snapshot: snap };
                } else if (req.cmd === 'storage') {
                  assertHere();
                  if (req.key !== 'fuwa-focus-v1') throw new Error('only the fuwa-focus-v1 localStorage key is part of this harness');
                  if (req.contains) {
                    await page.waitForFunction((needle) => (localStorage.getItem('fuwa-focus-v1') || '').includes(needle), req.contains, { timeout: 8000 });
                  }
                  const raw = await page.evaluate(() => localStorage.getItem('fuwa-focus-v1'));
                  if (!raw) throw new Error('fuwa-focus-v1 localStorage is empty. The save has not landed. Do not reload yet.');
                  const saved = JSON.parse(raw);
                  const habits = (saved.habits || []).map((h) => ({ name: h.name, goal: h.goal, mins: h.mins, arch: h.arch || 0 }));
                  const sessions = (saved.sessions || []).map((s) => ({ m: s.m, at: s.at }));
                  if (req.path) fs.writeFileSync(evidencePath(req.path), JSON.stringify(saved, null, 2));
                  res = { ok: true, path: req.path, onboarded: !!saved.onboarded, habits, sessions };
                } else if (req.cmd === 'snapshot') {
                  assertHere();
                  if (!req.aria) throw new Error('snapshot requires --aria');
                  const body = await page.locator('body').ariaSnapshot();
                  const text = `document-title: ${await page.title()}\nurl: ${page.url()}\n---\n${body}\n`;
                  const file = evidencePath(req.path);
                  fs.writeFileSync(file, text);
                  res = { ok: true, path: file, title: await page.title() };
                } else if (req.cmd === 'screenshot') {
                  assertHere();
                  if (req.role && req.name) await (await one(req)).scrollIntoViewIfNeeded();
                  const file = evidencePath(req.path);
                  await page.screenshot({ path: file, type: 'png' });
                  res = { ok: true, path: file, title: await page.title(), url: page.url() };
                } else {
                  throw new Error(`unknown browser command ${req.cmd}`);
                }
                if (pageErrors.length) throw new Error(`page error: ${pageErrors.splice(0).join('; ')}`);
              } catch (e) {
                res = { ok: false, error: e.message };
              }
              if (!sock.destroyed) sock.write(JSON.stringify(res) + '\n');
            });
          }
        });
      });
      server.on('error', reject);
      server.listen(SOCK, () => note(`listening ${SOCK}`));
    });
    process.exit(0);
  } catch (e) {
    die(e.message || String(e));
  }
}

const argv = process.argv.slice(2);
if (argv[0] === '--engine') {
  engine();
} else {
  const cmd = argv[0] || 'help';
  const rest = argv.slice(1);
  const wrap = (p) => Promise.resolve(p).catch((e) => fail(e.message || String(e)));
  if (cmd === 'help' || cmd === '--help' || cmd === '-h') help();
  else if (cmd === 'launch') wrap(launch());
  else if (cmd === 'doctor') wrap(doctor());
  else if (cmd === 'browser') wrap(clientBrowser(rest));
  else if (cmd === 'cleanup') wrap(cleanup());
  else if (cmd === 'verify') wrap(verify());
  else fail(`unknown command ${cmd}. Run control-focus --help.`);
}
