/*
 * The sums behind the Insights view. Everything here is a plain function of the saved data and "today",
 * so it can be tested without a screen. There are no streaks on purpose: the app counts weeks against a
 * weekly goal, so a day off is part of the plan and never "breaks" anything.
 */
import { day, weekStart } from './dates';
import { currentWeek } from './habits';
import type { AppState, Habit } from './types';

/** How many days Looking back lists for each habit and each program. */
export const BY_DAY = 14;

type Log = AppState['log'];

const addDays = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** The last `n` days as date keys, oldest first, ending today. */
export function lastDays(n: number): string[] {
  const t = new Date();
  return Array.from({ length: n }, (_, i) => day(addDays(t, i - n + 1)));
}

export function totals(log: Log): { min: number; sessions: number; days: number } {
  let min = 0;
  let sessions = 0;
  let days = 0;
  for (const v of Object.values(log)) {
    min += v.min;
    sessions += v.n;
    if (v.n > 0) days++;
  }
  return { min, sessions, days };
}

/** Minutes per week for the last `n` weeks (Sunday to Saturday), oldest first. The last one is this week. */
export function weeklyMinutes(log: Log, n = 12): { start: string; label: string; min: number; current: boolean }[] {
  const first = addDays(weekStart(), -7 * (n - 1));
  return Array.from({ length: n }, (_, w) => {
    const s = addDays(first, w * 7);
    let min = 0;
    for (let i = 0; i < 7; i++) min += log[day(addDays(s, i))]?.min ?? 0;
    return { start: day(s), label: s.getMonth() + 1 + '/' + s.getDate(), min, current: w === n - 1 };
  });
}

/** Average minutes on each weekday (Sunday first) over the last `weeks` weeks, counting days with no session as zero. */
export function weekdayAverages(log: Log, weeks = 8): number[] {
  const sum = [0, 0, 0, 0, 0, 0, 0];
  const t = new Date();
  for (let i = 0; i < weeks * 7; i++) {
    const d = addDays(t, -i);
    sum[d.getDay()] += log[day(d)]?.min ?? 0;
  }
  return sum.map((s) => Math.round(s / weeks));
}

/** Per habit over the last `days` days: minutes from the timer, days done, and how many of the last 8 weeks met the weekly goal. */
export function habitRows(habits: Habit[], days = 30): { id: string; name: string; color: string; min: number; done: number; onTarget: number; weeks: number }[] {
  const keys = lastDays(days);
  const WEEKS = 8;
  const start = weekStart();
  return habits.map((h) => {
    let onTarget = 0;
    for (let w = 0; w < WEEKS; w++) {
      const s = addDays(start, -7 * w);
      let count = 0;
      for (let i = 0; i < 7; i++) if (h.days[day(addDays(s, i))]) count++;
      if (count >= (h.goal || 7)) onTarget++;
    }
    return {
      id: h.id,
      name: h.name,
      color: h.color,
      min: keys.reduce((a, k) => a + (h.min?.[k] || 0), 0),
      done: keys.filter((k) => h.days[k]).length,
      onTarget,
      weeks: WEEKS
    };
  });
}

/** How many habits have met this week's goal so far. */
export const goalsMetThisWeek = (habits: Habit[]): number => habits.filter((h) => currentWeek(h).count >= (h.goal || 7)).length;

export interface HabitDay {
  id: string;
  name: string;
  color: string;
  /** Days in `days` that have minutes, newest first. */
  days: { day: string; min: number }[];
}

/** Minutes per day for each habit that has any, over the given days (oldest first). Newest day first. */
export function habitByDay(habits: Habit[], days: string[]): HabitDay[] {
  const newest = [...days].reverse();
  return habits
    .map((h) => {
      const rows = newest.map((k) => ({ day: k, min: h.min?.[k] || 0 })).filter((r) => r.min > 0);
      return { id: h.id, name: h.name, color: h.color, days: rows };
    })
    .filter((h) => h.days.length > 0)
    .sort((a, b) => sumMin(b) - sumMin(a) || a.name.localeCompare(b.name));
}

const sumMin = (h: HabitDay): number => h.days.reduce((s, d) => s + d.min, 0);

export interface ProgramDay {
  name: string;
  /** Days in the window that have seconds, newest first. */
  days: { day: string; secs: number }[];
}

/** Seconds per day for each program that was in front during focus, over the given days (oldest first). */
export function programByDay(log: Record<string, Record<string, number>>, days: string[]): ProgramDay[] {
  const newest = [...days].reverse();
  const names = new Set<string>();
  for (const k of days) for (const name of Object.keys(log[k] ?? {})) names.add(name);
  return [...names]
    .map((name) => {
      const rows = newest.map((k) => ({ day: k, secs: log[k]?.[name] || 0 })).filter((r) => r.secs > 0);
      return { name, days: rows };
    })
    .filter((p) => p.days.length > 0)
    .sort((a, b) => sumSecs(b) - sumSecs(a) || a.name.localeCompare(b.name));
}

const sumSecs = (p: ProgramDay): number => p.days.reduce((s, d) => s + d.secs, 0);

export const WEEKDAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
