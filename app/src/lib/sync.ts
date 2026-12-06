/*
 * Combining two devices' data (sync). Each device keeps, per paired device, a copy of the data as it stood after
 * their last sync: the "base". Comparing base, this device's data ("mine") and the other device's ("theirs") shows
 * what each side changed since, so both sets of changes are kept:
 *
 * - Lists of things with ids (habits, sessions, notes, timers, recently deleted, companions, sounds, themes) are
 *   matched by id. Added on either side: kept. Deleted on one side and untouched on the other: deleted. Deleted
 *   on one side but changed on the other: the change wins, so nothing someone just worked on disappears.
 * - Inside a matched item, each field is compared the same way, so a habit renamed on the phone and given a new
 *   colour on the PC ends up with both.
 * - Counts that only ever add up (minutes and ticks per day, the day's totals, petals) combine both sides' changes:
 *   30 minutes logged on the phone and 20 on the PC on the same day make 50. A day that was not in the base yet
 *   (both devices crossed midnight, or each logged it before the next sync) adds the same way: there is no
 *   shared part to subtract, and keeping only the larger number would drop the other device's time.
 * - Anything else changed on both sides keeps this device's value. Only one device does the merging (the phone,
 *   which starts every sync), and the PC takes the result, so both always end up identical.
 *
 * With no base (the first sync, or one side lost it), everything from both sides is kept, and counts add up
 * whatever each side did that the other didn't: the sessions both have (say, both started from one backup)
 * count once, the rest from both sides are added (estimateBase). Same-named habits made separately on each
 * device can be combined into one first (combineHabits), keeping every session, note and chapter.
 *
 * Some settings belong to the device and never sync: the running timer, dark mode, the app icon, the lock-screen
 * timer, desktop-only options, the daily reminder, which habit or task the timer is linked to, flip-to-focus and the
 * sound settings, and whether this PC looks for a signed GitHub update.
 */
import type { AppState, Habit, Session } from './types';
import { day } from './dates';
import { DAILY_BONUS } from './together';
import { applyMoves } from './habitMerge';
import { alive, isGone, merge3 } from '@fuwa/core/merge';

/** Settings that stay on each device. Everything else in AppState syncs. */
export const DEVICE_ONLY = [
  'run',
  'dark',
  'icon',
  'lock',
  'onTop',
  'tray',
  'news',
  'updLater',
  'oldOk',
  'music',
  'track',
  'apps',
  'releaseUpdates',
  'remind',
  'link',
  'task',
  'flip',
  'sound'
] as const;
type DeviceOnly = (typeof DEVICE_ONLY)[number];

/** The part of the data that syncs. */
export type SyncData = Omit<AppState, DeviceOnly>;

export function syncedPart(s: AppState): SyncData {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(s)) if (!(DEVICE_ONLY as readonly string[]).includes(k)) out[k] = v;
  return structuredClone(out) as SyncData;
}

/** This device's data with the synced part replaced. */
export function withSynced(s: AppState, d: SyncData): AppState {
  return { ...structuredClone(d), ...Object.fromEntries(DEVICE_ONLY.map((k) => [k, structuredClone(s[k])])) } as AppState;
}

/* ---------- comparing ---------- */

/** JSON with object keys sorted, so the same data always gives the same text. */
export function stable(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  if (v && typeof v === 'object') {
    return (
      '{' +
      Object.keys(v as object)
        .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
        .sort()
        .map((k) => JSON.stringify(k) + ':' + stable((v as Record<string, unknown>)[k]))
        .join(',') +
      '}'
    );
  }
  return JSON.stringify(v ?? null);
}

/** Equal as data (key order doesn't matter). */
export const same = (a: unknown, b: unknown) => stable(a) === stable(b);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const hasIds = (v: unknown): v is { id: string }[] =>
  Array.isArray(v) && v.every((x) => isObj(x) && typeof x.id === 'string');

/** A short fingerprint of the synced data, so two devices can check they hold the same base. */
export async function fingerprint(d: SyncData): Promise<string> {
  const bytes = new TextEncoder().encode(stable(d));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash).slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/* ---------- merging ---------- */

