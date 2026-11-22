import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clockText, weekDays } from '$lib/dates';
import { creditSession, currentWeek, daySegments, editHabit, goalText, newHabit, toggleDay } from '$lib/habits';
import { HABIT_COLORS, colorHex, nextColor } from '$lib/colors';
import { sanitize } from '$lib/store.svelte';

beforeEach(() => {
  vi.useFakeTimers();
  /* A Wednesday. */
  vi.setSystemTime(new Date(2026, 10, 11, 9, 0, 0));
});
afterEach(() => vi.useRealTimers());

describe('dates', () => {
  it('the week runs Sunday to Saturday around today', () => {
    expect(weekDays()).toEqual(['2026-11-08', '2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14']);
  });

  it('formats seconds as a clock face', () => {
    expect(clockText(1500)).toBe('25:00');
    expect(clockText(59.2)).toBe('01:00');
    expect(clockText(-3)).toBe('00:00');
  });
});

describe('habits', () => {
  it('a new habit is clean and has its own id', () => {
    const a = newHabit('  Read  ', 3, '40');
    const b = newHabit('Piano', 99, null);
    expect(a).toMatchObject({ name: 'Read', goal: 3, mins: 40, days: {}, min: {} });
    expect(b).toMatchObject({ goal: 7, mins: 0 });
    expect(a.id).not.toBe(b.id);
  });

  it('describes a goal in words', () => {
    expect(goalText(7)).toBe('Every day');
    expect(goalText(1)).toBe('1 time a week');
    expect(goalText(3, 40)).toBe('3 times a week, 40 min');
  });

  it('counts the week, and a hand tick clears the minutes with it', () => {
    const h = newHabit('Read', 3, 40);
    expect(creditSession(h, '2026-11-10', 25)).toBe(false);
    expect(creditSession(h, '2026-11-10', 25)).toBe(true);
    toggleDay(h, '2026-11-11');
    expect(currentWeek(h).count).toBe(2);
    toggleDay(h, '2026-11-10');
    expect(h.min['2026-11-10']).toBeUndefined();
    expect(currentWeek(h).count).toBe(1);
  });
});

describe('habit colours', () => {
  it('new habits take the first colour not in use, and a colour can be changed', () => {
    const a = newHabit('Read', 3, 0, nextColor([]));
    const b = newHabit('Piano', 3, 0, nextColor([a]));
    expect([a.color, b.color]).toEqual(['sage', 'lilac']);
    editHabit(b, 'Piano', 3, 0, 'rose');
    expect(b.color).toBe('rose');
    editHabit(b, 'Piano', 3, 0, 'not-a-colour');
    expect(b.color).toBe('rose');
    expect(nextColor([a, b])).toBe('lilac');
  });

  it('habits saved before colours existed get distinct ones, and junk is replaced', () => {
    const s = sanitize({ habits: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B', color: 'javascript:alert(1)' }, { id: 'c', name: 'C', color: 'sky' }] });
    expect(s.habits.map((h) => h.color)).toEqual(['sage', 'lilac', 'sky']);
    expect(new Set(HABIT_COLORS.map((c) => c.hex)).size).toBe(8);
  });

  it('splits a day into one coloured segment per habit, with the rest as Other', () => {
    const a = newHabit('Read', 3, 0, 'sage');
    const b = newHabit('Piano', 3, 0, 'rose');
    a.min = { '2026-11-11': 25 };
    b.min = { '2026-11-11': 50 };
    expect(daySegments([a, b], '2026-11-11', 100)).toEqual([
      { name: 'Read', color: colorHex('sage'), min: 25 },
      { name: 'Piano', color: colorHex('rose'), min: 50 },
      { name: 'Other', color: '#9a98a8', min: 25 }
    ]);
    expect(daySegments([a, b], '2026-11-10', 30)).toEqual([{ name: 'Other', color: '#9a98a8', min: 30 }]);
    expect(daySegments([a, b], '2026-11-11', 40).map((s) => s.min)).toEqual([25, 15]);
  });
});
