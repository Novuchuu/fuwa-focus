/*
 * Running a sync (the networking is in src-tauri/src/p2p.rs, combining the data in sync.ts).
 *
 * The phone starts every sync: it gets the PC's data, combines it with its own, sends the result, and both save
 * it. Then pictures and sounds each side is missing are copied across. The PC only answers (startSyncHost).
 *
 * A sync runs when the app opens or comes back on the phone (if "Sync on this Wi-Fi" is on), or from Sync now.
 */
import { S, sanitize, saveNow } from './store.svelte';
import { syncedPart, withSynced, merge, sameNamed, combineHabits, type SyncData } from './sync';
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
  onSyncEvent,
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
  waiting: [] as string[]
});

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

export async function refreshPeers(): Promise<void> {
  sync.peers = await syncPeers();
}

const snapshot = (): AppState => $state.snapshot(S) as AppState;
/** Data from the other device, cleaned like a backup before anything uses it. */
const clean = (text: string): SyncData => syncedPart(sanitize({ ...JSON.parse(text), onboarded: true }));

/** Put the combined data in place, keeping this device's own settings and the running timer. */
function apply(d: SyncData): void {
  const now = snapshot();
  const linked = now.habits.find((h) => h.id === now.link)?.name;
  Object.assign(S, sanitize(withSynced(now, d)), { run: now.run, onboarded: true });
  /* A habit combined with the other device's may have taken that device's id: keep the timer on it. */
  if (linked && !S.habits.some((h) => h.id === S.link)) S.link = S.habits.find((h) => h.name === linked)?.id ?? '';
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
    const got = await syncOpen(id);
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
    /* The PC has it now. */
    apply(merged);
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
    try {
      await syncWith(p.id, { quiet: true });
    } catch {
      /* not home, or the PC's app is closed: try again next time */
    }
  }
}

/* ---------- the PC ---------- */

/** PC: answer phones. Returns a function that stops. */
export async function startSyncHost(): Promise<() => void> {
  if (!onDesktopApp()) return () => {};
  await refreshPeers();
  const stops = await Promise.all([
    onSyncEvent<{ id: string; name: string }>('pair', (p) => {
      sync.ask = { id: String(p.id), name: String(p.name) };
    }),
    onSyncEvent<{ id: string }>('begin', async (p) => {
      sync.busy = String(p.id);
      syncReply('begin', (await saveNow()) ? JSON.stringify(syncedPart(snapshot())) : '');
    }),
    onSyncEvent<{ id: string; data: string }>('merged', async (p) => {
      try {
        apply(clean(p.data));
        syncReply('merged', (await saveNow()) ? 'ok' : '');
      } catch {
        syncReply('merged', '');
      }
    }),
    onSyncEvent<{ id: string; ok: boolean; files: number }>('done', async (p) => {
      sync.busy = '';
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