/**
 * Paths whose numbers add up (path segments, with "*" for any key and "[]" for any list item).
 * Both sides' changes are added together rather than one replacing the other.
 */
const ADDITIVE = [
  ['petals'],
  ['count'],
  ['log', '*', 'min'],
  ['log', '*', 'n'],
  ['misc', '*'],
  ['habits', '[]', 'days', '*'],
  ['habits', '[]', 'min', '*'],
  ['trash', '[]', 'habit', 'days', '*'],
  ['trash', '[]', 'habit', 'min', '*']
];

const matches = (path: string[], pattern: string[]) =>
  path.length === pattern.length && pattern.every((p, i) => p === '*' || p === path[i]);
const additive = (path: string[]) => ADDITIVE.some((p) => matches(path, p));
/** Whether counts that add up live somewhere inside this path, so two equal copies may still need adding. */
const countsInside = (path: string[]) =>
  ADDITIVE.some((p) => p.length > path.length && path.every((seg, i) => p[i] === '*' || p[i] === seg));

/** Lists kept in time order after merging, by this field. */
const ORDER_BY: Record<string, string> = { sessions: 'at', trash: 'at', notes: 'at' };

function mergeValue(b: unknown, m: unknown, t: unknown, path: string[]): unknown {
  /* Counts add both sides' changes, even when both happen to reach the same number (one session each).
     No base number for this day (it did not exist at the last sync): nothing shared to subtract, so the two
     sides sum. The larger one alone would throw away the other device's minutes. */
  if (typeof m === 'number' && typeof t === 'number' && additive(path)) {
    const baseN = typeof b === 'number' ? b : 0;
    return Math.max(0, m + t - baseN);
  }
  const counts = b !== undefined && countsInside(path) && (isObj(m) || Array.isArray(m));
  if (!counts && same(m, t)) return m;
  if (b !== undefined && same(m, b)) return t;
  if (b !== undefined && same(t, b)) return m;
  /* Both sides changed it (or there is no base). */
  if (m === undefined) return t;
  if (t === undefined) return m;
  if (hasIds(m) && hasIds(t) && (b === undefined || hasIds(b))) return mergeList(b as { id: string }[] | undefined, m, t, path);
  if (isObj(m) && isObj(t)) return mergeObject(isObj(b) ? b : undefined, m, t, path);
  return m;
}

function mergeObject(
  b: Record<string, unknown> | undefined,
  m: Record<string, unknown>,
  t: Record<string, unknown>,
  path: string[]
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const keys = [...new Set([...Object.keys(m), ...Object.keys(t)])];
  for (const k of keys) {
    const inM = k in m;
    const inT = k in t;
    const bv = b?.[k];
    if (inM && inT) out[k] = mergeValue(bv, m[k], t[k], [...path, k]);
    else if (inM) {
      /* Only here: added here, or removed there. Removed there and unchanged here: removed. */
      if (b && k in b && same(m[k], bv) && !additive([...path, k])) continue;
      out[k] = m[k];
    } else {
      if (b && k in b && same(t[k], bv) && !additive([...path, k])) continue;
      out[k] = t[k];
    }
  }
  return out;
}

function mergeList<T extends { id: string }>(b: T[] | undefined, m: T[], t: T[], path: string[]): T[] {
  const base = new Map((b || []).map((x) => [x.id, x]));
  const mine = new Map(m.map((x) => [x.id, x]));
  const theirs = new Map(t.map((x) => [x.id, x]));
  const item = [...path, '[]'];
  const pick = (id: string): T | null => {
    const bx = base.get(id);
    const mx = mine.get(id);
    const tx = theirs.get(id);
    if (mx && tx) return mergeValue(bx, mx, tx, item) as T;
    const only = mx || tx;
    if (!only) return null;
    /* In the base, and one side deleted it: gone, unless the other side changed it since. */
    if (bx && same(only, bx)) return null;
    return only;
  };
  const out: T[] = [];
  const seen = new Set<string>();
  for (const x of [...m, ...t]) {
    if (seen.has(x.id)) continue;
    seen.add(x.id);
    const v = pick(x.id);
    if (v) out.push(v);
  }
  const by = path.length === 1 ? ORDER_BY[path[0]] : undefined;
  if (by) out.sort((a, c) => ((a as unknown as Record<string, number>)[by] ?? 0) - ((c as unknown as Record<string, number>)[by] ?? 0));
  return out;
}

