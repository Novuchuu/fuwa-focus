/*
 * Merging one habit into another, for two habits that are really the same thing under different names (often
 * after a sync: "Study" on the phone, "School" on the PC).
 *
 * Everything of the merged habit ends up on the kept one: ticked days and minutes add up per day, its sessions and
 * notes point at the kept habit (notes get a "from" tag). The merged habit goes to Recently deleted, and restoring
 * it from there (or Undo) takes exactly that back out again.
 *
 * Syncing: each merge leaves a record in `moved` that syncs like everything else. After every sync `applyMoves`
 * finishes merges on this device's copy: a habit that came back because the other device used it before it heard
 * of the merge is folded in again, adding only what changed since. If both devices merged the same pair in
 * opposite directions, the earlier merge wins and nothing is counted twice.
 *
 * These work on the state passed in, so they can be tested without the store.
 */
import type { AppState, Habit, Moved, Trashed } from './types';
import { KEEP_TRASH } from './trash';

type State = Pick<AppState, 'habits' | 'sessions' | 'notes' | 'trash' | 'link' | 'moved'>;
/** Synced data has no picked habit (it's per device). */
type Synced = Omit<State, 'link'> & { link?: string };

/** Records older than this are dropped: any device that synced since has finished the merge. */
export const KEEP_MOVED_DAYS = 400;
export const KEEP_MOVED = 300;

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
export const sameName = (a: string, b: string): boolean => norm(a) === norm(b);
export const pairKey = (a: string, b: string): string => [a, b].sort().join('|');

function add(into: Record<string, number>, from: Record<string, number>, sign = 1): void {
  for (const [k, v] of Object.entries(from)) {
    const n = (into[k] ?? 0) + sign * v;
    if (n > 0) into[k] = n;
    else delete into[k];
  }
}

/** What merging `from` into `to` brings over, for the confirm screen. */
export function mergeSummary(st: Pick<AppState, 'sessions' | 'notes'>, from: Habit, to: Habit): { days: number; total: number; min: number; sessions: number; notes: number } {
  const days = Object.keys(from.days).filter((k) => from.days[k] > 0);
  const all = new Set([...days, ...Object.keys(to.days).filter((k) => to.days[k] > 0)]);
  return {
    days: days.length,
    total: all.size,
    min: Object.values(from.min ?? {}).reduce((a, b) => a + b, 0),
    sessions: st.sessions.filter((s) => s.h === from.id).length,
    notes: st.notes.filter((n) => n.h === from.id).length
  };
}

/**
 * Merge habit `fromId` into `toId`. `keepName`: 'from' gives the kept habit the merged one's name. Returns the
 * Recently deleted id (Undo restores it), or '' when there's nothing to merge.
 */
export function mergeHabit(st: State, fromId: string, toId: string, keepName: 'to' | 'from' = 'to', now = Date.now()): string {
  const i = st.habits.findIndex((h) => h.id === fromId);
  const to = st.habits.find((h) => h.id === toId);
  if (i < 0 || !to || fromId === toId) return '';
  const from = st.habits[i];
  const rec: Moved = {
    to: toId,
    at: now,
    days: { ...from.days },
    min: { ...(from.min ?? {}) },
    sess: [],
    notes: [],
    toName: keepName === 'from' && from.name !== to.name ? to.name : ''
  };
  add(to.days, from.days);
  to.min ??= {};
  add(to.min, from.min ?? {});
  if (rec.toName) to.name = from.name;
  for (const s of st.sessions) if (s.h === fromId) { s.h = toId; rec.sess.push(s.id); }
  for (const n of st.notes) {
    if (n.h === fromId) {
      rec.notes.push({ id: n.id, hn: n.hn, from: n.from, c: n.c });
      n.from = n.from || from.name;
      n.h = toId;
      n.c = '';
    }
    if (n.h === toId) n.hn = to.name;
  }
  for (const t of st.trash) if (t.kind === 'session' && t.session.h === fromId) t.session.h = toId;
  st.habits.splice(i, 1);
  const link = st.link === fromId;
  if (link) st.link = toId;
  st.moved[fromId] = rec;
  const item: Trashed = { id: 'd' + now.toString(36) + Math.floor(Math.random() * 46656).toString(36), at: now, kind: 'habit', habit: structuredClone($snap(from)), i, link, into: toId };
  st.trash.push(item);
  if (st.trash.length > KEEP_TRASH) st.trash.splice(0, st.trash.length - KEEP_TRASH);
  return item.id;
}

/* Plain copies of Svelte state proxies (structuredClone can't copy those); a plain object passes through. */
function $snap<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

