/*
 * Running a sync. The shared runner (createSync) owns peers, history, undo, background, updates,
 * and answering devices. This file hands it Fuwa Focus habits and notes, and keeps habit-combine,
 * quiet first-sync, and media copy: wanted keys go to sync_finish and loadMine runs when files land.
 */
import { createSync } from '@fuwa/core/sync.svelte';
import type { Sync } from '@fuwa/core/sync.svelte';
import { alive } from '@fuwa/core/merge';
import { buildDelta, canonicalJson, sha256Text } from '@fuwa/core/delta';
import {
  claimedFingerprint,
  explainFailure,
  fingerprint,
  isLargeChange,
  readNotes,
  rememberSync,
  undoDocument,
  withFingerprint,
  type SyncNote
} from '@fuwa/core/syncCheck';
import {
  newerVersion,
  versionState as coreVersionState,
  newestElsewhere as coreNewestElsewhere,
  olderElsewhere as coreOlderElsewhere,
  phoneUpdate
} from '@fuwa/core/versions';
import { S, readSynced, saveNow, onChange } from './store.svelte';
import { syncedPart, withSynced, merge, same, sameNamed, combineHabits, whatCame, cameText, type SyncData } from './sync';
import { applyMoves } from './habitMerge';
import { wanted, loadMine } from './mine.svelte';
import type { AppState } from './types';
import { adoptBuried, baselineFrom, currentClock, deviceId, sawDocument, setClock, takeApart } from './stamps';
import {
  canSync,
  onDesktopApp,
  syncOpen,
  syncSend,
  syncFinish,
  syncCancel,
  syncReply,
  syncSetName,
  deviceName,
  onSyncEvent,
  syncAway,
  syncAwayCollect,
  syncAwayPublish,
  backgroundDue,
  clearBackgroundDue,
  syncSetBackground,
  type SyncPeer
} from './native';

const APP = 'Fuwa Focus';
const APP_SLUG = 'fuwa-focus';
const LEGACY_AUTO_KEY = 'fuwa-sync-auto';
const LEGACY_UNDO_KEY = 'fuwa-focus-undo';
const AUTO_KEY = `fuwa-sync-auto:${APP}`;
const UNDO_KEY = `fuwa-sync-undo:${APP}`;
const UNDO_MS = 10 * 60 * 1000;

function migrateStorage(): void {
  try {
    const legacyAuto = localStorage.getItem(LEGACY_AUTO_KEY);
    if (legacyAuto !== null && localStorage.getItem(AUTO_KEY) === null) localStorage.setItem(AUTO_KEY, legacyAuto);
  } catch {
    /* fresh install */
  }
}
migrateStorage();

export interface CombineRow {
  name: string;
  mine: string;
  theirs: string;
  mineSays: string;
  theirsSays: string;
}

/** First sync: combine sheet, result summary, and devices waiting for the person. */
export const firstSync = $state({
  combine: null as null | { id: string; rows: CombineRow[] },
  result: null as null | { petals: number; mine: number; theirs: number; combined: string[]; apart: string[] },
  waiting: [] as string[]
});

const snapshot = (): AppState => $state.snapshot(S) as AppState;
const clean = (text: string): SyncData => readSynced(text);

function apply(d: SyncData): void {
  const now = snapshot();
  const linked = alive(now.habits).find((h) => h.id === now.link)?.name;
  const prepared = readSynced(JSON.stringify(d));
  const { body, tombs } = takeApart(prepared);
  adoptBuried(tombs);
  Object.assign(S, withSynced(now, body as SyncData), { run: now.run, onboarded: true });
  applyMoves(S);
  if (linked && !alive(S.habits).some((h) => h.id === S.link)) S.link = alive(S.habits).find((h) => h.name === linked)?.id ?? '';
  baselineFrom(snapshot());
  sawDocument(prepared);
}

function says(d: SyncData, id: string): string {
  const s = d.sessions.filter((x) => x.h === id).length;
  const n = d.notes.filter((x) => x.h === id).length;
  const part = (k: number, one: string) => (k === 1 ? '1 ' + one : k + ' ' + one + 's');
  return [part(s, 'session'), n ? part(n, 'note') : ''].filter(Boolean).join(' · ');
}

const engine = createSync<SyncData>({
  appName: APP,
  appSlug: APP_SLUG,
  synced: () => syncedPart(snapshot()),
  clean,
  merge: (base, mine, theirs) => merge(base, mine, theirs),
  apply,
  saveNow,
  onChange,
  describe: (before, after) => cameText(whatCame(before, after)),
  peerStatus: (p) => (firstSync.waiting.includes(p.id) ? 'First sync: tap Sync now' : undefined)
});

