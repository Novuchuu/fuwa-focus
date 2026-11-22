import { describe, expect, it } from 'vitest';
import { trashNote, trashHabit, restore, forget, emptyTrash, daysLeft, stillKept, TRASH_DAYS, KEEP_TRASH } from '$lib/trash';
import { sanitize, widgetSummary, S } from '$lib/store.svelte';
import { newHabit, activeHabits, archiveHabit, unarchiveHabit } from '$lib/habits';
import { newNote } from '$lib/notes';
import type { AppState, Habit, Note } from '$lib/types';

const DAY = 86_400_000;
const NOW = new Date(2026, 10, 20, 9).getTime();
const habit = (id: string, name: string): Habit => ({ ...newHabit(name, 3, 0), id });
const note = (id: string, at: number, h = ''): Note => ({ ...newNote('note ' + id, { now: at }), id, h, hn: h ? 'Piano' : '' });
const state = () => {
  const st: Pick<AppState, 'trash' | 'notes' | 'habits' | 'link' | 'sessions' | 'log' | 'misc'> = {
    trash: [],
    sessions: [],
    log: {},
    misc: {},
    habits: [habit('h1', 'Piano'), habit('h2', 'Japanese'), habit('h3', 'Reading')],
    notes: [note('a', NOW - 3 * DAY, 'h1'), note('b', NOW - 2 * DAY), note('c', NOW - DAY)],
    link: 'h2'
  };
  return st;
};

describe('recently deleted', () => {
  it('a deleted note waits in the trash and comes back in date order', () => {
    const st = state();
    const id = trashNote(st, 'b', NOW);
    expect(st.notes.map((n) => n.id)).toEqual(['a', 'c']);
    expect(st.trash).toHaveLength(1);
    expect(st.trash[0]).toMatchObject({ kind: 'note', at: NOW });
    expect(restore(st, id)).toBe(true);
    expect(st.notes.map((n) => n.id)).toEqual(['a', 'b', 'c']);
    expect(st.trash).toHaveLength(0);
    expect(restore(st, id)).toBe(false);
    expect(trashNote(st, 'nope', NOW)).toBe('');
  });

  it('a deleted habit leaves its notes alone and returns to its place, linked again', () => {
    const st = state();
    const id = trashHabit(st, 'h2', NOW);
    expect(st.habits.map((h) => h.id)).toEqual(['h1', 'h3']);
    expect(st.link).toBe('');
    expect(st.notes).toHaveLength(3);
    restore(st, id);
    expect(st.habits.map((h) => h.id)).toEqual(['h1', 'h2', 'h3']);
    expect(st.link).toBe('h2');
  });

  it('restoring never duplicates, and the list is capped', () => {
    const st = state();
    const id = trashNote(st, 'a', NOW);
    st.notes.push(note('a', NOW - 3 * DAY, 'h1'));
    restore(st, id);
    expect(st.notes.filter((n) => n.id === 'a')).toHaveLength(1);
    for (let i = 0; i < KEEP_TRASH + 5; i++) {
      st.notes.push(note('x' + i, NOW));
      trashNote(st, 'x' + i, NOW + i);
    }
    expect(st.trash).toHaveLength(KEEP_TRASH);
    expect(st.trash[0].at).toBe(NOW + 5);
  });

  it('forget, empty, and days left', () => {
    const st = state();
    const a = trashNote(st, 'a', NOW);
    trashNote(st, 'b', NOW);
    forget(st, a);
    expect(st.trash).toHaveLength(1);
    emptyTrash(st);
    expect(st.trash).toHaveLength(0);
    expect(daysLeft({ at: NOW }, NOW)).toBe(TRASH_DAYS);
    expect(daysLeft({ at: NOW }, NOW + (TRASH_DAYS - 0.5) * DAY)).toBe(1);
    expect(stillKept({ at: NOW }, NOW + TRASH_DAYS * DAY)).toBe(false);
  });

  it('saved trash is checked: old things clear, bad entries go, a deleted habit keeps its sessions', () => {
    const now = Date.now();
    const s = sanitize({
      habits: [{ id: 'h1', name: 'Piano', goal: 3, days: {}, min: {} }],
      sessions: [
        { id: 's1', h: 'h1', at: now - DAY, m: 20 },
        { id: 's2', h: 'h9', at: now - DAY, m: 30 },
        { id: 's3', h: 'gone', at: now - DAY, m: 40 }
      ],
      trash: [
        { id: 'd1', at: now - 2 * DAY, kind: 'habit', habit: { id: 'h9', name: 'Stretch', goal: 5, days: {}, min: {} }, i: 1, link: true },
        { id: 'd2', at: now - (TRASH_DAYS + 1) * DAY, kind: 'note', note: { id: 'n1', at: now - 40 * DAY, d: '2026-10-10', t: 'old', h: '', hn: '' } },
        { id: 'd3', at: now - DAY, kind: 'note', note: { id: 'n2', at: now - 3 * DAY, d: '2026-11-17', t: 'keep me <b>', h: 'h1', hn: 'Piano' } },
        { id: 'd4', at: now - DAY, kind: 'mystery' },
        { id: 'd5', at: now - DAY, kind: 'habit', habit: { id: 'h1', name: 'Dupe' } },
        'junk'
      ]
    });
    expect(s.trash.map((t) => t.id)).toEqual(['d1', 'd3']);
    expect(s.sessions.map((x) => x.id)).toEqual(['s1', 's2']);
    const t = s.trash.find((x) => x.kind === 'note');
    expect(t?.kind === 'note' && t.note.t).toBe('keep me <b>');
  });
});

describe('archive', () => {
  it('archived habits keep everything but leave the widgets', () => {
    const a = habit('h1', 'Piano');
    const b = habit('h2', 'Security+');
    archiveHabit(b, NOW);
    expect(b.arch).toBe(NOW);
    expect(activeHabits([a, b]).map((h) => h.id)).toEqual(['h1']);
    S.habits = [a, b];
    const w = widgetSummary() as { habits: { name: string }[] };
    expect(w.habits.map((h) => h.name)).toEqual(['Piano']);
    unarchiveHabit(b);
    expect(activeHabits([a, b])).toHaveLength(2);
    expect(sanitize({ habits: [{ id: 'x', name: 'X', arch: 'yes' }] }).habits[0].arch).toBe(0);
    expect(sanitize({ habits: [{ id: 'x', name: 'X', arch: NOW }] }).habits[0].arch).toBe(NOW);
  });
});