/**
 * Take a merge back out: the merged habit returns as it was, its days and minutes come off the kept habit, and its
 * sessions and notes go back to it. Called by Recently deleted's restore for a merged habit.
 */
export function unmerge(st: State, t: Extract<Trashed, { kind: 'habit' }>): void {
  const id = t.habit.id;
  const rec = st.moved[id];
  delete st.moved[id];
  if (st.habits.some((h) => h.id === id)) return;
  const to = st.habits.find((h) => h.id === (rec?.to ?? t.into));
  if (rec && to) {
    add(to.days, rec.days, -1);
    to.min ??= {};
    add(to.min, rec.min, -1);
    if (rec.toName) to.name = rec.toName;
    for (const n of st.notes) if (n.h === to.id) n.hn = to.name;
  }
  st.habits.splice(Math.min(t.i, st.habits.length), 0, t.habit);
  if (rec) {
    const sess = new Set(rec.sess);
    for (const s of st.sessions) if (sess.has(s.id)) s.h = id;
    for (const was of rec.notes) {
      const n = st.notes.find((x) => x.id === was.id);
      if (n) Object.assign(n, { h: id, hn: t.habit.name, from: was.from, c: was.c });
    }
  }
  if (t.link && (!st.link || st.link === to?.id)) st.link = id;
}

/**
 * Finish every merge on this copy of the data (after a sync). Merges are taken oldest first; one that would undo
 * an earlier one (B into A after A into B) loses. A merged habit that is still here is folded into where it went,
 * adding only what it gained since it was merged; sessions, notes and the picked habit follow.
 */
export function applyMoves(st: Synced): void {
  const recs = Object.entries(st.moved).sort((a, b) => a[1].at - b[1].at);
  const into = new Map<string, string>();
  const final = (id: string): string => {
    const seen = new Set<string>();
    while (into.has(id) && !seen.has(id)) {
      seen.add(id);
      id = into.get(id)!;
    }
    return id;
  };
  for (const [src, r] of recs) if (final(r.to) !== src) into.set(src, r.to);
  if (!into.size) return;
  for (const h of [...st.habits]) {
    if (!into.has(h.id) || !h.name || !h.days) continue;
    const to = st.habits.find((x) => x.id === final(h.id));
    if (!to || to === h) continue;
    const r = st.moved[h.id];
    /* Habits merged into this one after it was itself merged away (only on a device that hadn't heard yet) are already counted where they went. */
    const later = recs.filter(([, x]) => x.to === h.id && x.at > r.at).map(([, x]) => x);
    const gained = (now: Record<string, number>, key: 'days' | 'min') => {
      const out: Record<string, number> = {};
      for (const [k, v] of Object.entries(now)) {
        const d = v - (r[key][k] ?? 0) - later.reduce((a, x) => a + (x[key][k] ?? 0), 0);
        if (d > 0) out[k] = d;
      }
      return out;
    };
    add(to.days, gained(h.days, 'days'));
    to.min ??= {};
    add(to.min, gained(h.min ?? {}, 'min'));
    st.habits.splice(st.habits.indexOf(h), 1);
  }
  const live = new Set(st.habits.map((h) => h.id));
  const follow = (id: string) => (into.has(id) && live.has(final(id)) ? final(id) : id);
  for (const s of st.sessions) s.h = follow(s.h);
  for (const n of st.notes) {
    const to = follow(n.h);
    if (to !== n.h) {
      n.h = to;
      n.c = '';
      n.hn = st.habits.find((h) => h.id === to)?.name ?? n.hn;
    }
  }
  for (const t of st.trash) if (t.kind === 'session') t.session.h = follow(t.session.h);
  if (st.link !== undefined) st.link = follow(st.link);
}

/** Two habits in use with the same name that haven't been marked as separate: the first such pair, or null. */
export function sameNamedPair(st: Pick<AppState, 'habits' | 'apart'>): [Habit, Habit] | null {
  const live = st.habits.filter((h) => !h.arch);
  for (let a = 0; a < live.length; a++)
    for (let b = a + 1; b < live.length; b++)
      if (sameName(live[a].name, live[b].name) && !st.apart[pairKey(live[a].id, live[b].id)]) return [live[a], live[b]];
  return null;
}

/** Which of two habits to keep when merging them: the one with more ticked days (the first on a tie). */
export const keeper = (a: Habit, b: Habit): [keep: Habit, merge: Habit] =>
  Object.keys(b.days).length > Object.keys(a.days).length ? [b, a] : [a, b];