export const sync = engine.sync;

export { newerVersion, phoneUpdate };

function corePeer(p: SyncPeer) {
  return { ...p, apk: p.apk === true };
}

export function versionState(p: SyncPeer, me = sync.me) {
  return coreVersionState(corePeer(p), me);
}

export function newestElsewhere(peers: SyncPeer[] = sync.peers, me = sync.me) {
  return coreNewestElsewhere(peers.map(corePeer), me);
}

export function olderElsewhere(peers: SyncPeer[] = sync.peers, me = sync.me) {
  return coreOlderElsewhere(peers.map(corePeer), me);
}

export const refreshPeers = engine.refreshPeers;
export const updateFromPc = engine.updateFromPc;
export const updateFromPhone = engine.updateFromPhone;
export const downloadRelease = engine.downloadRelease;
export const saveInstallerForPc = engine.saveInstallerForPc;
export const loadBackground = engine.loadBackground;

export function setAutoSync(on: boolean): void {
  engine.setAuto(on);
}

const retried = new Set<string>();

function peerName(id: string): string {
  return sync.peers.find((p) => p.id === id)?.name || 'your other device';
}

function logNote(id: string, kind: SyncNote['kind'], detail: string): void {
  rememberSync(APP, { at: Date.now(), peer: peerName(id), kind, detail });
  sync.history = readNotes(APP);
}

function reachError(message: string): boolean {
  const m = message.toLowerCase();
  return m.includes('reach') || m.includes('wi-fi') || m.includes('wifi') || m.includes('hotspot') || m.includes('cable') || m.includes('local network');
}

function maybeSnapshot(id: string, before: SyncData, after: SyncData): void {
  if (same(before, after) || !isLargeChange(before, after)) return;
  const from = peerName(id);
  const text = cameText(whatCame(before, after)) || 'A large update';
  const at = Date.now();
  try {
    localStorage.setItem(UNDO_KEY, JSON.stringify({ from, text, at, until: at + UNDO_MS, data: before }));
  } catch {
    /* undo lasts for this run only */
  }
  sync.undo = { from, text, at };
}

function noteMismatch(id: string): boolean {
  const from = peerName(id);
  const again = !retried.has(id);
  retried.add(id);
  logNote(id, again ? 'repair' : 'mismatch', again ? `Data from ${from} did not match. Syncing again.` : `Data from ${from} still did not match after a second sync.`);
  sync.check = { from, at: Date.now() };
  return again;
}

function noteMatch(id: string): void {
  retried.delete(id);
  if (sync.check && sync.check.from === peerName(id)) sync.check = null;
}

function noteCame(id: string, before: SyncData, after: SyncData): void {
  const text = cameText(whatCame(before, after));
  if (!text) return;
  sync.came = { from: peerName(id), text, at: Date.now() };
}

async function tryAway(id: string): Promise<boolean> {
  const state = await syncAway().catch(() => ({ on: false, path: '' }));
  if (!state.on) return false;
  const parts = await syncAwayCollect().catch(() => [] as { id: string; data: string }[]);
  if (!parts.length) return false;
  const before = syncedPart(snapshot());
  let merged = before;
  let used = 0;
  for (const part of parts) {
    try {
      merged = merge(null, merged, clean(part.data));
      used += 1;
    } catch {
      /* not this app's document */
    }
  }
  if (!used) return false;
  maybeSnapshot(id, before, merged);
  apply(merged);
  noteCame(id, before, merged);
  if (!(await saveNow())) throw new Error("Synced, but this device couldn't save. Free up some space.");
  await syncAwayPublish(JSON.stringify(merged)).catch(() => {});
  logNote(id, 'ok', `Synced with ${peerName(id)} from the folder.`);
  return true;
}