/* ---------- the first sync: no base yet ---------- */

/** What both sides hold: lists cut to the items with ids on both sides, objects to the keys on both sides. Theirs' values, so this device's win where they differ. */
function common(m: unknown, t: unknown): unknown {
  if (hasIds(t) && hasIds(m)) {
    const mine = new Map(m.map((x) => [x.id, x]));
    return t.filter((x) => mine.has(x.id)).map((x) => common(mine.get(x.id), x));
  }
  if (isObj(t) && isObj(m)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(t)) if (k in m) out[k] = common(m[k], v);
    return out;
  }
  return structuredClone(t);
}

/** Per day (and per habit): the minutes and sessions only one side has. */
type Extra = { min: Record<string, number>; n: Record<string, number>; habit: Record<string, { min: Record<string, number>; n: Record<string, number> }>; misc: Record<string, number>; petals: number };
function extra(only: Session[], all: Session[]): Extra {
  const out: Extra = { min: {}, n: {}, habit: {}, misc: {}, petals: 0 };
  const ids = new Set(only.map((s) => s.id));
  for (const s of only) {
    const d = day(new Date(s.at));
    out.min[d] = (out.min[d] ?? 0) + s.m;
    out.n[d] = (out.n[d] ?? 0) + 1;
    if (s.h) {
      const h = (out.habit[s.h] ??= { min: {}, n: {} });
      h.min[d] = (h.min[d] ?? 0) + s.m;
      h.n[d] = (h.n[d] ?? 0) + 1;
    } else out.misc[d] = (out.misc[d] ?? 0) + 1;
    /* Sessions added by hand afterwards earn no petals; a timed one earns its minutes. */
    if (!s.added) out.petals += s.m;
  }
  /*
   * Totals saved before 0.8.0 include 10 petals for the first timed session of a day. Count that when
   * the session is this side's own, so a first sync does not drop petals someone already has. Sessions
   * from 0.8.0 on do not add it to the saved total.
   */
  const first = new Map<string, Session>();
  for (const s of all) {
    if (s.added) continue;
    const d = day(new Date(s.at));
    const f = first.get(d);
    if (!f || s.at < f.at) first.set(d, s);
  }
  for (const s of first.values()) if (ids.has(s.id)) out.petals += DAILY_BONUS;
  return out;
}

/**
 * The shared part of a count: whatever is left on each side after taking off what only that side did, the
 * larger of the two (so anything unsure is counted once, never twice), and never more than either side has.
 */
const sharedPart = (a: number, onlyA: number, b: number, onlyB: number): number => Math.max(0, Math.min(a, b, Math.max(a - onlyA, b - onlyB)));

/**
 * A stand-in base for two devices that haven't synced before, worked out from what they both hold. With it the
 * usual merge adds up both sides' own progress: petals, minutes, ticks and sessions done on each device count,
 * and anything both already had (from one backup, say) counts once.
 */
