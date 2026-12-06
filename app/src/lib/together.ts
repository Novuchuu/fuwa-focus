/*
 * The "All habits" view: every habit side by side. Pure functions over the saved state, so they can be
 * tested without a screen. Weeks run Sunday to Saturday, like the rest of the app.
 */
import { day } from './dates';
import { colorHex, OTHER_COLOR } from './colors';
import { minutesOn } from './habits';
import type { AppState, Habit, Session } from './types';

/** How long finished sessions are kept, in days. The longest range the habit page shows is a year. */
export const KEEP_DAYS = 400;
/** At most this many sessions are kept, oldest dropped first. */
export const KEEP_SESSIONS = 6000;
/**
 * The old show-up bonus, no longer awarded. A first sync still counts it so petal totals that already
 * include it line up. New sessions do not add it (timer.svelte.ts).
 */
export const DAILY_BONUS = 10;

/** A habit, or Misc (sessions with no habit picked), seen the same way. */
export interface Track {
  /** The habit's id, or '' for Misc. */
  id: string;
  name: string;
  color: string;
  /** Days a week to aim for; 0 for Misc. */
  goal: number;
  /** Minutes a day that count as done; 0 for none. */
  mins: number;
  minOn: (k: string) => number;
  doneOn: (k: string) => boolean;
}

export function trackOf(h: Habit): Track {
  return { id: h.id, name: h.name, color: colorHex(h.color), goal: h.goal || 7, mins: h.mins, minOn: (k) => minutesOn(h, k), doneOn: (k) => !!h.days[k] };
}

/** Misc: whatever a day's total holds beyond the habits' own minutes, and the days with an unlinked session. */
export function miscTrack(s: Pick<AppState, 'habits' | 'log' | 'misc'>): Track {
  return {
    id: '',
    name: 'Misc',
    color: OTHER_COLOR,
    goal: 0,
    mins: 0,
    minOn: (k) => Math.max(0, (s.log[k]?.min ?? 0) - s.habits.reduce((a, h) => a + minutesOn(h, k), 0)),
    doneOn: (k) => !!s.misc[k]
  };
}

export function tracks(s: Pick<AppState, 'habits' | 'log' | 'misc'>): Track[] {
  /* Archived habits keep their history (their own page still shows it) but leave the overview. */
  const out = s.habits.filter((h) => !h.arch).map(trackOf);
  if (Object.keys(s.misc).length) out.push(miscTrack(s));
  return out;
}

/** The Sunday a date's week starts on, at midnight. */
export const sundayOf = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay());
export const addDays = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const keyOf = (k: string): Date => new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));

export interface WeekStat {
  /** Sunday of the week. */
  start: Date;
  min: number;
  days: number;
  /** True for the current week, which is only counted up to today. */
  partial: boolean;
}

/** The last `n` weeks of a track, oldest first. The current week is counted up to `today` only. */
export function weeksOf(t: Track, n: number, today: string): WeekStat[] {
  const now = sundayOf(keyOf(today));
  const out: WeekStat[] = [];
  for (let w = n - 1; w >= 0; w--) {
    const start = addDays(now, -7 * w);
    let min = 0;
    let days = 0;
    for (let i = 0; i < 7; i++) {
      const k = day(addDays(start, i));
      if (k > today) break;
      min += t.minOn(k);
      if (t.doneOn(k)) days++;
    }
    out.push({ start, min, days, partial: w === 0 });
  }
  return out;
}

/** Minutes and days in last week up to the same weekday as today, to compare a week still under way fairly. */
export function lastWeekSoFar(t: Track, today: string): { min: number; days: number } {
  const td = keyOf(today);
  const start = addDays(sundayOf(td), -7);
  let min = 0;
  let days = 0;
  for (let i = 0; i <= td.getDay(); i++) {
    const k = day(addDays(start, i));
    min += t.minOn(k);
    if (t.doneOn(k)) days++;
  }
  return { min, days };
}

