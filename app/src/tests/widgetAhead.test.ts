import { afterEach, describe, expect, it, vi } from 'vitest';
import { newHabit } from '$lib/habits';
import { S, widgetSummary, WIDGET_AHEAD } from '$lib/store.svelte';

afterEach(() => vi.useRealTimers());

describe('the widgets after midnight', () => {
  it('get the coming days ahead of time, with nothing done yet', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 27, 21, 0)); // Friday 27 Nov, evening
    const piano = { ...newHabit('Piano', 3, 0), days: { '2026-11-23': 1, '2026-11-27': 1 } as Record<string, 1>, min: { '2026-11-27': 20 } };
    S.habits = [piano];
    S.notes = [];
    const w = widgetSummary();
    expect(w.d).toBe('2026-11-27');
    expect(w.habits[0]).toMatchObject({ done: true, week: 2, today: 20 });
    expect(w.ahead.map((a) => a.d)).toEqual(['2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03']);
    expect(w.ahead).toHaveLength(WIDGET_AHEAD);
    const sat = w.ahead[0];
    /* Saturday: the same week, so the week still counts 2, but today isn't done. */
    expect(sat).toMatchObject({ done: 0, min: 0, hello2: 'Piano next?' });
    expect(sat.habits[0]).toMatchObject({ done: false, week: 2, today: 0, days: [0, 1, 0, 0, 0, 1, 0] });
    /* Sunday: a new week starts at 0, all still to come after today. */
    expect(w.ahead[1].habits[0]).toMatchObject({ week: 0, days: [0, 2, 2, 2, 2, 2, 2] });
  });
});
