/*
 * Version stamps for sync. Counts (minutes, ticks, petals) stay additive and are not stamped.
 * Everything else on a row gets a version vector, so a wrong clock cannot pick the winner.
 * The clock lives on this device (localStorage). It is not part of the saved document and it does not sync.
 * Tombstones stay out of the lists the screens read. They are put back when the document is saved or synced.
 */
import { bury, emptyClock, isGone, migrateMod, observe, same, touch, type Clock } from '@fuwa/core/merge';
import type { AppState } from './types';

export const SYNC_LISTS = ['habits', 'sessions', 'notes', 'tasks', 'timers', 'trash'] as const;
const MINE_LISTS = ['companions', 'sounds', 'themes'] as const;
const SKIP = new Set(['id', 'mod', '_fuwa', 'days', 'min', 'ch']);

type Rec = Record<string, unknown> & { id: string; _fuwa?: unknown; ch?: Rec[] };

function rowGone(row: { id?: unknown }): boolean {
  return !!row && typeof row.id === 'string' && isGone(row as never);
}

export interface TombBag {
  habits: Rec[];
  sessions: Rec[];
  notes: Rec[];
  tasks: Rec[];
  timers: Rec[];
  trash: Rec[];
  companions: Rec[];
  sounds: Rec[];
  themes: Rec[];
}

const emptyBag = (): TombBag => ({
  habits: [],
  sessions: [],
  notes: [],
  tasks: [],
  timers: [],
  trash: [],
  companions: [],
  sounds: [],
  themes: []
});

/** Tombstones for the document currently on screen. Not rendered. */
export let buried: TombBag = emptyBag();

export function adoptBuried(next: TombBag): void {
  buried = next;
}

const CLOCK_KEY = 'fuwa-focus-clock';
const DEVICE_KEY = 'fuwa-focus-device';

let clock: Clock = emptyClock();
let previous: Record<string, Rec[]> = {};

export function deviceId(): string {
  try {
    const had = localStorage.getItem(DEVICE_KEY);
    if (had) return had;
    const id = crypto.randomUUID?.().replace(/-/g, '').slice(0, 8) || Math.random().toString(36).slice(2, 10);
    localStorage.setItem(DEVICE_KEY, id);
    return id;
  } catch {
    return 'device';
  }
}

export function loadClock(): void {
  try {
    const raw = localStorage.getItem(CLOCK_KEY);
    const v = raw ? (JSON.parse(raw) as Clock).v : null;
    if (v && typeof v === 'object') {
      clock = { v };
      return;
    }
  } catch {
    /* a fresh clock */
  }
  clock = emptyClock();
}

function saveClock(): void {
  try {
    localStorage.setItem(CLOCK_KEY, JSON.stringify(clock));
  } catch {
    /* kept for this run */
  }
}

export function currentClock(): Clock {
  return clock;
}

export function setClock(next: Clock): void {
  clock = next;
  saveClock();
}

/** Drop sync bookkeeping. Focus's clean keeps other unknown keys, so this must not survive a save. */
export function stripFpDeep<T>(v: T): T {
  if (Array.isArray(v)) return v.map((x) => stripFpDeep(x)) as T;
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as object)) {
      if (k === '_fp' || k === '_delta' || k === '_base') continue;
      out[k] = stripFpDeep(val);
    }
    return out as T;
  }
  return v;
}

function migrateDoc(raw: unknown): Record<string, unknown> {
  const doc = (raw && typeof raw === 'object' ? structuredClone(raw) : {}) as Record<string, unknown>;
  const top = migrateMod(doc, { lists: SYNC_LISTS });
  if (top.mine && typeof top.mine === 'object') {
    top.mine = migrateMod(top.mine as object, { lists: MINE_LISTS });
  }
  const habits = top.habits;
  if (Array.isArray(habits)) {
    for (const h of habits) {
      if (h && typeof h === 'object' && Array.isArray((h as Rec).ch)) {
        const wrapped = migrateMod({ ch: (h as Rec).ch }, { lists: ['ch'] });
        (h as Rec).ch = wrapped.ch as Rec[];
      }
    }
  }
  return top as Record<string, unknown>;
}

function listOf(doc: Record<string, unknown>, key: string): Rec[] {
  const v = key.includes('.') ? mineList(doc, key.slice(5)) : doc[key];
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is Rec => !!x && typeof x === 'object' && typeof (x as Rec).id === 'string');
}

function mineList(doc: Record<string, unknown>, key: string): unknown {
  const mine = doc.mine;
  if (!mine || typeof mine !== 'object') return [];
  return (mine as Record<string, unknown>)[key];
}

/** Pull tombstones out of a document. The copy that comes back is what the screens keep. */
export function takeApart(raw: unknown): { body: Record<string, unknown>; tombs: TombBag } {
  const doc = migrateDoc(stripFpDeep(raw));
  const tombs = emptyBag();
  for (const key of SYNC_LISTS) {
    const rows = listOf(doc, key);
    const live: Rec[] = [];
    for (const row of rows) (rowGone(row) ? tombs[key] : live).push(row);
    doc[key] = live;
  }
  const mine = (doc.mine && typeof doc.mine === 'object' ? doc.mine : {}) as Record<string, unknown>;
  for (const key of MINE_LISTS) {
    const rows = Array.isArray(mine[key]) ? (mine[key] as Rec[]) : [];
    const live: Rec[] = [];
    for (const row of rows) {
      if (row && typeof row === 'object' && typeof row.id === 'string' && rowGone(row)) tombs[key].push(row);
      else if (row && typeof row === 'object') live.push(row);
    }
    mine[key] = live;
  }
  doc.mine = mine;
  return { body: doc, tombs };
}