/**
 * Sync with one paired device. Returns 'ask' when same-named habits need combining; `quiet` defers that
 * to when the person is in the app.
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
      const message = (e as Error).message;
      if (message.startsWith('VERSION ')) {
        logNote(id, 'fail', explainFailure(message));
        sync.msg = '';
        return 'skip';
      }
      if (reachError(message) && (await tryAway(id))) {
        sync.msg = '';
        return 'done';
      }
      throw e;
    }
    let merged: SyncData;
    const mine = syncedPart(snapshot());
    let base: SyncData | null = null;
    let first: { mine: number; theirs: number; pairs: Record<string, string>; rows: { name: string; theirs: string }[] } | null = null;
    try {
      base = got.base ? clean(got.base) : null;
      let theirs = clean(got.data);
      if (!base) {
        const pairs = sameNamed(mine, theirs);
        if (pairs.length && !opts.combine) {
          syncCancel();
          if (opts.quiet) {
            if (!firstSync.waiting.includes(id)) firstSync.waiting = [...firstSync.waiting, id];
            return 'skip';
          }
          firstSync.combine = { id, rows: pairs.map((p) => ({ ...p, mineSays: says(mine, p.mine), theirsSays: says(theirs, p.theirs) })) };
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
    const stableMerged = clean(JSON.stringify(merged));
    const wire = await withFingerprint(stableMerged);
    let text = wire.text;
    let finishText = wire.text;
    if (got.delta && got.base && base) {
      const delta = buildDelta(base, stableMerged, await sha256Text(got.base), wire.fp);
      text = JSON.stringify(delta);
      finishText = canonicalJson({ ...(stableMerged as object), _fp: wire.fp });
    }
    await syncSend(text);
    const now = syncedPart(snapshot());
    const applied = same(now, mine) ? stableMerged : merge(mine, now, stableMerged);
    maybeSnapshot(id, mine, applied);
    apply(applied);
    if (same(now, mine) && (await fingerprint(applied)) !== wire.fp) noteMismatch(id);
    else noteMatch(id);
    noteCame(id, mine, applied);
    if (!(await saveNow())) throw new Error("Synced, but this device couldn't save. Free up some space.");
    const files = await syncFinish(finishText, [...wanted()]);
    if (files) await loadMine();
    sync.msg = '';
    logNote(id, 'ok', `Synced with ${peerName(id)}.`);
    firstSync.waiting = firstSync.waiting.filter((x) => x !== id);
    if (first)
      firstSync.result = {
        petals: merged.petals,
        mine: first.mine,
        theirs: first.theirs,
        combined: first.rows.filter((r) => first?.pairs[r.theirs]).map((r) => r.name),
        apart: first.rows.filter((r) => !first?.pairs[r.theirs]).map((r) => r.name)
      };
    return 'done';
  } catch (e) {
    const message = e instanceof Error ? e.message : "The sync didn't finish.";
    logNote(id, 'fail', explainFailure(message));
    throw e instanceof Error ? e : new Error(message);
  } finally {
    sync.busy = '';
    await refreshPeers();
  }
}

let lastAuto = 0;

/** Quietly sync with every paired device that's reachable. At most every two minutes. */
export async function autoSyncNow(): Promise<void> {
  if (!canSync() || onDesktopApp() || !sync.auto || sync.busy || Date.now() - lastAuto < 120_000) return;
  lastAuto = Date.now();
  await refreshPeers();
  for (const p of sync.peers) {
    if (versionState(p) === 'update-me' || versionState(p) === 'update-them') continue;
    try {
      await syncWith(p.id, { quiet: true });
    } catch {
      /* not home, or the PC's app is closed */
    }
  }
}

