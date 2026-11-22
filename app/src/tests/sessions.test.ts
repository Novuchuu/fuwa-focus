import { describe, expect, it } from 'vitest';
import { addSession, removeSession, editSession, putBack } from '$lib/sessions';
import { trashSession, restore } from '$lib/trash';
import { newHabit } from '$lib/habits';
import type { AppState, Habit } from '$lib/types';

const at = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m).getTime();
const K = (d: number) => `2026-11-${String(d).padStart(2, '0')}`;
const habit = (id: string, mins = 0): Habit => ({ ...newHabit(id, 3, mins), id });
type St = Pick<AppState, 'sessions' | 'habits' | 'log' | 'misc' | 'trash' | 'notes' | 'link'>;
const state = (habits: Habit[]): St => ({ sessions: [], habits, log: {}, misc: {}, trash: [], notes: [], link: '' });

describe('adding a session afterwards', () => {
  it('counts toward the habit and the day, and ticks it like a timed one would', () => {
    const st = state([habit('piano', 40)]);
    const s = addSession(st, 'piano', at(18, 19), 30);
    expect(s.added).toBe(true);
    expect(st.habits[0].min[K(18)]).toBe(30);
    expect(st.habits[0].days[K(18)]).toBeUndefined();
    expect(st.log[K(18)]).toEqual({ min: 30, n: 1 });
    addSession(st, 'piano', at(18, 20), 15);
    expect(st.habits[0].min[K(18)]).toBe(45);
    expect(st.habits[0].days[K(18)]).toBe(1);
  });

  it('without a habit it lands in Misc', () => {
    const st = state([]);
    addSession(st, '', at(18, 9), 25);
    expect(st.misc[K(18)]).toBe(1);
    expect(st.sessions[0].h).toBe('');
  });
});

describe('editing and removing', () => {
  it('moving a session to another habit moves its minutes and ticks', () => {
    const st = state([habit('piano'), habit('japanese')]);
    const s = addSession(st, 'piano', at(18, 9), 25);
    editSession(st, s.id, { h: 'japanese' });
    expect(st.habits[0].min[K(18)]).toBeUndefined();
    expect(st.habits[0].days[K(18)]).toBeUndefined();
    expect(st.habits[1].min[K(18)]).toBe(25);
    expect(st.habits[1].days[K(18)]).toBe(1);
    expect(st.log[K(18)]).toEqual({ min: 25, n: 1 });
  });

  it('sorting a Misc session into a habit', () => {
    const st = state([habit('piano')]);
    const s = addSession(st, '', at(18, 9), 25);
    editSession(st, s.id, { h: 'piano' });
    expect(st.misc[K(18)]).toBeUndefined();
    expect(st.habits[0].days[K(18)]).toBe(1);
  });

  it('changing the length or the day keeps the time of day', () => {
    const st = state([habit('piano', 40)]);
    const s = addSession(st, 'piano', at(18, 19, 30), 40);
    expect(st.habits[0].days[K(18)]).toBe(1);
    const shorter = editSession(st, s.id, { m: 20 })!;
    expect(st.habits[0].days[K(18)]).toBeUndefined();
    expect(st.habits[0].min[K(18)]).toBe(20);
    const moved = editSession(st, shorter.id, { day: K(17) })!;
    expect(new Date(moved.at).getHours()).toBe(19);
    expect(new Date(moved.at).getMinutes()).toBe(30);
    expect(st.habits[0].min[K(18)]).toBeUndefined();
    expect(st.habits[0].min[K(17)]).toBe(20);
    expect(st.log[K(18)]).toBeUndefined();
    expect(st.log[K(17)]).toEqual({ min: 20, n: 1 });
  });

  it('keeps a tick made by hand, and minutes from before sessions were recorded', () => {
    const h = habit('piano', 40);
    h.min[K(18)] = 50; // 10 older minutes + the 40-minute session below
    h.days[K(18)] = 2; // 1 from the session + 1 by hand
    const st = state([h]);
    st.sessions.push({ id: 's1', h: 'piano', at: at(18, 19), m: 40, added: false });
    st.log[K(18)] = { min: 50, n: 1 };
    removeSession(st, 's1');
    expect(h.min[K(18)]).toBe(10);
    expect(h.days[K(18)]).toBe(1);
    expect(st.log[K(18)]).toEqual({ min: 10, n: 0 });
  });

  it('deleting goes to Recently deleted, and restoring puts everything back', () => {
    const st = state([habit('piano')]);
    const s = addSession(st, 'piano', at(18, 9), 25);
    const id = trashSession(st, s.id);
    expect(st.sessions).toHaveLength(0);
    expect(st.habits[0].days[K(18)]).toBeUndefined();
    expect(st.trash[0]).toMatchObject({ kind: 'session' });
    restore(st, id);
    expect(st.sessions).toHaveLength(1);
    expect(st.habits[0].days[K(18)]).toBe(1);
    expect(st.log[K(18)]).toEqual({ min: 25, n: 1 });
  });

  it('a restored session whose habit is gone comes back under Misc; putting back twice does nothing', () => {
    const st = state([habit('piano')]);
    const s = addSession(st, 'piano', at(18, 9), 25);
    const id = trashSession(st, s.id);
    st.habits = [];
    restore(st, id);
    expect(st.sessions[0].h).toBe('');
    expect(st.misc[K(18)]).toBe(1);
    putBack(st, st.sessions[0]);
    expect(st.sessions).toHaveLength(1);
    expect(editSession(st, 'nope', { m: 5 })).toBeNull();
    expect(removeSession(st, 'nope')).toBeNull();
  });
});
