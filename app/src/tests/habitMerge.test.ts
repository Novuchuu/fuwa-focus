import { describe, expect, it } from 'vitest';
import { mergeHabit, applyMoves, sameNamedPair, pairKey, keeper, mergeSummary } from '$lib/habitMerge';
import { restore } from '$lib/trash';
import { merge, syncedPart } from '$lib/sync';
import { sanitize } from '$lib/store.svelte';
import type { AppState, Habit, Note, Session } from '$lib/types';

const habit = (id: string, extra: Partial<Habit> = {}): Habit =>
  ({ id, name: id, goal: 3, color: 'sage', mins: 0, days: {}, min: {}, look: '', arch: 0, hide: 0, ch: [], ...extra }) as Habit;
const T0 = Date.now() - 10 * 86_400_000;
const sess = (id: string, h: string, m = 25, at = T0): Session => ({ id, h, at, m, added: false });
const note = (id: string, h: string): Note => ({ id, at: T0, d: '2026-11-10', h, hn: h, t: 'hi', qa: {}, media: [], s: 0, m: 0, adds: [], from: '', c: '' }) as unknown as Note;

function state(over: Partial<AppState> = {}): AppState {
  return { ...sanitize({}), onboarded: true, ...over };
}
const A = '2026-11-10';
const B = '2026-11-11';

describe('merging a habit into another', () => {
  it('adds up days and minutes, moves sessions and notes, and keeps the picked habit', () => {
    const st = state({
      habits: [habit('study', { days: { [A]: 1 }, min: { [A]: 30 } }), habit('school', { name: 'School', days: { [A]: 1, [B]: 1 }, min: { [A]: 20, [B]: 40 } })],
      sessions: [sess('s1', 'school'), sess('s2', 'study')],
      notes: [note('n1', 'school')],
      link: 'school'
    });
    expect(mergeSummary(st, st.habits[1], st.habits[0])).toMatchObject({ days: 2, total: 2, min: 60, sessions: 1, notes: 1 });
    const id = mergeHabit(st, 'school', 'study');
    expect(st.habits.map((h) => h.id)).toEqual(['study']);
    expect(st.habits[0].days).toEqual({ [A]: 2, [B]: 1 });
    expect(st.habits[0].min).toEqual({ [A]: 50, [B]: 40 });
    expect(st.sessions.every((s) => s.h === 'study')).toBe(true);
    expect(st.notes[0]).toMatchObject({ h: 'study', from: 'School' });
    expect(st.link).toBe('study');
    expect(st.trash.find((t) => t.id === id)).toMatchObject({ kind: 'habit', into: 'study' });

    expect(restore(st, id)).toBe(true);
    expect(st.habits.map((h) => h.id)).toEqual(['study', 'school']);
    expect(st.habits[0].days).toEqual({ [A]: 1 });
    expect(st.habits[0].min).toEqual({ [A]: 30 });
    expect(st.sessions.find((s) => s.id === 's1')!.h).toBe('school');
    expect(st.notes[0]).toMatchObject({ h: 'school', from: '' });
    expect(st.link).toBe('school');
    expect(st.moved).toEqual({});
  });

  it('can keep the merged habit’s name, and undo puts the old name back', () => {
    const st = state({ habits: [habit('study', { name: 'Study' }), habit('school', { name: 'School' })] });
    const id = mergeHabit(st, 'school', 'study', 'from');
    expect(st.habits[0].name).toBe('School');
    restore(st, id);
    expect(st.habits[0].name).toBe('Study');
  });

  it('survives saving and loading', () => {
    const st = state({ habits: [habit('a', { days: { [A]: 1 } }), habit('b', { days: { [B]: 1 } })] });
    mergeHabit(st, 'b', 'a');
    const back = sanitize(JSON.parse(JSON.stringify(st)));
    expect(back.moved.b).toMatchObject({ to: 'a', days: { [B]: 1 } });
    expect(back.trash[0]).toMatchObject({ kind: 'habit', into: 'a' });
  });
});

describe('merges and syncing', () => {
  const both = () => state({ habits: [habit('study', { days: { [A]: 1 } }), habit('school', { days: { [B]: 1 } })], sessions: [sess('s1', 'school')] });

  it('a plain sync carries the merge to the other device', () => {
    const base = syncedPart(both());
    const mine = both();
    mergeHabit(mine, 'school', 'study');
    const out = merge(base, syncedPart(mine), syncedPart(both()));
    expect(out.habits.map((h) => h.id)).toEqual(['study']);
    expect(out.habits[0].days).toEqual({ [A]: 1, [B]: 1 });
    expect(out.sessions[0].h).toBe('study');
  });

  it('a habit used on the other device before it heard of the merge folds in, counting only what is new', () => {
    const base = syncedPart(both());
    const mine = both();
    mergeHabit(mine, 'school', 'study');
    const theirs = both();
    theirs.habits[1].days['2026-11-12'] = 1;
    theirs.habits[1].min['2026-11-12'] = 25;
    theirs.sessions.push(sess('s2', 'school', 25, T0 + 86_400_000));
    const out = merge(base, syncedPart(mine), syncedPart(theirs));
    expect(out.habits.map((h) => h.id)).toEqual(['study']);
    expect(out.habits[0].days).toEqual({ [A]: 1, [B]: 1, '2026-11-12': 1 });
    expect(out.habits[0].min['2026-11-12']).toBe(25);
    expect(out.sessions.map((s) => s.h)).toEqual(['study', 'study']);
    expect(out.trash.some((t) => t.kind === 'habit' && t.into === 'study')).toBe(true);
  });

  it('opposite merges on two devices: the earlier one wins and nothing counts twice', () => {
    const base = syncedPart(both());
    const mine = both();
    mergeHabit(mine, 'school', 'study', 'to', Date.now() - 2000);
    const theirs = both();
    mergeHabit(theirs, 'study', 'school', 'to', Date.now() - 1000);
    const out = merge(base, syncedPart(mine), syncedPart(theirs));
    expect(out.habits.map((h) => h.id)).toEqual(['study']);
    expect(out.habits[0].days).toEqual({ [A]: 1, [B]: 1 });
    expect(out.sessions[0].h).toBe('study');
  });

  it('applying the merges again changes nothing', () => {
    const st = both();
    mergeHabit(st, 'school', 'study');
    const before = JSON.stringify(st);
    applyMoves(st);
    expect(JSON.stringify(st)).toBe(before);
  });
});

describe('same-named habits', () => {
  it('finds a pair until it is marked as separate', () => {
    const st = state({ habits: [habit('a', { name: 'Study' }), habit('b', { name: ' study ' }), habit('c', { name: 'Piano' })] });
    expect(sameNamedPair(st)!.map((h) => h.id)).toEqual(['a', 'b']);
    st.apart[pairKey('b', 'a')] = Date.now();
    expect(sameNamedPair(st)).toBeNull();
  });

  it('keeps the one with more history', () => {
    const [keep] = keeper(habit('a', { days: { [A]: 1 } }), habit('b', { days: { [A]: 1, [B]: 1 } }));
    expect(keep.id).toBe('b');
  });
});
