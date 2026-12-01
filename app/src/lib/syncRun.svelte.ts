/*
 * Running a sync (the networking is in fuwa_core::p2p, combining the data in sync.ts).
 *
 * The phone starts every sync: it gets the PC's data, combines it with its own, sends the result, and both save
 * it. Then pictures and sounds each side is missing are copied across. The PC only answers (startSyncHost).
 *
 * With "Sync on this Wi-Fi" on, the phone syncs when the app opens or comes back, every few minutes while it's
 * open, and shortly after something changes (startAutoSync); and always from Sync now.
 *
 * Versions: each sync starts with both sides' app version and data format (fuwa_core::p2p). Only the same format syncs;
 * otherwise the Sync page says which device should update, and a phone can get the update from a PC that has it.
 */
import { S, sanitize, saveNow, onChange } from './store.svelte';
import { syncedPart, withSynced, merge, same, sameNamed, combineHabits, whatCame, cameText, type SyncData } from './sync';
import { applyMoves } from './habitMerge';
import { wanted, loadMine } from './mine.svelte';
import type { AppState } from './types';
import {
  canSync,
  onDesktopApp,
  syncPeers,
  syncOpen,
  syncSend,
  syncFinish,
  syncCancel,
  syncReply,
  syncSetName,
  deviceName,
  onSyncEvent,
  syncMe,
  syncGetUpdate,
  installUpdate,
  pcTrayStatus,
  type SyncPeer
} from './native';

export const sync = $state({
  peers: [] as SyncPeer[],
  /** The id of the device being synced with right now. */
  busy: '',
  /** The last sync's outcome, for the Sync page. */
  msg: '',
  /** PC: a phone asking to pair, waiting for an answer. */
  ask: null as { id: string; name: string } | null,
  /** Phone, first sync: habits with the same name on both devices, to combine or keep apart (SyncSheets). */
  combine: null as null | { id: string; rows: CombineRow[] },
  /** Phone: how the first sync with a device came out, shown once. */
  result: null as null | { petals: number; mine: number; theirs: number; combined: string[]; apart: string[] },
  /** Devices whose first sync is waiting for the person (it isn't done quietly in the background). */
  waiting: [] as string[],
  /** This device's app version and data format. */
  me: { version: '', format: 1 },
  /** What the last sync brought to this device, and from which device (for the line that drops down from the top). */
  came: null as null | { from: string; text: string; at: number },
  /** Phone: "Update from the PC" under way or just done. */
  update: null as null | { id: string; got: number; total: number; step: 'copying' | 'allow' | 'error'; msg: string }
});

/** "0.10.2" > "0.9.0". Compares the dotted numbers; anything else counts as 0. */
export function newerVersion(a: string, b: string): boolean {
  const pa = a.split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = b.split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  }
  return false;
}

/**
 * How another device's version stands against this one's. 'update-me': it has a newer data format, so this
 * device must update to sync. 'update-them': it has an older format and must update. 'newer': same format, a
 * newer app it can hand over (phone, from a PC that has it). '' when nothing needs saying.
 */
export function versionState(p: SyncPeer, me = sync.me): 'update-me' | 'update-them' | 'newer' | '' {
  if (!p.format || !p.version) return '';
  if (p.format > me.format) return 'update-me';
  if (p.format < me.format) return 'update-them';
  if (p.apk && me.version && newerVersion(p.version, me.version)) return 'newer';
  return '';
}

/**
 * The newest Fuwa Focus on any paired device (or one a paired device heard of), when it's newer than this one:
 * which version, which device has it, and the paired PC that can send it to this phone (when there is one).
 * `must`: this device can't sync with it until it updates.
 */
