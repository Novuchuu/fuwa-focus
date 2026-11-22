import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { daysOf, goalLine, lastWeekSoFar, metricOf, miscTrack, pastStats, prune, recapLine, startedBefore, trackOf, tracks, weeksOf, KEEP_DAYS } from '$lib/together';
import { newHabit } from '$lib/habits';
import { sanitize } from '$lib/store.svelte';
import type { Habit } from '$lib/types';

/* Thursday 19 Nov 2026; the week began Sunday 15 Nov. */
const TODAY = '2026-11-19';
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 10, 19, 15, 0, 0));
});
afterEach(() => vi.useRealTimers());

function piano(): Habit {
  const h = newHabit('Piano', 3, 40);
  h.id = 'hp';
  /* This week: Sun 40, Tue 20 (not done). Last week: Sun 40, Mon 40, Fri 45. */
  Object.assign(h.min, { '2026-11-15': 40, '2026-11-17': 20, '2026-11-08': 40, '2026-11-09': 40, '2026-11-13': 45 });
  Object.assign(h.days, { '2026-11-15': 1, '2026-11-08': 1, '2026-11-09': 1, '2026-11-13': 1 });
  return h;
}
const at = (y: number, m: number, d: number, hh: number, mm = 0) => new Date(y, m - 1, d, hh, mm).getTime();

describe('weeks', () => {
  it('counts each week, with this week only up to today', () => {
    const w = weeksOf(trackOf(piano()), 3, TODAY);
    expect(w.map((x) => [x.min, x.days, x.partial])).toEqual([
      [0, 0, false],
      [125, 3, false],
      [60, 1, true]
    ]);
    expect(w[2].start.getDay()).toBe(0);
  });

  it('compares with last week up to the same weekday', () => {
    /* Sun..Thu of last week: 40 + 40 = 80 (Friday's 45 is not counted yet). */
    expect(lastWeekSoFar(trackOf(piano()), TODAY)).toEqual({ min: 80, days: 2 });
  });

  it('draws days instead of minutes for a habit only ticked by hand', () => {
    const h = newHabit('Water plants', 2, 0);
    h.days['2026-11-16'] = 1;
    const w = weeksOf(trackOf(h), 8, TODAY);
    expect(metricOf(w)).toBe('days');
    expect(goalLine(trackOf(h), 'days')).toBe(2);
    expect(goalLine(trackOf(h), 'min')).toBe(0);
    expect(goalLine(trackOf(piano()), 'min')).toBe(120);
  });

  it('averages only from the first week with anything in it, and leaves this week out', () => {
    const w = weeksOf(trackOf(piano()), 8, TODAY);
    expect(pastStats(w, 'min')).toEqual({ avg: 125, best: 125, soFar: false });
    expect(pastStats(weeksOf(trackOf(newHabit('New', 3, 0)), 8, TODAY), 'min')).toEqual({ avg: 0, best: 0, soFar: true });
    /* In its first week the numbers are this week so far, and say so. */
    const fresh = newHabit('Fresh', 3, 0);
    fresh.min['2026-11-17'] = 30;
    fresh.days['2026-11-17'] = 1;
    expect(pastStats(weeksOf(trackOf(fresh), 8, TODAY), 'min')).toEqual({ avg: 30, best: 30, soFar: true });
  });
});

describe('misc', () => {
  it('is what the day holds beyond the habits, and only shows when there are unlinked sessions', () => {
    const h = piano();
    const s = { habits: [h], log: { '2026-11-15': { min: 65, n: 2 } }, misc: {} as Record<string, number> };
    expect(tracks(s).map((t) => t.name)).toEqual(['Piano']);
    s.misc['2026-11-15'] = 1;
    expect(tracks(s).map((t) => t.name)).toEqual(['Piano', 'Misc']);
    expect(miscTrack(s).minOn('2026-11-15')).toBe(25);
    expect(miscTrack(s).minOn('2026-11-16')).toBe(0);
  });
});

describe('session list', () => {
  it('accounts for every minute the chart counts', () => {
    const t = trackOf(piano());
    const sessions = [
      { id: 's1', h: 'hp', at: at(2026, 11, 17, 19, 30), m: 20, added: false },
      { id: 's2', h: 'other', at: at(2026, 11, 17, 20, 0), m: 30, added: false },
      { id: 's3', h: 'hp', at: at(2026, 11, 15, 8, 25), m: 25, added: false },
      { id: 's4', h: 'hp', at: at(2026, 11, 15, 21, 15), m: 15, added: false }
    ];
    const list = daysOf(t, sessions, '2026-11-08', TODAY);
    expect(list.map((d) => d.k)).toEqual(['2026-11-17', '2026-11-15', '2026-11-13', '2026-11-09', '2026-11-08']);
    const sun = list[1];
    expect(sun.items.map((i) => [i.kind, i.min, i.start?.getHours()])).toEqual([
      ['timer', 25, 8],
      ['timer', 15, 21]
    ]);
    /* Before sessions were kept: the day's total, without a time. */
    expect(list[2].items).toEqual([{ kind: 'earlier', min: 45, start: null }]);
    const all = list.reduce((a, d) => a + d.items.reduce((b, i) => b + i.min, 0), 0);
    expect(all).toBe(weeksOf(t, 2, TODAY).reduce((a, w) => a + w.min, 0));
  });

  it('lists a day ticked by hand, and never more minutes than the day holds', () => {
    const h = newHabit('Stretch', 5, 0);
    h.id = 'hs';
    h.days['2026-11-18'] = 1;
    h.min['2026-11-16'] = 10;
    const list = daysOf(trackOf(h), [{ id: 's1', h: 'hs', at: at(2026, 11, 16, 7), m: 25, added: false }], '2026-11-15', TODAY);
    expect(list.map((d) => [d.k, d.items.map((i) => i.kind + ':' + i.min)])).toEqual([
      ['2026-11-18', ['ticked:0']],
      ['2026-11-16', ['timer:10']]
    ]);
  });

  it('a session that ends after midnight belongs to the day it ended, like its minutes', () => {
    const h = newHabit('Read', 3, 0);
    h.id = 'hr';
    h.min['2026-11-18'] = 30;
    h.days['2026-11-18'] = 1;
    const list = daysOf(trackOf(h), [{ id: 's1', h: 'hr', at: at(2026, 11, 18, 0, 10), m: 30, added: false }], '2026-11-15', TODAY);
    expect(list[0].k).toBe('2026-11-18');
    expect(list[0].items[0].start?.getDate()).toBe(17);
  });
});

