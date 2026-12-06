import { describe, expect, it } from 'vitest';
import { merge, syncedPart, withSynced, stable, fingerprint, sameNamed, combineHabits, DEVICE_ONLY, type SyncData } from '$lib/sync';
import { sanitize } from '$lib/store.svelte';
import type { AppState, Habit, Note, Session } from '$lib/types';

const habit = (id: string, extra: Partial<Habit> = {}): Habit =>
  ({ id, name: id, goal: 3, color: 'sage', mins: 0, days: {}, min: {}, look: '', arch: 0, hide: 0, ch: [], ...extra }) as Habit;
const sess = (id: string, at: number, m = 25, h = 'h1'): Session => ({ id, h, at, m, added: false });

function state(over: Partial<AppState> = {}): AppState {
  return { ...sanitize({}), onboarded: true, ...over };
}
const part = (over: Partial<AppState> = {}) => syncedPart(state(over));

describe('merge', () => {
  it('keeps both sides when nothing conflicts', () => {
    const base = part({ habits: [habit('h1')] });
    const mine = part({ habits: [habit('h1'), habit('h2')] });
    const theirs = part({ habits: [habit('h1'), habit('h3')] });
    expect(merge(base, mine, theirs).habits.map((h) => h.id)).toEqual(['h1', 'h2', 'h3']);
  });

  it('merges changes to different fields of the same habit', () => {
    const base = part({ habits: [habit('h1', { name: 'Piano', color: 'sage' })] });
    const mine = part({ habits: [habit('h1', { name: 'Piano practice', color: 'sage' })] });
    const theirs = part({ habits: [habit('h1', { name: 'Piano', color: 'rose' })] });
    const h = merge(base, mine, theirs).habits[0];
    expect(h.name).toBe('Piano practice');
    expect(h.color).toBe('rose');
  });

  it('adds up minutes logged on both devices on the same day', () => {
    const base = part({ habits: [habit('h1', { min: { '2026-11-20': 10 } })], log: { '2026-11-20': { min: 10, n: 1 } }, petals: 100 });
    const mine = part({ habits: [habit('h1', { min: { '2026-11-20': 40 } })], log: { '2026-11-20': { min: 40, n: 2 } }, petals: 130 });
    const theirs = part({ habits: [habit('h1', { min: { '2026-11-20': 30 } })], log: { '2026-11-20': { min: 30, n: 2 } }, petals: 120 });
    const out = merge(base, mine, theirs);
    expect(out.habits[0].min['2026-11-20']).toBe(60);
    expect(out.log['2026-11-20']).toEqual({ min: 60, n: 3 });
    expect(out.petals).toBe(150);
  });

  it('adds counts even when both devices end up with the same numbers', () => {
    const base = part({ habits: [habit('h1', { min: { d: 10 } })], log: { d: { min: 10, n: 1 } } });
    const both = part({ habits: [habit('h1', { min: { d: 35 } })], log: { d: { min: 35, n: 2 } } });
    const out = merge(base, both, structuredClone(both));
    expect(out.habits[0].min.d).toBe(60);
    expect(out.log.d).toEqual({ min: 60, n: 3 });
  });

  it('keeps sessions from both sides, in time order', () => {
    const base = part({ sessions: [sess('a', 100)] });
    const mine = part({ sessions: [sess('a', 100), sess('c', 300)] });
    const theirs = part({ sessions: [sess('a', 100), sess('b', 200)] });
    expect(merge(base, mine, theirs).sessions.map((s) => s.id)).toEqual(['a', 'b', 'c']);
  });

  it('deletes what one side deleted and the other left alone', () => {
    const base = part({ habits: [habit('h1'), habit('h2')] });
    const mine = part({ habits: [habit('h1')] });
    const theirs = part({ habits: [habit('h1'), habit('h2')] });
    expect(merge(base, mine, theirs).habits.map((h) => h.id)).toEqual(['h1']);
  });

  it('keeps something deleted on one side but changed on the other, and takes it out of Recently deleted', () => {
    const h2 = habit('h2');
    const base = part({ habits: [habit('h1'), h2] });
    const mine = part({ habits: [habit('h1')], trash: [{ id: 't1', at: 5, kind: 'habit', habit: h2, i: 1, link: false }] });
    const theirs = part({ habits: [habit('h1'), habit('h2', { name: 'Renamed' })] });
    const out = merge(base, mine, theirs);
    expect(out.habits.map((h) => h.name)).toEqual(['h1', 'Renamed']);
    expect(out.trash).toEqual([]);
  });

  it('keeps this device’s value when both changed the same setting', () => {
    const base = part({ you: 'Ren' });
    expect(merge(base, part({ you: 'Rennie' }), part({ you: 'R' })).you).toBe('Rennie');
    expect(merge(base, part({ you: 'Ren' }), part({ you: 'R' })).you).toBe('R');
  });

  it('with no base, keeps everything and takes the larger count', () => {
    const mine = part({ habits: [habit('h1', { min: { d: 20 } })], notes: [{ id: 'n1', at: 1 } as Note] });
    const theirs = part({ habits: [habit('h1', { min: { d: 30 } }), habit('h2')], notes: [{ id: 'n2', at: 2 } as Note] });
    const out = merge(null, mine, theirs);
    expect(out.habits.map((h) => h.id)).toEqual(['h1', 'h2']);
    expect(out.habits[0].min.d).toBe(30);
    expect(out.notes.map((n) => n.id)).toEqual(['n1', 'n2']);
  });

  describe('the first sync (no base)', () => {
    const D = new Date(2026, 10, 20, 9).getTime();
    const H = 3_600_000;
    it('adds up petals and minutes from two devices used on their own', () => {
      const mine = part({ habits: [habit('h1', { min: { '2026-11-20': 25 }, days: { '2026-11-20': 1 } })], sessions: [sess('a', D)], log: { '2026-11-20': { min: 25, n: 1 } }, petals: 35 });
      const theirs = part({ habits: [habit('h1', { min: { '2026-11-20': 40 }, days: { '2026-11-20': 1 } })], sessions: [sess('b', D + H, 40)], log: { '2026-11-20': { min: 40, n: 1 } }, petals: 50 });
      const out = merge(null, mine, theirs);
      /* Each saved total already includes its old show-up bonus, so both totals count. */
      expect(out.petals).toBe(85);
      expect(out.log['2026-11-20']).toEqual({ min: 65, n: 2 });
      expect(out.habits[0].min['2026-11-20']).toBe(65);
      expect(out.habits[0].days['2026-11-20']).toBe(2);
      expect(out.sessions.map((x) => x.id)).toEqual(['a', 'b']);
    });

    it('counts what both already had once (both started from one backup)', () => {
      const old = { sessions: [sess('a', D - 48 * H, 30)], log: { '2026-11-18': { min: 30, n: 1 } }, petals: 1000 };
      const mine = part({ habits: [habit('h1')], ...old, sessions: [...old.sessions, sess('m', D, 20)], log: { ...old.log, '2026-11-20': { min: 20, n: 1 } }, petals: 1030 });
      const theirs = part({ habits: [habit('h1')], ...old, sessions: [...old.sessions, sess('t', D + 2 * H, 15)], log: { ...old.log, '2026-11-20': { min: 15, n: 1 } }, petals: 1015 });
      const out = merge(null, mine, theirs);
      /* 1000 shared, plus what each side saved on top (including the old show-up bonus already in the total). */
      expect(out.petals).toBe(1045);
      expect(out.log['2026-11-18']).toEqual({ min: 30, n: 1 });
      expect(out.log['2026-11-20']).toEqual({ min: 35, n: 2 });
    });

    it('leaves two identical copies as they are', () => {
      const one = part({ habits: [habit('h1', { min: { d: 30 }, days: { d: 1 } })], sessions: [sess('a', D, 30)], log: { d: { min: 30, n: 1 } }, petals: 40 });
      expect(stable(merge(null, one, structuredClone(one)))).toBe(stable(one));
    });

    it('can combine same-named habits made on each device, keeping all their sessions and notes', () => {
      const mine = part({ habits: [habit('pA', { name: 'Piano', min: { '2026-11-20': 25 } }), habit('rA', { name: 'Reading' })], sessions: [sess('a', D, 25, 'pA')], notes: [{ id: 'n1', at: 1, h: 'pA' } as Note] });
      const theirs = part({ habits: [habit('pB', { name: ' piano ', color: 'rose', min: { '2026-11-20': 40 } }), habit('rB', { name: 'Reading' })], sessions: [sess('b', D + H, 40, 'pB')], notes: [{ id: 'n2', at: 2, h: 'pB' } as Note] });
      expect(sameNamed(mine, theirs)).toEqual([{ mine: 'pA', theirs: 'pB', name: 'Piano' }, { mine: 'rA', theirs: 'rB', name: 'Reading' }]);
      /* Combine Piano, keep the two Readings apart. */
      const out = merge(null, mine, combineHabits(theirs, { pB: 'pA' }), ['pA']);
      expect(out.habits.map((h) => [h.id, h.name])).toEqual([['pA', 'Piano'], ['rA', 'Reading'], ['rB', 'Reading']]);
      expect(out.habits[0].min['2026-11-20']).toBe(65);
      expect(out.sessions.map((x) => x.h)).toEqual(['pA', 'pA']);
      expect(out.notes.map((n) => n.h)).toEqual(['pA', 'pA']);
    });
  });

  it('gives the same result whichever device holds which side when nothing conflicts', () => {
    const base = part({ habits: [habit('h1')], sessions: [sess('a', 1)] });
    const a = part({ habits: [habit('h1', { goal: 5 })], sessions: [sess('a', 1), sess('b', 2)] });
    const b = part({ habits: [habit('h1'), habit('h9')], sessions: [sess('a', 1), sess('c', 3)] });
    expect(stable(merge(base, a, b).sessions)).toBe(stable(merge(base, b, a).sessions));
  });

  it('never syncs device settings, and the merged state passes the data check', () => {
    const me = state({ dark: 'dark', icon: 'x', link: 'h1', habits: [habit('h1')] });
    const d = syncedPart(me);
    for (const k of DEVICE_ONLY) expect(k in d).toBe(false);
    expect(DEVICE_ONLY).toContain('releaseUpdates');
    expect(me.releaseUpdates).toBe(false);
    expect(sanitize({ releaseUpdates: true }).releaseUpdates).toBe(true);
    expect(sanitize({ releaseUpdates: 'yes' }).releaseUpdates).toBe(false);
    const other = withSynced(state({ dark: 'light', icon: '' }), d);
    expect(other.dark).toBe('light');
    expect(other.habits.map((h) => h.id)).toEqual(['h1']);
    expect(sanitize(other).habits.length).toBe(1);
  });

  it('fingerprints the same data the same way, whatever the key order', async () => {
    const a = part({ you: 'Ren' }) as SyncData;
    const b = Object.fromEntries(Object.entries(a).reverse()) as unknown as SyncData;
    expect(await fingerprint(a)).toBe(await fingerprint(b));
  });

  const fri = '2026-11-27';
  const sat = '2026-11-28';
  const week = { '2026-11-23': 1, [fri]: 1 };
  /** Friday's sync, then both devices log Saturday before the next one. */
  function rolled(over: Partial<AppState> = {}) {
    return part({
      habits: [habit('h1', { min: { [fri]: 20 }, days: { ...week } })],
      log: { [fri]: { min: 20, n: 1 } },
      petals: 20,
      count: 3,
      lastBonus: fri,
      ...over
    });
  }

  it('adds a new day logged on both devices, and counts the long break from that day', () => {
    const base = rolled();
    const mine = rolled({
      habits: [habit('h1', { min: { [fri]: 30, [sat]: 15 }, days: { ...week, [fri]: 2, [sat]: 1 } })],
      log: { [fri]: { min: 30, n: 2 }, [sat]: { min: 15, n: 1 } },
      sessions: [sess('local', new Date(2026, 10, 28, 0, 15).getTime(), 15)],
      petals: 55,
      count: 1,
      lastBonus: sat
    });
    const theirs = rolled({
      habits: [habit('h1', { min: { [fri]: 20, [sat]: 25 }, days: { ...week, [sat]: 1 } })],
      log: { [fri]: { min: 20, n: 1 }, [sat]: { min: 25, n: 1 } },
      sessions: [sess('pc', new Date(2026, 10, 28, 0, 5).getTime(), 25)],
      petals: 55,
      count: 1,
      lastBonus: sat
    });
    const out = merge(base, mine, theirs);
    /* Friday already in the base: only the new 10 minutes, not a second copy of the 20. */
    expect(out.log[fri]).toEqual({ min: 30, n: 2 });
    expect(out.habits[0].min[fri]).toBe(30);
    expect(out.habits[0].days[fri]).toBe(2);
    /* Saturday was on neither side at the last sync, so both sessions count. */
    expect(out.log[sat]).toEqual({ min: 40, n: 2 });
    expect(out.habits[0].min[sat]).toBe(40);
    expect(out.habits[0].days[sat]).toBe(2);
    expect(out.habits[0].days['2026-11-23']).toBe(1);
    expect(out.petals).toBe(90);
    expect(out.count).toBe(2);
    expect(out.lastBonus).toBe(sat);
    expect(out.sessions.map((s) => s.id)).toEqual(['pc', 'local']);
  });

  it('a midnight split during a sync is added to the other device’s new day, not dropped', () => {
    const snapshot = rolled();
    const now = rolled({
      habits: [habit('h1', { min: { [fri]: 30, [sat]: 15 }, days: { ...week, [fri]: 2, [sat]: 1 } })],
      log: { [fri]: { min: 30, n: 2 }, [sat]: { min: 15, n: 1 } },
      sessions: [sess('split', new Date(2026, 10, 28, 0, 15).getTime(), 15)],
      petals: 55,
      count: 1,
      lastBonus: sat
    });
    /* What was sent: the other device's Saturday, and none of the split (it had not finished yet). */
    const merged = rolled({
      habits: [habit('h1', { min: { [fri]: 20, [sat]: 25 }, days: { ...week, [sat]: 1 } })],
      log: { [fri]: { min: 20, n: 1 }, [sat]: { min: 25, n: 1 } },
      sessions: [sess('pc', new Date(2026, 10, 28, 0, 5).getTime(), 25)],
      petals: 55,
      count: 1,
      lastBonus: sat
    });
    const out = merge(snapshot, now, merged);
    expect(out.log[fri]).toEqual({ min: 30, n: 2 });
    expect(out.log[sat]).toEqual({ min: 40, n: 2 });
    expect(out.habits[0].days[sat]).toBe(2);
    expect(out.habits[0].days['2026-11-23']).toBe(1);
    expect(out.count).toBe(2);
    expect(out.sessions.map((s) => s.id)).toEqual(['pc', 'split']);
  });
});