export function newestElsewhere(peers = sync.peers, me = sync.me): { version: string; by: string; from: SyncPeer | null; must: boolean } | null {
  if (!me.version) return null;
  let best: { version: string; by: string; from: SyncPeer | null; must: boolean } | null = null;
  for (const p of peers) {
    const seen: [string, string][] = [[p.version, p.name]];
    if (p.best_v) seen.push([p.best_v, p.best_by || p.name]);
    for (const [v, by] of seen) {
      if (!v || !newerVersion(v, me.version)) continue;
      if (!best || newerVersion(v, best.version)) best = { version: v, by, from: null, must: false };
    }
  }
  if (!best) return null;
  const b = best;
  b.from = peers.find((p) => p.apk && p.version === b.version) ?? null;
  b.must = peers.some((p) => versionState(p, me) === 'update-me');
  return b;
}

/** A paired device with an older Fuwa Focus than this one (the oldest), or null. */
export function olderElsewhere(peers = sync.peers, me = sync.me): SyncPeer | null {
  if (!me.version) return null;
  return peers.filter((p) => p.version && newerVersion(me.version, p.version)).sort((a, b) => (newerVersion(a.version, b.version) ? 1 : -1))[0] ?? null;
}

export interface CombineRow {
  name: string;
  mine: string;
  theirs: string;
  mineSays: string;
  theirsSays: string;
}

const AUTO_KEY = 'fuwa-sync-auto';
/** "Sync on this Wi-Fi" is per device, and on unless turned off. */
export const autoSync = $state({ on: readAuto() });
function readAuto(): boolean {
  try {
    return localStorage.getItem(AUTO_KEY) !== 'off';
  } catch {
    return true;
  }
}
export function setAutoSync(on: boolean): void {
  autoSync.on = on;
  try {
    localStorage.setItem(AUTO_KEY, on ? 'on' : 'off');
  } catch {
    /* kept for this run only */
  }
}

let meLoaded = false;
export async function refreshPeers(): Promise<void> {
  if (!meLoaded) {
    const m = await syncMe();
    if (m) sync.me = m;
    meLoaded = !!m;
  }
  sync.peers = await syncPeers();
  /* PC: the tray menu's line about the phone. */
  if (onDesktopApp()) {
    const last = [...sync.peers].sort((a, b) => b.last - a.last)[0];
    if (last?.last) pcTrayStatus(`${last.name} synced at ${new Date(last.last).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`);
  }
}

/**
 * Phone: "Update from the PC". Copies the phone app over Wi-Fi (sync.update shows how far), then hands it to
 * Android, which asks the person and only accepts it if it is signed like this app.
 */
export async function updateFromPc(id: string): Promise<void> {
  if (sync.update?.step === 'copying') return;
  sync.update = { id, got: 0, total: 0, step: 'copying', msg: '' };
  try {
    const path = await syncGetUpdate(id, (got, total) => {
      if (sync.update) Object.assign(sync.update, { got, total });
    });
    const r = installUpdate(path);
    if (r === 'ok') sync.update = null;
    else if (r === 'allow') sync.update = { id, got: 0, total: 0, step: 'allow', msg: 'Allow Fuwa Focus to install updates, then come back and tap Update again.' };
    else throw new Error("Android didn't open the update.");
  } catch (e) {
    sync.update = { id, got: 0, total: 0, step: 'error', msg: (e as Error).message };
  }
}

const snapshot = (): AppState => $state.snapshot(S) as AppState;
/** Data from the other device, cleaned like a backup before anything uses it. */
const clean = (text: string): SyncData => syncedPart(sanitize({ ...JSON.parse(text), onboarded: true }));

/** Put the combined data in place, keeping this device's own settings and the running timer. */
function apply(d: SyncData): void {
  const now = snapshot();
  const linked = now.habits.find((h) => h.id === now.link)?.name;
  Object.assign(S, sanitize(withSynced(now, d)), { run: now.run, onboarded: true });
  /* The picked habit is this device's own: if it was merged away on the other device, follow it. */
  applyMoves(S);
  /* A habit combined with the other device's may have taken that device's id: keep the timer on it. */
  if (linked && !S.habits.some((h) => h.id === S.link)) S.link = S.habits.find((h) => h.name === linked)?.id ?? '';
}

