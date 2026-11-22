/*
 * Changing sessions after the fact: adding one that wasn't timed, editing one (habit, length, day) and removing
 * one. A session's minutes live in several places, so every change keeps them all in step:
 *   S.log[day]        the day's total minutes and session count (Timer screen, charts)
 *   habit.min[day]    the habit's minutes that day
 *   habit.days[day]   whether (and how often) the habit's day is ticked
 *   S.misc[day]       sessions with no habit that day (the Misc card)
 *
 * A day's tick is rebuilt from the sessions left on it, the same way finishing them would have ticked it, and a
 * tick made by hand on top of that is kept. Minutes from before sessions were recorded one by one stay as they
 * are. Petals are never taken back (they are just for fun), and added sessions don't earn any.
 */
import { day } from './dates';
import { minutesOn } from './habits';
import { newSessionId } from './together';
import type { AppState, Habit, Session } from './types';

type State = Pick<AppState, 'sessions' | 'habits' | 'log' | 'misc'>;

const sameDay = (s: Session, k: string) => day(new Date(s.at)) === k;

/** How many ticks a run of sessions earns on a day, starting from `base` minutes already there (creditSession's rule). */
function ticksFor(h: Habit, base: number, mins: number[]): number {
  let total = base;
  let n = h.mins > 0 ? (base >= h.mins ? 1 : 0) : base > 0 ? 1 : 0;
  for (const m of mins) {
    total += m;
    if (h.mins === 0 || total >= h.mins) n++;
  }
  return n;
}

/** Run `change` on the sessions, then rebuild one habit's minutes and tick for day k around it. */
function rebuildHabitDay(st: State, h: Habit, k: string, change: () => void): void {
  const before = st.sessions.filter((s) => s.h === h.id && sameDay(s, k)).sort((a, b) => a.at - b.at);
  const timed = before.reduce((a, s) => a + s.m, 0);
  /* Minutes on the day that no recorded session accounts for (older data). */
  const base = Math.max(0, minutesOn(h, k) - timed);
  const handExtra = Math.max(0, (h.days[k] || 0) - ticksFor(h, base, before.map((s) => s.m)));
  change();
  const after = st.sessions.filter((s) => s.h === h.id && sameDay(s, k)).sort((a, b) => a.at - b.at);
  const mins = base + after.reduce((a, s) => a + s.m, 0);
  if (!h.min) h.min = {};
  if (mins > 0) h.min[k] = mins;
  else delete h.min[k];
  const ticks = ticksFor(h, base, after.map((s) => s.m)) + handExtra;
  if (ticks > 0) h.days[k] = ticks;
  else delete h.days[k];
}

/** Run `change`, then rebuild the Misc count for day k around it. */
function rebuildMiscDay(st: State, k: string, change: () => void): void {
  const count = () => st.sessions.filter((s) => s.h === '' && sameDay(s, k)).length;
  const base = Math.max(0, (st.misc[k] || 0) - count());
  change();
  const n = base + count();
  if (n > 0) st.misc[k] = n;
  else delete st.misc[k];
}

/** Apply `change` and keep everything for the days and habits it touches in step. */
function rebuild(st: State, touched: { h: string; k: string }[], change: () => void): void {
  /* Nest the rebuilds so each sees the sessions before and after the one change. */
  const steps = [...new Map(touched.map((t) => [t.h + '|' + t.k, t])).values()];
  const run = steps.reduceRight<() => void>((inner, t) => {
    const h = st.habits.find((x) => x.id === t.h);
    if (h) return () => rebuildHabitDay(st, h, t.k, inner);
    if (t.h === '') return () => rebuildMiscDay(st, t.k, inner);
    return inner;
  }, change);
  run();
}

function logAdd(st: State, k: string, min: number, n: number): void {
  const lg = st.log[k] ?? { min: 0, n: 0 };
  lg.min = Math.max(0, lg.min + min);
  lg.n = Math.max(0, lg.n + n);
  if (lg.min === 0 && lg.n === 0) delete st.log[k];
  else st.log[k] = lg;
}

/** A session that wasn't timed: `h` ('' for Misc), when it ended, how long. Returns the new session. */
export function addSession(st: State, h: string, at: number, m: number): Session {
  const s: Session = { id: newSessionId(at), h, at, m: Math.max(1, Math.min(1440, Math.round(m))), added: true };
  const k = day(new Date(at));
  rebuild(st, [{ h, k }], () => {
    st.sessions.push(s);
    st.sessions.sort((a, b) => a.at - b.at);
  });
  logAdd(st, k, s.m, 1);
  return s;
}

/** Take a session out (for deleting, or before moving it). Returns it, or null when there is no such session. */
export function removeSession(st: State, id: string): Session | null {
  const i = st.sessions.findIndex((s) => s.id === id);
  if (i < 0) return null;
  const s = st.sessions[i];
  const k = day(new Date(s.at));
  rebuild(st, [{ h: s.h, k }], () => {
    st.sessions.splice(i, 1);
  });
  logAdd(st, k, -s.m, -1);
  return s;
}

/** Put a session back exactly as it was (Undo, or Restore from Recently deleted). */
export function putBack(st: State, s: Session): void {
  if (st.sessions.some((x) => x.id === s.id)) return;
  const k = day(new Date(s.at));
  rebuild(st, [{ h: s.h, k }], () => {
    st.sessions.push(s);
    st.sessions.sort((a, b) => a.at - b.at);
  });
  logAdd(st, k, s.m, 1);
}

/**
 * Change a session's habit, length or day (the time of day is kept when the day changes). A habit that no
 * longer exists is treated as Misc.
 */
export function editSession(st: State, id: string, change: { h?: string; m?: number; day?: string }): Session | null {
  const old = st.sessions.find((s) => s.id === id);
  if (!old) return null;
  const h = change.h !== undefined && (change.h === '' || st.habits.some((x) => x.id === change.h)) ? change.h : old.h;
  const m = change.m !== undefined ? Math.max(1, Math.min(1440, Math.round(change.m))) : old.m;
  let at = old.at;
  if (change.day && /^\d{4}-\d{2}-\d{2}$/.test(change.day)) {
    const t = new Date(old.at);
    at = new Date(+change.day.slice(0, 4), +change.day.slice(5, 7) - 1, +change.day.slice(8, 10), t.getHours(), t.getMinutes(), t.getSeconds()).getTime();
  }
  if (h === old.h && m === old.m && at === old.at) return old;
  removeSession(st, id);
  const next: Session = { ...old, h, m, at };
  putBack(st, next);
  return next;
}

/** Sessions of one habit ('' = Misc) newest first, for lists. */
export const sessionsOf = (st: Pick<State, 'sessions'>, h: string): Session[] => st.sessions.filter((s) => s.h === h).slice().reverse();
