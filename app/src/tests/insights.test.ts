import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { habitByDay, habitRows, lastDays, programByDay, totals, weekdayAverages, weeklyMinutes } from '$lib/insights';
import { newHabit } from '$lib/habits';

beforeEach(() => {
  vi.useFakeTimers();
  /* Wednesday 11 November 2026. */
  vi.setSystemTime(new Date(2026, 10, 11, 9, 0, 0));
});
afterEach(() => vi.useRealTimers());

const log = {
  '2026-11-11': { min: 50, n: 2 },
  '2026-11-09': { min: 25, n: 1 },
  '2026-11-04': { min: 100, n: 4 },
  '2026-08-01': { min: 25, n: 1 }
};

describe('insights', () => {
  it('adds up everything ever logged', () => {
    expect(totals(log)).toEqual({ min: 200, sessions: 8, days: 4 });
  });

  it('groups minutes into Sunday-to-Saturday weeks, this week last', () => {
    const w = weeklyMinutes(log, 12);
    expect(w).toHaveLength(12);
    expect(w[11]).toMatchObject({ start: '2026-11-08', min: 75, current: true });
    expect(w[10]).toMatchObject({ start: '2026-11-01', label: '11/1', min: 100 });
    expect(w[0].min).toBe(0);
  });

  it('averages each weekday over eight weeks', () => {
    const a = weekdayAverages(log, 8);
    /* Two Wednesdays: 50 and 100 minutes. */
    expect(a[3]).toBe(Math.round(150 / 8));
    expect(a[1]).toBe(Math.round(25 / 8));
    expect(a[6]).toBe(0);
  });

  it('sums a habit over the last 30 days and counts weeks on target', () => {
    const h = newHabit('Read', 2, 0);
    h.days = { '2026-11-09': 1, '2026-11-10': 1, '2026-11-03': 1, '2026-09-01': 1 };
    h.min = { '2026-11-09': 25, '2026-11-10': 25, '2026-09-01': 25 };
    expect(lastDays(3)).toEqual(['2026-11-09', '2026-11-10', '2026-11-11']);
    expect(habitRows([h], 30)[0]).toMatchObject({ min: 50, done: 3, onTarget: 1, weeks: 8 });
  });

  it('lists each habit and each program by day, newest first', () => {
    const h = newHabit('Read', 2, 0);
    h.min = { '2026-11-09': 25, '2026-11-11': 50, '2026-08-01': 10 };
    const days = ['2026-11-09', '2026-11-10', '2026-11-11'];
    expect(habitByDay([h], days)).toEqual([
      { id: h.id, name: 'Read', color: h.color, days: [{ day: '2026-11-11', min: 50 }, { day: '2026-11-09', min: 25 }] }
    ]);
    const apps = { '2026-11-11': { chrome: 120, Code: 60 }, '2026-11-09': { chrome: 30 } };
    expect(programByDay(apps, days)).toEqual([
      { name: 'chrome', days: [{ day: '2026-11-11', secs: 120 }, { day: '2026-11-09', secs: 30 }] },
      { name: 'Code', days: [{ day: '2026-11-11', secs: 60 }] }
    ]);
  });
});