/** Note what a sync brought here, if anything. */
function noteCame(id: string, before: SyncData, after: SyncData): void {
  const text = cameText(whatCame(before, after));
  if (!text) return;
  const from = sync.peers.find((p) => p.id === id)?.name || 'your other device';
  sync.came = { from, text, at: Date.now() };
}

/** "14 sessions · 9 notes" for one side of a habit pair. */
function says(d: SyncData, id: string): string {
  const s = d.sessions.filter((x) => x.h === id).length;
  const n = d.notes.filter((x) => x.h === id).length;
  const part = (k: number, one: string) => (k === 1 ? '1 ' + one : k + ' ' + one + 's');
  return [part(s, 'session'), n ? part(n, 'note') : ''].filter(Boolean).join(' · ');
}

/* ---------- the phone ---------- */

/**
 * Sync with one paired device. Throws a message fit to show. Returns 'ask' when it's the first sync and some
 * habits have the same name on both devices: the person picks which to combine (sync.combine), then this runs
 * again with `combine` (the other device's habit id → this device's). With `quiet` (background syncs) it
 * leaves that first sync for when the person is there.
 */
export async function syncWith(id: string, opts: { combine?: Record<string, string>; quiet?: boolean } = {}): Promise<'done' | 'ask' | 'skip'> {
  if (sync.busy) return 'skip';
  sync.busy = id;
  try {
    if (!(await saveNow())) throw new Error("This device couldn't save, so it didn't sync.");
    let got: Awaited<ReturnType<typeof syncOpen>>;
    try {
      got = await syncOpen(id);
    } catch (e) {
      /* Different data formats: nothing was exchanged. The Sync page shows who should update. */
      if ((e as Error).message.startsWith('VERSION ')) {
        sync.msg = '';
        return 'skip';
      }
      throw e;
    }
    let merged: SyncData;
    const mine = syncedPart(snapshot());
    let first: { mine: number; theirs: number; pairs: Record<string, string>; rows: { name: string; theirs: string }[] } | null = null;
    try {
      const base = got.base ? clean(got.base) : null;
      let theirs = clean(got.data);
      if (!base) {
        const pairs = sameNamed(mine, theirs);
        if (pairs.length && !opts.combine) {
          syncCancel();
          if (opts.quiet) {
            if (!sync.waiting.includes(id)) sync.waiting = [...sync.waiting, id];
            return 'skip';
          }
          sync.combine = { id, rows: pairs.map((p) => ({ ...p, mineSays: says(mine, p.mine), theirsSays: says(theirs, p.theirs) })) };
          return 'ask';
        }
        first = { mine: mine.petals, theirs: theirs.petals, pairs: opts.combine ?? {}, rows: pairs };
        theirs = combineHabits(theirs, opts.combine ?? {});
      }
      merged = merge(base, mine, theirs, Object.values(first?.pairs ?? {}));
    } catch {
      syncCancel();
      throw new Error("The PC's data couldn't be read.");
    }
    const text = JSON.stringify(merged);
    await syncSend(text);
    /* The PC has it now. Anything changed here meanwhile (a session that just finished) goes on top of the result
       and travels at the next sync. */
    const now = syncedPart(snapshot());
    apply(same(now, mine) ? merged : merge(mine, now, merged));
    noteCame(id, mine, merged);
    if (!(await saveNow())) throw new Error("Synced, but this device couldn't save. Free up some space.");
    const files = await syncFinish(text, [...wanted()]);
    if (files) await loadMine();
    sync.msg = '';
    sync.waiting = sync.waiting.filter((x) => x !== id);
    if (first)
      sync.result = {
        petals: merged.petals,
        mine: first.mine,
        theirs: first.theirs,
        combined: first.rows.filter((r) => first?.pairs[r.theirs]).map((r) => r.name),
        apart: first.rows.filter((r) => !first?.pairs[r.theirs]).map((r) => r.name)
      };
    return 'done';
  } finally {
    sync.busy = '';
    await refreshPeers();
  }
}