export function estimateBase(mine: SyncData, theirs: SyncData, combined: string[] = []): SyncData {
  const base = common(mine, theirs) as SyncData;
  const mIds = new Set(mine.sessions.map((s) => s.id));
  const tIds = new Set(theirs.sessions.map((s) => s.id));
  const xm = extra(mine.sessions.filter((s) => !tIds.has(s.id)), mine.sessions);
  const xt = extra(theirs.sessions.filter((s) => !mIds.has(s.id)), theirs.sessions);
  /*
   * Two devices that share no session, note or habit (other than habits combined just now) were used on their
   * own from the start: all of each one's counts are their own, so they simply add up.
   */
  const ids = (d: SyncData) => new Set([...d.sessions, ...d.notes, ...d.habits.filter((h) => !combined.includes(h.id))].map((x) => x.id));
  const mAll = ids(mine);
  const related = [...ids(theirs)].some((id) => mAll.has(id));
  const shared = (a: number, onlyA: number, b: number, onlyB: number) => (related ? sharedPart(a, onlyA, b, onlyB) : 0);
  base.petals = shared(mine.petals, xm.petals, theirs.petals, xt.petals);
  base.count = related ? Math.min(mine.count, theirs.count) : 0;
  for (const d of Object.keys(base.log)) {
    const m = mine.log[d];
    const t = theirs.log[d];
    base.log[d] = { min: shared(m.min, xm.min[d] ?? 0, t.min, xt.min[d] ?? 0), n: shared(m.n, xm.n[d] ?? 0, t.n, xt.n[d] ?? 0) };
  }
  for (const d of Object.keys(base.misc)) base.misc[d] = shared(mine.misc[d], xm.misc[d] ?? 0, theirs.misc[d], xt.misc[d] ?? 0);
  for (const h of base.habits) {
    const m = mine.habits.find((x) => x.id === h.id);
    const t = theirs.habits.find((x) => x.id === h.id);
    if (!m || !t) continue;
    for (const d of Object.keys(h.days)) h.days[d] = shared(m.days[d] ?? 0, xm.habit[h.id]?.n[d] ?? 0, t.days[d] ?? 0, xt.habit[h.id]?.n[d] ?? 0);
    for (const d of Object.keys(h.min ?? {})) h.min[d] = shared(m.min?.[d] ?? 0, xm.habit[h.id]?.min[d] ?? 0, t.min?.[d] ?? 0, xt.habit[h.id]?.min[d] ?? 0);
  }
  /* Recently deleted habits: whatever both have counts once. */
  for (const x of base.trash) {
    if (x.kind !== 'habit') continue;
    const m = mine.trash.find((y) => y.id === x.id);
    const t = theirs.trash.find((y) => y.id === x.id);
    if (m?.kind !== 'habit' || t?.kind !== 'habit') continue;
    for (const d of Object.keys(x.habit.days)) x.habit.days[d] = Math.min(m.habit.days[d] ?? 0, t.habit.days[d] ?? 0);
    for (const d of Object.keys(x.habit.min ?? {})) x.habit.min[d] = Math.min(m.habit.min?.[d] ?? 0, t.habit.min?.[d] ?? 0);
  }
  return base;
}

/** Habits with the same name on both devices that are separate habits (made on each device on its own). */
export function sameNamed(mine: SyncData, theirs: SyncData): { mine: string; theirs: string; name: string }[] {
  const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
  const tIds = new Set(theirs.habits.map((h) => h.id));
  const mIds = new Set(mine.habits.map((h) => h.id));
  const out: { mine: string; theirs: string; name: string }[] = [];
  for (const m of alive(mine.habits)) {
    if (tIds.has(m.id)) continue;
    const t = alive(theirs.habits).find((x) => !mIds.has(x.id) && norm(x.name) === norm(m.name) && !out.some((o) => o.theirs === x.id));
    if (t) out.push({ mine: m.id, theirs: t.id, name: m.name });
  }
  return out;
}

/** Theirs with some of its habits renamed to this device's ids, so each pair becomes one habit when merged. */
export function combineHabits(theirs: SyncData, pairs: Record<string, string>): SyncData {
  const t = structuredClone(theirs);
  const to = (id: string) => pairs[id] ?? id;
  for (const h of t.habits) h.id = to(h.id);
  for (const s of t.sessions) s.h = to(s.h);
  for (const n of t.notes) n.h = to(n.h);
  for (const x of t.trash) {
    if (x.kind === 'habit') x.habit.id = to(x.habit.id);
    else if (x.kind === 'note') x.note.h = to(x.note.h);
    else x.session.h = to(x.session.h);
  }
  return t;
}

/**
 * Sessions toward the long break. On an ordinary day the count only grows, so both sides' additions combine.
 * At midnight it starts again from 0: yesterday's count is not part of today. Once either side has moved
 * `lastBonus` onto a newer day, add the sessions each side has on that day. Subtracting yesterday's count
 * instead can land on 0 and drop today's session from the run of four.
 */