/** Minutes when the track has any in the range; otherwise days, so a habit ticked by hand still draws a line. */
export const metricOf = (weeks: WeekStat[]): 'min' | 'days' => (weeks.some((w) => w.min > 0) ? 'min' : 'days');
export const valueOf = (w: WeekStat, metric: 'min' | 'days'): number => (metric === 'min' ? w.min : w.days);

/** The line drawn as the weekly goal: goal days × daily minutes, or goal days. None for Misc or when there is no minute target to multiply. */
export function goalLine(t: Track, metric: 'min' | 'days'): number {
  if (!t.goal) return 0;
  if (metric === 'days') return t.goal;
  return t.mins > 0 ? t.goal * t.mins : 0;
}

/**
 * Average and best of the finished weeks before this one, counting only from the first week with anything in
 * it, so a habit started three weeks ago is not averaged over eight. In the very first week there are no
 * finished weeks yet: both are this week so far, and `soFar` says so, so the screen can word it that way.
 */
export function pastStats(weeks: WeekStat[], metric: 'min' | 'days'): { avg: number; best: number; soFar: boolean } {
  const past = weeks.filter((w) => !w.partial);
  const first = past.findIndex((w) => w.min > 0 || w.days > 0);
  const used = first < 0 ? [] : past.slice(first);
  if (!used.length) {
    const now = weeks.find((w) => w.partial);
    const v = now ? valueOf(now, metric) : 0;
    return { avg: v, best: v, soFar: true };
  }
  const vals = used.map((w) => valueOf(w, metric));
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  return { avg: metric === 'min' ? Math.round(avg) : Math.round(avg * 10) / 10, best: Math.max(...vals), soFar: false };
}

/** True when anything at all was logged before the day `k` (a key): a minute, a ticked day or an unlinked session. */
export function startedBefore(s: Pick<AppState, 'habits' | 'log' | 'misc'>, k: string): boolean {
  const before = (o: Record<string, unknown>) => Object.keys(o).some((d) => d < k);
  return Object.entries(s.log).some(([d, v]) => d < k && (v.min > 0 || v.n > 0)) || before(s.misc) || s.habits.some((h) => before(h.days) || Object.entries(h.min).some(([d, m]) => d < k && m > 0));
}

export interface DayItem {
  /** Start time of a timed session, or null for minutes or a tick with no session on record. */
  start: Date | null;
  min: number;
  kind: 'timer' | 'earlier' | 'ticked';
  /** The session behind a 'timer' item (for editing it), and whether it was added afterwards. */
  id?: string;
  added?: boolean;
}
export interface DayEntry {
  k: string;
  min: number;
  items: DayItem[];
}

/**
 * Every day from `from` to `to` (keys, inclusive) with something on it, newest first, broken into the sessions
 * on record. Minutes from before sessions were kept show as one "earlier" item, and a day ticked by hand with
 * no minutes as "ticked", so the list accounts for everything the chart counts.
 */
export function daysOf(t: Track, sessions: Session[], from: string, to: string): DayEntry[] {
  const byDay = new Map<string, Session[]>();
  for (const s of sessions) {
    if (s.h !== t.id) continue;
    /* Minutes are credited to the day a session ends on, so it is listed there too. */
    const k = day(new Date(s.at));
    if (k < from || k > to) continue;
    (byDay.get(k) ?? byDay.set(k, []).get(k)!).push(s);
  }
  const out: DayEntry[] = [];
  for (let d = keyOf(to); day(d) >= from; d = addDays(d, -1)) {
    const k = day(d);
    const min = t.minOn(k);
    const list = (byDay.get(k) ?? []).slice().sort((a, b) => a.at - b.at);
    const items: DayItem[] = [];
    let used = 0;
    for (const s of list) {
      /* A session can't show more minutes than the day holds (a day can be cleared by hand). */
      const m = Math.min(s.m, Math.max(0, min - used));
      if (m <= 0) continue;
      items.push({ start: new Date(s.at - s.m * 60_000), min: m, kind: 'timer', id: s.id, added: s.added });
      used += m;
    }
    if (min - used > 0) items.unshift({ start: null, min: min - used, kind: 'earlier' });
    if (!items.length && t.doneOn(k)) items.push({ start: null, min: 0, kind: 'ticked' });
    if (items.length) out.push({ k, min, items });
  }
  return out;
}