export function startAutoSync(): () => void {
  if (!canSync() || onDesktopApp()) return () => {};
  const visible = () => typeof document === 'undefined' || document.visibilityState === 'visible';
  const every = setInterval(() => visible() && autoSyncNow(), 3 * 60_000);
  let soon: ReturnType<typeof setTimeout> | null = null;
  const stopHook = onChange(() => {
    if (!sync.auto || !sync.peers.length) return;
    if (soon) clearTimeout(soon);
    soon = setTimeout(() => {
      soon = null;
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

export async function setBackground(on: boolean): Promise<void> {
  try {
    await syncSetBackground(on);
  } catch (e) {
    sync.background = false;
    sync.backgroundNote = (e as Error).message || 'Background sync stayed off.';
    return;
  }
  sync.background = on;
  sync.backgroundNote = on ? 'Only devices you already paired, and only while this one can reach them. No notification.' : '';
  const bridge = (globalThis as unknown as { FuwaBackground?: { setEnabled?(on: boolean): void } }).FuwaBackground;
  try {
    bridge?.setEnabled?.(on);
  } catch {
    /* Android command also runs */
  }
}

export async function catchUp(): Promise<void> {
  if (!canSync() || sync.busy) return;
  if (!backgroundDue()) return;
  await refreshPeers();
  for (const p of sync.peers) {
    if (versionState(p) === 'update-me' || versionState(p) === 'update-them') continue;
    try {
      await syncWith(p.id, { quiet: true });
    } catch {
      /* not home */
    }
  }
  clearBackgroundDue();
}

if (typeof window !== 'undefined') {
  (window as unknown as { __fuwaBackgroundSync?: () => void }).__fuwaBackgroundSync = () => {
    void catchUp();
  };
}

function readUndoBlob(): { data: SyncData; until: number; from?: string } | null {
  for (const key of [UNDO_KEY, LEGACY_UNDO_KEY]) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const saved = JSON.parse(raw) as { data: SyncData; until: number; from?: string };
      if (saved.until >= Date.now()) return saved;
      localStorage.removeItem(key);
    } catch {
      /* try next key */
    }
  }
  return null;
}

/** Put back the document from before the last large sync. Uses stamp clocks like before createSync. */
export async function undoSync(): Promise<void> {
  const saved = readUndoBlob();
  if (!saved) {
    sync.undo = null;
    try {
      localStorage.removeItem(UNDO_KEY);
      localStorage.removeItem(LEGACY_UNDO_KEY);
    } catch {
      /* gone */
    }
    return;
  }
  const restored = undoDocument(syncedPart(snapshot()), saved.data, currentClock(), deviceId());
  setClock(restored.clock);
  apply(restored.doc);
  const from = sync.undo?.from || saved.from || 'that device';
  sync.undo = null;
  try {
    localStorage.removeItem(UNDO_KEY);
    localStorage.removeItem(LEGACY_UNDO_KEY);
  } catch {
    /* document is back */
  }
  sync.came = { from, text: 'Undone', at: Date.now() };
  await saveNow();
}

let hosting = '';
let sent: SyncData | null = null;
let pendingRepair = '';

/** Answer devices that connect (uses this app's native bridge, not @fuwa/core/native). */
export async function startSyncHost(): Promise<() => void> {
  if (!canSync()) return () => {};
  if (!onDesktopApp()) syncSetName(deviceName());
  await refreshPeers();
  await loadBackground();
  const stops = await Promise.all([
    onSyncEvent<{ id: string; name: string }>('pair', (p) => {
      sync.ask = { id: String(p.id), name: String(p.name) };
    }),
    onSyncEvent<{ id: string }>('begin', async (p) => {
      if (sync.busy) {
        syncReply('begin', '');
        return;
      }
      hosting = String(p.id);
      sync.busy = hosting;
      try {
        const ok = await saveNow();
        sent = ok ? syncedPart(snapshot()) : null;
        syncReply('begin', ok ? JSON.stringify(sent) : '');
      } catch {
        hosting = '';
        sync.busy = '';
        syncReply('begin', '');
      }
    }),
    onSyncEvent<{ id: string; data: string }>('merged', async (p) => {
      try {
        const raw = JSON.parse(p.data) as unknown;
        const claimed = claimedFingerprint(raw);
        const before = syncedPart(snapshot());
        const after = clean(p.data);
        const retry = !!claimed && (await fingerprint(after)) !== claimed;
        const applied = sent && !same(before, sent) ? merge(sent, before, after) : after;
        maybeSnapshot(String(p.id), before, applied);
        apply(applied);
        sent = null;
        if (retry && noteMismatch(String(p.id))) pendingRepair = String(p.id);
        else if (!retry) noteMatch(String(p.id));
        noteCame(String(p.id), before, applied);
        const saved = await saveNow();
        if (saved && !retry) logNote(String(p.id), 'ok', `Synced with ${peerName(String(p.id))}.`);
        syncReply('merged', saved ? 'ok' : '');
      } catch {
        logNote(String(p.id), 'fail', "The sync didn't finish.");
        syncReply('merged', '');
      }
    }),
    onSyncEvent<{ id: string; ok: boolean; files: number }>('done', async (p) => {
      const again = pendingRepair === String(p.id) ? pendingRepair : '';
      pendingRepair = '';
      if (hosting === String(p.id)) {
        hosting = '';
        sync.busy = '';
      }
      if (p.files) await loadMine();
      await refreshPeers();
      if (again) void syncWith(again);
    })
  ]);
  return () => stops.forEach((f) => f());
}

export function answerPair(yes: boolean): void {
  engine.answerPair(yes);
}

/** Same shape as createSync(), for @fuwa/core PairAsk and SyncPage. */
export const focusSync: Sync = {
  ...engine,
  setBackground,
  syncWith: async (id) => {
    const r = await syncWith(id);
    return r === 'ask' ? 'skip' : r;
  },
  undoSync,
  autoSyncNow,
  startAutoSync,
  startSyncHost,
  answerPair
};