function mergedCount(base: SyncData, mine: SyncData, theirs: SyncData): number {
  const newest = [base.lastBonus, mine.lastBonus, theirs.lastBonus].reduce((a, c) => (c > a ? c : a), '');
  if (newest && newest !== base.lastBonus) {
    const on = (d: SyncData) => (d.lastBonus === newest ? d.count : 0);
    return on(mine) + on(theirs);
  }
  return Math.max(0, mine.count + theirs.count - (base.count || 0));
}

const CLOCK_LISTS = ['habits', 'sessions', 'notes', 'tasks', 'timers', 'trash'] as const;

function hasFuwa(v: unknown): boolean {
  if (Array.isArray(v)) return v.some(hasFuwa);
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (o._fuwa) return true;
    return Object.values(o).some(hasFuwa);
  }
  return false;
}

type Row = { id: string; days?: Habit['days']; min?: Habit['min']; ch?: Habit['ch']; kind?: string; habit?: Habit; _fuwa?: { rev?: Record<string, unknown>; alt?: Record<string, unknown> } };

/** Counts are not decided by a version vector. Drop any stamp the general merge left on them. */
function withoutCountStamps<T extends { _fuwa?: { rev?: Record<string, unknown>; alt?: Record<string, unknown> } }>(row: T): T {
  const fuwa = row._fuwa;
  if (!fuwa) return row;
  const rev = { ...(fuwa.rev ?? {}) };
  const alt = { ...(fuwa.alt ?? {}) };
  for (const k of ['days', 'min']) {
    delete rev[k];
    delete alt[k];
  }
  const next = { ...fuwa };
  if (Object.keys(rev).length) next.rev = rev;
  else delete next.rev;
  if (Object.keys(alt).length) next.alt = alt;
  else delete next.alt;
  return { ...row, _fuwa: next };
}

/** Keep the additive counts from the old merge, and the other fields from the version-vector merge. */
function blend(legacy: SyncData, base: SyncData, mine: SyncData, theirs: SyncData): SyncData {
  const clocked = merge3(base, mine, theirs, { lists: CLOCK_LISTS });
  const out = structuredClone(legacy);
  for (const key of CLOCK_LISTS) {
    const rows = clocked[key] as Row[];
    const leg = new Map((legacy[key] as Row[]).map((r) => [r.id, r]));
    const baseBy = new Map(((base[key] as Row[] | undefined) ?? []).map((r) => [r.id, r]));
    const mineBy = new Map((mine[key] as Row[]).map((r) => [r.id, r]));
    const theirsBy = new Map((theirs[key] as Row[]).map((r) => [r.id, r]));
    const ordered: Row[] = [];
    const seen = new Set<string>();
    const put = (row: Row) => {
      if (seen.has(row.id)) return;
      seen.add(row.id);
      if (isGone(row as never)) {
        ordered.push(withoutCountStamps(row));
        return;
      }
      const add = leg.get(row.id);
      if (key === 'habits' && add) {
        const chaptersStamped = [baseBy.get(row.id), mineBy.get(row.id), theirsBy.get(row.id)].some((h) => h?.ch?.some((c) => (c as { _fuwa?: unknown })._fuwa));
        const ch = chaptersStamped
          ? merge3(
              baseBy.get(row.id) ? { ch: baseBy.get(row.id)?.ch ?? [] } : null,
              { ch: mineBy.get(row.id)?.ch ?? [] },
              { ch: theirsBy.get(row.id)?.ch ?? [] },
              { lists: ['ch'] }
            ).ch
          : (add.ch ?? row.ch);
        ordered.push(withoutCountStamps({ ...row, days: add.days, min: add.min, ch }));
        return;
      }
      if (key === 'trash' && row.kind === 'habit' && add?.kind === 'habit' && row.habit && add.habit) {
        ordered.push(withoutCountStamps({ ...row, habit: withoutCountStamps({ ...row.habit, days: add.habit.days, min: add.habit.min }) }));
        return;
      }
      ordered.push(withoutCountStamps(row));
    };
    for (const row of legacy[key] as Row[]) {
      const c = rows.find((r) => r.id === row.id);
      if (c) put(c);
    }
    for (const row of rows) put(row);
    (out as unknown as Record<string, unknown>)[key] = ordered;
  }
  if (hasFuwa(base.mine) || hasFuwa(mine.mine) || hasFuwa(theirs.mine)) {
    const mineClock = merge3(
      { companions: base.mine.companions, sounds: base.mine.sounds, themes: base.mine.themes },
      { companions: mine.mine.companions, sounds: mine.mine.sounds, themes: mine.mine.themes },
      { companions: theirs.mine.companions, sounds: theirs.mine.sounds, themes: theirs.mine.themes },
      { lists: ['companions', 'sounds', 'themes'] }
    );
    out.mine = { ...out.mine, companions: mineClock.companions, sounds: mineClock.sounds, themes: mineClock.themes };
  }
  out.petals = legacy.petals;
  out.count = legacy.count;
  out.log = legacy.log;
  out.misc = legacy.misc;
  return out;
}