/** Sessions worth keeping: newer than KEEP_DAYS, and at most KEEP_SESSIONS of them. */
/** A fresh session id: when it ended, plus a little randomness in case two end in the same millisecond. */
export const newSessionId = (at: number): string => 's' + at.toString(36) + Math.floor(Math.random() * 1296).toString(36);

export function prune(sessions: Session[], now = Date.now()): Session[] {
  const cut = now - KEEP_DAYS * 86_400_000;
  return sessions.filter((s) => s.at >= cut).slice(-KEEP_SESSIONS);
}

export interface RecapRow {
  name: string;
  /** Days a week to aim for; 0 for none. */
  goal: number;
  /** Minutes and days this week so far, and in last week up to the same weekday. */
  now: number;
  before: number;
  days: number;
  beforeDays: number;
}

const count = (n: number, one: string): string => `${n} ${n === 1 ? one : one + 's'}`;

/**
 * What the companion says at the top of All together. It works from the first day: in the first week (nothing
 * logged before it) there is no last week to compare with, so it counts check-ins and minutes so far; a habit
 * only ticked by hand counts in days. Then one habit doing well and one to nudge.
 */
export function recapLine({ rows, today = 0, you = '', first = false }: { rows: RecapRow[]; today?: number; you?: string; first?: boolean }): string {
  const sum = (f: (r: RecapRow) => number) => rows.reduce((a, r) => a + f(r), 0);
  const total = sum((r) => r.now);
  const before = sum((r) => r.before);
  const checkins = sum((r) => r.days);
  const beforeDays = sum((r) => r.beforeDays);
  if (total === 0 && checkins === 0) {
    if (first) return 'Your first week starts here! Even ten minutes on anything counts.';
    if (before === 0 && beforeDays === 0) return 'A fresh week! Even ten minutes on anything counts.';
    return `Nothing yet this week${you ? ', ' + you : ''}. Want to start small today?`;
  }
  const cmp = (a: number, b: number) => (a > b ? 'more than' : a === b ? 'the same as' : 'a little less than');
  let s: string;
  let star: RecapRow | undefined;
  if (first) {
    s = `Your first week so far: ${count(checkins, 'check-in')}${total ? ` and ${total} minutes` : ''}${today ? ` (${today} today)` : ''}.`;
    star = rows.filter((r) => r.days > 0).sort((a, b) => b.days - a.days || b.now - a.now)[0];
    if (star) s += ` ${star.name} is off to a good start!`;
  } else if (total > 0) {
    s = today > 0 ? `${today} minutes today and ${total} this week, ${cmp(total, before)} this time last week (${before}).` : `This week you've done ${total} minutes, ${cmp(total, before)} this time last week (${before}).`;
    star = rows.filter((r) => r.now > r.before).sort((a, b) => b.now - b.before - (a.now - a.before))[0];
    if (star) s += ` ${star.name} is on a roll!`;
  } else {
    s = `${count(checkins, 'check-in')} this week, ${cmp(checkins, beforeDays)} this time last week (${beforeDays}).`;
    star = rows.filter((r) => r.days > r.beforeDays).sort((a, b) => b.days - b.beforeDays - (a.days - a.beforeDays))[0];
    if (star) s += ` ${star.name} is on a roll!`;
  }
  const behind = rows.filter((r) => r.goal && r.days < r.goal && r !== star).sort((a, b) => a.days / a.goal - b.days / b.goal)[0];
  if (behind) s += ` Maybe some ${behind.name} before Saturday?`;
  else if (rows.some((r) => r.goal) && rows.every((r) => !r.goal || r.days >= r.goal)) s += ' Every weekly goal is met. Well done!';
  return s;
}
