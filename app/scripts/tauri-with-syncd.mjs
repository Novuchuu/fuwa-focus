/**
 * `build-all.bat` and the desktop updater both run `npm run tauri build`, not a separate desktop script.
 * Stage fuwa-syncd before that build so the NSIS installer contains fuwa-syncd.exe.
 * An Android compile also asks for a sidecar named with the phone's target triple. Those files are empty
 * placeholders: the helper is a Windows program, and the phone uses its own alarm. They are not shipped
 * as the Windows helper.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = dirname(dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);

if (args[0] === 'build') {
  const staged = spawnSync('npm', ['run', 'build:syncd'], {
    cwd: app,
    stdio: 'inherit',
    shell: true,
  });
  if (staged.status !== 0) process.exit(staged.status ?? 1);
}

if (args[0] === 'android') {
  const dest = join(app, 'src-tauri', 'binaries');
  mkdirSync(dest, { recursive: true });
  for (const triple of [
    'aarch64-linux-android',
    'armv7-linux-androideabi',
    'i686-linux-android',
    'x86_64-linux-android',
  ]) {
    writeFileSync(join(dest, `fuwa-syncd-${triple}`), '');
  }
}

const bin = join(app, 'node_modules', '.bin', process.platform === 'win32' ? 'tauri.cmd' : 'tauri');
const run = spawnSync(bin, args, {
  cwd: app,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
process.exit(run.status ?? 1);
