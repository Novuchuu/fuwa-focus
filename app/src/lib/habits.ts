import { day, today, weekStart } from './dates';
import { OTHER_COLOR, colorHex, isColor } from './colors';
import { alive } from '@fuwa/core/merge';
import type { Habit } from './types';

export interface Cell {
  k: string;
  n: number;
  done: boolean;
  today: boolean;
  future: boolean;
  /** Some minutes are in, but not yet the habit's daily minute target. */
  part: boolean;
  /** Belongs to a neighbouring month; rendered as an empty slot in the month view. */
  blank: boolean;
}
export interface Week {
  cells: Cell[];
  count: number;
  /** False for weeks that have not begun yet, which show no tally. */
  started: boolean;
}

export const goalText = (g: number, mins = 0): string =>
  (g >= 7 ? 'Every day' : g + (g === 1 ? ' time' : ' times') + ' a week') + (mins > 0 ? ', ' + mins + ' min' : '');

/** Minutes focused on a habit on a day. */
export const minutesOn = (h: Habit, k: string): number => h.min?.[k] || 0;

function week(h: Habit, start: Date, td: string, month: number | null): Week {
  const cells: Cell[] = [];
  let count = 0;
  const d = new Date(start);
  const started = day(d) <= td;
  for (let c = 0; c < 7; c++, d.setDate(d.getDate() + 1)) {
    const k = day(d);
    const done = !!h.days[k];
    if (done) count++;
    cells.push({ k, n: d.getDate(), done, part: !done && h.mins > 0 && minutesOn(h, k) > 0, today: k === td, future: k > td, blank: month !== null && d.getMonth() !== month });
  }
  return { cells, count, started };
}

/** The current Sunday-to-Saturday week. */
export function currentWeek(h: Habit): Week {
  return week(h, weekStart(), today(), null);
}

/** Every week that touches the given month. Tallies count the full week, even where it crosses a month edge. */
export function monthWeeks(h: Habit, y: number, m: number): Week[] {
  const first = new Date(y, m, 1).getDay();
  const n = new Date(y, m + 1, 0).getDate();
  const td = today();
  const out: Week[] = [];
  for (let r = 0; r < Math.ceil((first + n) / 7); r++) out.push(week(h, new Date(y, m, r * 7 - first + 1), td, m));
  return out;
}

/** Last 17 weeks as a flat list, oldest first, for the column-flow grid. */
export function gridCells(h: Habit): { k: string; level: number; today: boolean; count: number }[] {
  const td = today();
  const start = new Date();
  start.setDate(start.getDate() - (16 * 7 + start.getDay()));
  const out = [];
  for (const d = new Date(start); day(d) <= td; d.setDate(d.getDate() + 1)) {
    const k = day(d);
    const count = h.days[k] || 0;
    out.push({ k, level: Math.min(3, count), today: k === td, count });
  }
  return out;
}

export function editHabit(h: Habit, name: string, goal: number, mins = h.mins, color = h.color): void {
  h.name = name;
  if (isColor(color)) h.color = color;
  h.goal = goal;
  h.mins = cleanMins(mins);
}

/** A new habit, with a fresh id. `mins` is the optional minutes-per-day target as typed into a form. */
export function newHabit(name: string, goal: number, mins: unknown, color = 'sage'): Habit {
  return { color: isColor(color) ? color : 'sage', id: 'h' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36), name: name.trim().slice(0, 40), goal: Math.max(1, Math.min(7, Math.round(goal) || 7)), mins: cleanMins(mins), days: {}, min: {}, look: '', arch: 0, hide: 0, ch: [] };
}

/** Habits in use (not archived), in their order. */
export const activeHabits = (habits: Habit[]): Habit[] => alive(habits).filter((h) => !h.arch);
/** Archive a habit: it keeps everything, but leaves Today, the widgets and the start buttons. */
export function archiveHabit(h: Habit, now = Date.now()): void {
  h.arch = now;
}
export function unarchiveHabit(h: Habit): void {
  h.arch = 0;
}

/** A minute target as typed into a form: whole minutes from 0 (none) to 600. */
export const cleanMins = (v: unknown): number => Math.max(0, Math.min(600, Math.round(Number(v)) || 0));

/**
 * A finished focus session of `mins` minutes on day `k`. Without a minute target the day is ticked at once.
 * With one, the minutes add up and the day is ticked when they reach it. Returns true when the day is done.
 */
export function creditSession(h: Habit, k: string, mins: number): boolean {
  if (!h.min) h.min = {};
  h.min[k] = minutesOn(h, k) + mins;
  if (h.mins > 0 && h.min[k] < h.mins) return !!h.days[k];
  h.days[k] = (h.days[k] || 0) + 1;
  return true;
}

/** Tick or clear a day by hand. Clearing also drops that day's minutes, so the next session starts the count again. */
export function toggleDay(h: Habit, k: string): void {
  if (h.days[k]) {
    delete h.days[k];
    if (h.min) delete h.min[k];
  } else h.days[k] = 1;
}

export interface Segment {
  name: string;
  color: string;
  min: number;
}

/**
 * One day's focused minutes split by habit, for the stacked bars. Habits come in list order so a habit's
 * colour sits in the same place in every bar. Whatever the day's total holds beyond the habits' own minutes
 * (sessions with no habit picked, or time logged before habits kept minutes) is the grey "Other" on top.
 */
export function daySegments(habits: Habit[], k: string, total: number): Segment[] {
  const out: Segment[] = [];
  let used = 0;
  for (const h of habits) {
    const m = Math.min(minutesOn(h, k), Math.max(0, total - used));
    if (m > 0) {
      out.push({ name: h.name, color: colorHex(h.color), min: m });
      used += m;
    }
  }
  if (total - used > 0) out.push({ name: 'Other', color: OTHER_COLOR, min: total - used });
  return out;
}
