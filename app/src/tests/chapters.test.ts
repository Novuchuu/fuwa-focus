import { describe, expect, it } from 'vitest';
import { startChapter, chapterOfNote, spans, removeChapter, mergeNotebook, undoMerge, moveNote, dated } from '$lib/chapters';
import { newHabit } from '$lib/habits';
import { newNote } from '$lib/notes';
import type { Habit, Note } from '$lib/types';

const habit = (id: string, name: string): Habit => ({ ...newHabit(name, 3, 0), id });
const note = (id: string, d: string, h = ''): Note => ({ ...newNote('note ' + id, { now: new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), 12).getTime() }), id, h, hn: h });

describe('chapters', () => {
  it('the first new chapter also names the time before it, so every day has a chapter', () => {
    const h = habit('p', 'Piano');
    h.days['2026-06-14'] = 1;
    h.min['2026-06-14'] = 30;
    h.days['2026-11-03'] = 1;
    h.min['2026-11-03'] = 40;
    const c = startChapter(h, 'Book 2', '2026-11-02', 'Learning to read notes');
    expect(dated(h).map((x) => x.name)).toEqual(['Learning to read notes', 'Book 2']);
    expect(chapterOfNote(h, note('a', '2026-07-01', 'p'))?.name).toBe('Learning to read notes');
    expect(chapterOfNote(h, note('b', '2026-11-05', 'p'))?.id).toBe(c.id);
    const sp = spans(h, [note('a', '2026-07-01', 'p'), note('b', '2026-11-05', 'p')], '2026-11-20');
    expect(sp.map((s) => [s.c.name, s.from, s.to, s.min, s.days, s.notes])).toEqual([
      ['Book 2', '2026-11-02', '', 40, 1, 1],
      ['Learning to read notes', '2026-06-14', '2026-11-01', 30, 1, 1]
    ]);
    removeChapter({ notes: [] }, h, c.id);
    expect(h.ch).toEqual([]);
  });
});

describe('merging notebooks', () => {
  it('as its own chapter, with archive, and undo puts everything back', () => {
    const sec = habit('sec', 'Security+');
    const cs = habit('cs', 'CS');
    const st = { habits: [sec, cs], notes: [note('1', '2026-11-10', 'sec'), note('2', '2026-11-11', 'sec'), note('3', '2026-11-12', 'cs')], link: 'sec' };
    const u = mergeNotebook(st, 'sec', 'cs', { asChapter: true, archive: true, today: '2026-11-20', fromName: 'Security+' })!;
    expect(st.notes.filter((n) => n.h === 'cs')).toHaveLength(3);
    expect(st.notes[0]).toMatchObject({ h: 'cs', hn: 'CS', from: 'Security+' });
    expect(cs.ch).toHaveLength(1);
    expect(cs.ch[0]).toMatchObject({ name: 'Security+', merged: true });
    expect(chapterOfNote(cs, st.notes[0])?.name).toBe('Security+');
    expect(chapterOfNote(cs, st.notes[2])).toBeNull();
    expect(sec.arch).toBeGreaterThan(0);
    expect(st.link).toBe('');
    undoMerge(st, u);
    expect(st.notes.map((n) => n.h)).toEqual(['sec', 'sec', 'cs']);
    expect(st.notes[0].from).toBe('');
    expect(cs.ch).toHaveLength(0);
    expect(sec.arch).toBe(0);
  });

  it('mixed in by date, from Loose notes, and moving one note', () => {
    const cs = habit('cs', 'CS');
    const st = { habits: [cs], notes: [note('1', '2026-11-10'), note('2', '2026-11-11', 'cs')], link: '' };
    mergeNotebook(st, '', 'cs', { asChapter: false, archive: false, today: '2026-11-20', fromName: 'Loose notes' });
    expect(st.notes[0]).toMatchObject({ h: 'cs', c: '', from: 'Loose notes' });
    expect(cs.ch).toHaveLength(0);
    expect(mergeNotebook(st, 'cs', 'cs', { asChapter: false, archive: false, today: '', fromName: '' })).toBeNull();
    moveNote(st, st.notes[1], '');
    expect(st.notes[1]).toMatchObject({ h: '', hn: '', from: 'CS' });
  });
});