let lastAuto = 0;
/** Quietly sync with every paired device that's reachable. At most every two minutes. */
export async function autoSyncNow(): Promise<void> {
  if (!canSync() || onDesktopApp() || !autoSync.on || sync.busy || Date.now() - lastAuto < 120_000) return;
  lastAuto = Date.now();
  await refreshPeers();
  for (const p of sync.peers) {
    if (versionState(p) === 'update-me' || versionState(p) === 'update-them') continue;
    try {
      await syncWith(p.id, { quiet: true });
    } catch {
      /* not home, or the PC's app is closed: try again next time */
    }
  }
}

/**
 * Phone, while the app is open: sync every few minutes, and about 20 seconds after a change (a session
 * finished, a note saved) so the PC has it soon. Returns a function that stops.
 */
export function startAutoSync(): () => void {
  if (!canSync() || onDesktopApp()) return () => {};
  const visible = () => typeof document === 'undefined' || document.visibilityState === 'visible';
  const every = setInterval(() => visible() && autoSyncNow(), 3 * 60_000);
  let soon: ReturnType<typeof setTimeout> | null = null;
  const stopHook = onChange(() => {
    if (!autoSync.on || !sync.peers.length) return;
    if (soon) clearTimeout(soon);
    soon = setTimeout(() => {
      soon = null;
      /* A change made right after a sync still goes over: the two-minute gap is only for the timed ones. */
      if (visible() && !sync.busy && Date.now() - lastAuto > 30_000) {
        lastAuto = 0;
        autoSyncNow();
      }
    }, 20_000);
  });
  return () => {
    clearInterval(every);
    if (soon) clearTimeout(soon);
    stopHook();
  };
}

/* ---------- the PC ---------- */

/**
 * Answer the devices that connect to this one. The PC always did; phones do too (while the app is open), so two
 * phones can sync with each other, and changes travel across every device like a small mesh. Only one sync runs
 * at a time: a device that connects while this one is busy is told so and tries again later.
 * Returns a function that stops.
 */
/** The device this one is answering right now ('' when none), as opposed to one it started a sync with. */
let hosting = '';
/** What this device sent when asked for its data (to spot changes made while the other device merged). */
let sent: SyncData | null = null;
export async function startSyncHost(): Promise<() => void> {
  if (!canSync()) return () => {};
  if (!onDesktopApp()) syncSetName(deviceName());
  await refreshPeers();
  const stops = await Promise.all([
    onSyncEvent<{ id: string; name: string }>('pair', (p) => {
      sync.ask = { id: String(p.id), name: String(p.name) };
    }),
    onSyncEvent<{ id: string }>('begin', async (p) => {
      /* Already syncing (this phone started one of its own): the other device tries again later. */
      if (sync.busy) {
        syncReply('begin', '');
        return;
      }
      hosting = String(p.id);
      sync.busy = hosting;
      const ok = await saveNow();
      sent = ok ? syncedPart(snapshot()) : null;
      syncReply('begin', ok ? JSON.stringify(sent) : '');
    }),
    onSyncEvent<{ id: string; data: string }>('merged', async (p) => {
      try {
        const before = syncedPart(snapshot());
        const after = clean(p.data);
        /* Changes made here since this device sent its data are kept on top of the result. */
        apply(sent && !same(before, sent) ? merge(sent, before, after) : after);
        sent = null;
        noteCame(String(p.id), before, after);
        syncReply('merged', (await saveNow()) ? 'ok' : '');
      } catch {
        syncReply('merged', '');
      }
    }),
    onSyncEvent<{ id: string; ok: boolean; files: number }>('done', async (p) => {
      if (hosting === String(p.id)) {
        hosting = '';
        sync.busy = '';
      }
      if (p.files) await loadMine();
      await refreshPeers();
    })
  ]);
  return () => stops.forEach((f) => f());
}

/** PC: the answer to "Pair with <phone>?". */
export function answerPair(yes: boolean): void {
  sync.ask = null;
  syncReply('pair', yes ? 'yes' : 'no');
  if (yes) setTimeout(refreshPeers, 500);
}