describe('keeping sessions', () => {
  it('drops sessions older than the keep window', () => {
    const now = Date.now();
    const old = { id: 'a', h: '', at: now - (KEEP_DAYS + 1) * 86_400_000, m: 5, added: false };
    const fresh = { id: 'b', h: '', at: now - 86_400_000, m: 5, added: false };
    expect(prune([old, fresh], now)).toEqual([fresh]);
  });

  it('saved sessions are cleaned: unknown habits, bad times and empty sessions go, order is restored', () => {
    const s = sanitize({
      habits: [{ id: 'hp', name: 'Piano', goal: 3, days: {}, min: {} }],
      sessions: [
        { h: 'hp', at: at(2026, 11, 18, 20), m: 40, extra: '<img onerror=x>' },
        { h: 'gone', at: at(2026, 11, 18, 9), m: 10 },
        { h: '', at: at(2026, 11, 17, 9), m: 15 },
        { h: 'hp', at: 'soon', m: 10 },
        { h: 'hp', at: at(2026, 11, 18, 21), m: 0 },
        { h: 'hp', at: Date.now() + 5 * 86_400_000, m: 10 },
        'nonsense'
      ]
    });
    expect(s.sessions.map(({ h, at, m }) => ({ h, at, m }))).toEqual([
      { h: '', at: at(2026, 11, 17, 9), m: 15 },
      { h: 'hp', at: at(2026, 11, 18, 20), m: 40 }
    ]);
    /* Sessions saved before ids existed get one, the same one every time the data is read. */
    expect(s.sessions.every((x) => /^s[a-z0-9]+$/.test(x.id))).toBe(true);
    expect(new Set(s.sessions.map((x) => x.id)).size).toBe(2);
  });
});

describe('recap line', () => {
  const r = (name: string, goal: number, now: number, before: number, days: number, beforeDays = 0) => ({ name, goal, now, before, days, beforeDays });
  it('compares the week so far and points at the habit furthest from its goal', () => {
    const rows = [r('Piano', 3, 60, 80, 1, 2), r('Japanese', 7, 80, 40, 4, 3)];
    expect(recapLine({ rows })).toBe("This week you've done 140 minutes, more than this time last week (120). Japanese is on a roll! Maybe some Piano before Saturday?");
    expect(recapLine({ rows, today: 60 })).toBe('60 minutes today and 140 this week, more than this time last week (120). Japanese is on a roll! Maybe some Piano before Saturday?');
    expect(recapLine({ rows: [r('Piano', 3, 0, 0, 0)] })).toMatch(/fresh week/);
    expect(recapLine({ rows: [r('Piano', 3, 0, 30, 0, 1)], you: 'Ren' })).toBe('Nothing yet this week, Ren. Want to start small today?');
    expect(recapLine({ rows: [r('Piano', 3, 120, 120, 3, 3)] })).toBe("This week you've done 120 minutes, the same as this time last week (120). Every weekly goal is met. Well done!");
  });

  it('works in the very first week, before there is a last week to compare with', () => {
    expect(recapLine({ rows: [r('Piano', 3, 0, 0, 0)], first: true })).toBe('Your first week starts here! Even ten minutes on anything counts.');
    const rows = [r('Piano', 3, 40, 0, 1), r('Water plants', 2, 0, 0, 2), r('Reading', 4, 0, 0, 0)];
    expect(recapLine({ rows, today: 40, first: true })).toBe('Your first week so far: 3 check-ins and 40 minutes (40 today). Water plants is off to a good start! Maybe some Reading before Saturday?');
  });

  it('counts check-ins when habits are only ticked by hand', () => {
    expect(recapLine({ rows: [r('Water plants', 2, 0, 0, 2, 1), r('Floss', 7, 0, 0, 3, 4)] })).toBe('5 check-ins this week, the same as this time last week (5). Water plants is on a roll! Maybe some Floss before Saturday?');
  });

  it('knows whether anything was logged before a day', () => {
    const h = newHabit('Piano', 3, 0);
    const s = { habits: [h], log: {} as Record<string, { min: number; n: number }>, misc: {} as Record<string, number> };
    expect(startedBefore(s, '2026-11-15')).toBe(false);
    h.days['2026-11-16'] = 1;
    expect(startedBefore(s, '2026-11-15')).toBe(false);
    h.days['2026-11-14'] = 1;
    expect(startedBefore(s, '2026-11-15')).toBe(true);
    expect(startedBefore({ habits: [], log: { '2026-11-01': { min: 25, n: 1 } }, misc: {} }, '2026-11-15')).toBe(true);
  });
});