/** Combine base, mine and theirs into one. `base` is null when there is no shared base yet (see estimateBase). */
export function merge(base: SyncData | null, mine: SyncData, theirs: SyncData, combined: string[] = []): SyncData {
  const b = base ?? estimateBase(mine, theirs, combined);
  const legacy = mergeObject(
    b as unknown as Record<string, unknown> | undefined,
    mine as unknown as Record<string, unknown>,
    theirs as unknown as Record<string, unknown>,
    []
  ) as unknown as SyncData;
  /* The first sync estimates its own base, which already accounts for count. A later sync can see a day roll. */
  if (base) legacy.count = mergedCount(base, mine, theirs);
  /* Rows without version stamps keep the merge above. Stamped rows pick non-count fields by version vector. */
  const out = hasFuwa(b) || hasFuwa(mine) || hasFuwa(theirs) ? blend(legacy, b, mine, theirs) : legacy;
  /* Merges made on either side are finished here, so a habit used on the other device meanwhile folds in again. */
  applyMoves(out);
  /* Something changed on one side while it was deleted on the other is back in use: it leaves Recently deleted. */
  const active = new Set([...alive(out.habits).map((x) => x.id), ...alive(out.notes).map((x) => x.id), ...alive(out.sessions).map((x) => x.id)]);
  out.trash = out.trash.filter((x) =>
    x.kind === 'habit' ? x.into !== undefined || !active.has(x.habit.id) : x.kind === 'note' ? !active.has(x.note.id) : !active.has(x.session.id)
  );
  return out;
}

/* ---------- what a sync brought ---------- */

/** What changed here in a sync, for the line that drops down from the top ("3 notes · 2 sessions from Pixel"). */
export interface Came {
  notes: number;
  sessions: number;
  habits: number;
  /** Notes and habits that were already here but changed on the other device. */
  changed: number;
  /** Companions, sounds and themes. */
  extras: number;
}

/** Compare this device's synced data before and after a sync. Only what's new or different here counts. */
export function whatCame(before: SyncData, after: SyncData): Came {
  const byId = <T extends { id: string }>(xs: T[]) => new Map(xs.map((x) => [x.id, stable(x)]));
  const count = <T extends { id: string }>(was: T[], now: T[]) => {
    const old = byId(was);
    let added = 0;
    let changed = 0;
    for (const x of now) {
      const o = old.get(x.id);
      if (o === undefined) added++;
      else if (o !== stable(x)) changed++;
    }
    return { added, changed };
  };
  const notes = count(before.notes, after.notes);
  const habits = count(before.habits, after.habits);
  const sessions = count(before.sessions, after.sessions);
  const m = (d: SyncData) => [...d.mine.companions, ...d.mine.sounds, ...d.mine.themes];
  return {
    notes: notes.added,
    sessions: sessions.added,
    habits: habits.added,
    changed: notes.changed + habits.changed,
    extras: count(m(before), m(after)).added
  };
}

/** "3 notes · 2 sessions · 1 habit". Empty when nothing came. */
export function cameText(c: Came): string {
  const part = (n: number, one: string, many = one + 's') => (n ? `${n} ${n === 1 ? one : many}` : '');
  return [
    part(c.notes, 'note'),
    part(c.sessions, 'session'),
    part(c.habits, 'habit'),
    part(c.changed, 'change'),
    part(c.extras, 'companion or sound', 'companions and sounds')
  ]
    .filter(Boolean)
    .join(' · ');
}