function bagLists(state: AppState, bag: TombBag): Record<string, Rec[]> {
  const out: Record<string, Rec[]> = {};
  for (const key of SYNC_LISTS) {
    const live = (state as unknown as Record<string, unknown>)[key];
    out[key] = [...(Array.isArray(live) ? (live as Rec[]) : []), ...bag[key]];
  }
  for (const key of MINE_LISTS) out['mine.' + key] = [...((state.mine?.[key] as unknown as Rec[] | undefined) ?? []), ...bag[key]];
  return out;
}

/** Remember the document as it was loaded, so the next save stamps only what changed. */
export function baselineFrom(state: AppState): void {
  previous = bagLists(plain(state), buried);
}

export function joinBag<T extends object>(state: T, bag: TombBag = buried): T {
  const out = plain(state) as Record<string, unknown>;
  for (const key of SYNC_LISTS) {
    if (Array.isArray(out[key])) out[key] = [...(out[key] as unknown[]), ...bag[key]];
  }
  if (out.mine && typeof out.mine === 'object') {
    const mine = out.mine as Record<string, unknown>;
    for (const key of MINE_LISTS) {
      if (Array.isArray(mine[key])) mine[key] = [...(mine[key] as unknown[]), ...bag[key]];
    }
  }
  return out as T;
}

/** $state rows are proxies. structuredClone cannot copy them, and touch clones its record. */
function plain<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function patchOf(prev: Rec | undefined, next: Rec): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(next), ...Object.keys(prev ?? {})])) {
    if (SKIP.has(k)) continue;
    if (!prev || !same(prev[k], next[k])) {
      if (k in next) patch[k] = next[k];
    }
  }
  return patch;
}

function stampChapters(ch: Rec[], prev: Rec[] | undefined, device: string): Rec[] {
  const prevMap = new Map((prev ?? []).filter((c) => c && typeof c.id === 'string' && !rowGone(c)).map((c) => [c.id, c]));
  const out: Rec[] = [];
  const seen = new Set<string>();
  for (const raw of ch) {
    if (!raw || typeof raw.id !== 'string') continue;
    const c = plain(raw);
    if (rowGone(c)) {
      out.push(c);
      seen.add(c.id);
      continue;
    }
    seen.add(c.id);
    const was = prevMap.get(c.id) ? plain(prevMap.get(c.id)!) : undefined;
    const patch = patchOf(was, c);
    if (!was || Object.keys(patch).length) {
      const stepped = touch(c, Object.keys(patch).length ? patch : { name: c.name ?? c.id }, clock, device);
      clock = stepped.clock;
      out.push(stepped.record as Rec);
    } else out.push(c);
  }
  for (const old of prev ?? []) {
    if (!old || seen.has(old.id) || rowGone(old)) continue;
    const gone = bury(old, clock, device);
    clock = gone.clock;
    out.push(gone.record as Rec);
  }
  return out;
}

function stampList(live: Rec[], prev: Rec[], dead: Rec[], device: string, chapters: boolean): Rec[] {
  const prevLive = new Map(prev.filter((r) => r && !rowGone(r)).map((r) => [r.id, r]));
  const seen = new Set<string>();
  for (let i = 0; i < live.length; i++) {
    const row = live[i];
    if (!row || typeof row.id !== 'string' || rowGone(row)) continue;
    seen.add(row.id);
    let next = plain(row);
    const was = prevLive.get(row.id) ? plain(prevLive.get(row.id)!) : undefined;
    if (chapters) next = { ...next, ch: stampChapters(Array.isArray(next.ch) ? next.ch : [], was?.ch, device) };
    const patch = patchOf(was, next);
    if (!was || Object.keys(patch).length) {
      const stepped = touch(next, Object.keys(patch).length ? patch : { name: next.name ?? next.id }, clock, device);
      clock = stepped.clock;
      next = stepped.record as Rec;
    }
    live[i] = next;
  }
  const have = new Set(dead.map((d) => d.id));
  for (const old of prev) {
    if (!old || typeof old.id !== 'string' || seen.has(old.id) || have.has(old.id)) continue;
    if (rowGone(old)) {
      dead.push(old);
      continue;
    }
    const gone = bury(old, clock, device);
    clock = gone.clock;
    dead.push(gone.record as Rec);
  }
  return dead.filter((d) => rowGone(d));
}

/** Stamp edits since the last baseline, and bury rows that disappeared. Counts are left alone. */
export function stampLive(state: AppState): void {
  const device = deviceId();
  for (const key of SYNC_LISTS) {
    const live = (state as unknown as Record<string, Rec[]>)[key];
    if (!Array.isArray(live)) continue;
    buried[key] = stampList(live, previous[key] ?? [], buried[key], device, key === 'habits');
  }
  for (const key of MINE_LISTS) {
    const live = state.mine?.[key] as unknown as Rec[] | undefined;
    if (!Array.isArray(live)) continue;
    buried[key] = stampList(live, previous['mine.' + key] ?? [], buried[key], device, false);
  }
  saveClock();
  previous = bagLists(state, buried);
}

/** Fold a merged document into the clock so the next edit happens after it. */
export function sawDocument(doc: unknown): void {
  clock = observe(clock, doc, { lists: SYNC_LISTS });
  if (doc && typeof doc === 'object' && (doc as { mine?: unknown }).mine) {
    clock = observe(clock, (doc as { mine: unknown }).mine, { lists: MINE_LISTS });
  }
  saveClock();
}

loadClock();
