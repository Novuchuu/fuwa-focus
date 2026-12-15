import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { agoText, answered, answer, bookOf, bookParts, byDay, newNote, openQuestions, pickFor, pickNoteLong, pickReminderLine, questionsOf, reopen, search, snooze, thisWeek, KEEP_NOTES, NOTE_MAX } from '$lib/notes';
import { compact } from '$lib/fmt';
import { sanitize } from '$lib/store.svelte';
import { newHabit } from '$lib/habits';
import type { Note } from '$lib/types';

/* Thursday 19 Nov 2026; the week began Sunday 15 Nov. */
const TODAY = '2026-11-19';
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 10, 19, 15, 0, 0));
});
afterEach(() => vi.useRealTimers());

const on = (d: string, text: string, extra: Partial<Note> = {}): Note => ({ ...newNote(text, { now: new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), 12).getTime() }), ...extra });

describe('a note', () => {
  it('is trimmed, capped and remembers its habit and session', () => {
    const n = newNote('  Left hand steady at 80 bpm  ', { h: 'hp', hn: 'Piano', s: 123, m: 40 });
    expect(n).toMatchObject({ t: 'Left hand steady at 80 bpm', h: 'hp', hn: 'Piano', s: 123, m: 40, qa: {}, media: [], d: TODAY });
    expect(newNote('x'.repeat(NOTE_MAX + 50)).t.length).toBe(NOTE_MAX);
    expect(newNote('a').id).not.toBe(newNote('b').id);
  });

  it('belongs to its habit while the habit exists, then to the loose notes', () => {
    const h = newHabit('Piano', 3, 0);
    const n = newNote('hi', { h: h.id, hn: 'Piano' });
    expect(bookOf(n, [h])).toBe(h.id);
    expect(bookOf(n, [])).toBe('');
  });
});

describe('the notebook', () => {
  const notes = [
    on('2026-11-19', '?Why does my wrist hurt on octaves?'),
    on('2026-11-17', 'Left hand steady at 80 bpm.'),
    on('2026-11-12', 'Pedal: lift on the beat.'),
    on('2026-10-03', 'First real piece.\n?Which one?', { qa: { 'which one': { a: 'Minuet in G', ad: 5, snooze: '' } } })
  ];
  it('splits into this week, last week and everything before', () => {
    const p = bookParts(notes, TODAY);
    expect(p.now.map((n) => n.t)).toEqual(['?Why does my wrist hurt on octaves?', 'Left hand steady at 80 bpm.']);
    expect(p.last.map((n) => n.t)).toEqual(['Pedal: lift on the beat.']);
    expect(p.before.map((n) => n.t)).toEqual(['First real piece.\n?Which one?']);
    expect(thisWeek(notes, TODAY).length).toBe(2);
    expect(byDay(thisWeek(notes, TODAY)).map((g) => g.d)).toEqual(['2026-11-19', '2026-11-17']);
  });

  it('keeps questions open until answered, with the answer on the same note', () => {
    expect(openQuestions(notes).map((q) => q.text)).toEqual(['Why does my wrist hurt on octaves']);
    expect(answered(notes).map((q) => q.ans?.a)).toEqual(['Minuet in G']);
  });

  it('finds every ?question? line in a note, each answered on its own', () => {
    const n = on(TODAY, '## Octaves\n?Why does my wrist hurt?\nRelax.\n？Should the elbow move too？\nIs this one? No, not a question line.\n?why does my  WRIST hurt?');
    expect(questionsOf(n).map((q) => q.text)).toEqual(['Why does my wrist hurt', 'Should the elbow move too']);
    answer(n, questionsOf(n)[1].k, 'A little', 1000);
    expect(openQuestions([n]).map((q) => q.text)).toEqual(['Why does my wrist hurt']);
    expect(answered([n])[0]).toMatchObject({ text: 'Should the elbow move too', ans: { a: 'A little', ad: 1000 } });
    /* Editing the answer keeps when it was first answered; reopening keeps the words. */
    answer(n, questionsOf(n)[1].k, 'Yes, a little', 2000);
    expect(n.qa['should the elbow move too']).toMatchObject({ a: 'Yes, a little', ad: 1000 });
    reopen(n, questionsOf(n)[1].k);
    expect(openQuestions([n]).length).toBe(2);
    /* The answer follows the question's words, so moving the line around keeps it. */
    answer(n, 'why does my wrist hurt', 'Tension', 3000);
    n.t = '?Why does my wrist hurt?\n## Octaves';
    expect(questionsOf(n)[0].ans?.a).toBe('Tension');
  });

  it('searches the words, the answer and what was added, ignoring case', () => {
    const n = on('2026-11-01', 'Hanon #1', { adds: [{ t: 'Ten minutes MAX', at: 1 }] });
    expect(search([...notes, n], 'minuet').map((x) => x.t)).toEqual(['First real piece.\n?Which one?']);
    expect(search([...notes, n], 'ten max').map((x) => x.t)).toEqual(['Hanon #1']);
    expect(search(notes, '  ').length).toBe(notes.length);
  });
});

describe("Hana's pick", () => {
  it('asks about an open question at least two days old, unless it was put off', () => {
    const q = on('2026-11-16', '?Is ください always polite?');
    expect(pickFor([q], TODAY)).toMatchObject({ kind: 'question', ago: 3, q: { text: 'Is ください always polite' } });
    snooze(q, questionsOf(q)[0].k, '2026-11-21');
    expect(pickFor([q], TODAY)).toBeNull();
    expect(pickFor([on('2026-11-18', '?too new?')], TODAY)).toBeNull();
  });

  it('otherwise brings back a note from a day, a week or a month ago, and nothing else', () => {
    expect(pickFor([on('2026-11-12', 'week')], TODAY)).toMatchObject({ kind: 'again', ago: 7 });
    expect(pickFor([on('2026-11-18', 'day'), on('2026-10-20', 'month')], TODAY)?.note.t).toBe('month');
    expect(pickFor([on('2026-11-10', 'nine days')], TODAY)).toBeNull();
  });

  it('says when, in words', () => {
    expect(agoText(1, '2026-11-18')).toBe('yesterday');
    expect(agoText(3, '2026-11-16')).toBe('on Monday');
    expect(agoText(7, '2026-11-12')).toBe('a week ago');
    expect(agoText(30, '2026-10-20')).toBe('a month ago');
  });

  it('reminds without asking to re-confirm old notes', () => {
    expect(pickReminderLine('again', 7, '2026-11-12')).toBe('You wrote this a week ago 🌸');
    expect(pickReminderLine('question', 3, '2026-11-16')).toBe('You asked this on Monday.');
  });

  it('knows when a resurfaced note is longer than the pick card preview', () => {
    expect(pickNoteLong('short')).toBe(false);
    expect(pickNoteLong('x'.repeat(400))).toBe(true);
    expect(pickNoteLong(Array.from({ length: 8 }, () => 'line').join('\n'))).toBe(true);
  });
});

describe('saved notes', () => {
  it('turn old one-line notes into notebook notes, matched to their habit by name', () => {
    const s = sanitize({
      habits: [{ id: 'hs', name: 'School', goal: 3, days: {}, min: {} }],
      notes: [
        { d: '2026-11-16', t: 'Servant and democratic leadership.', h: 'School' },
        { d: '2026-11-16', t: 'Misc thought', h: 'Misc' },
        { d: '2026-11-15', t: 'Old habit', h: 'Guitar' },
        { d: 'nope', t: 'bad date', h: 'School' },
        { d: '2026-11-15', t: '   ', h: 'School' },
        'nonsense'
      ]
    });
    expect(s.notes.map((n) => [n.t, n.h, n.hn])).toEqual([
      ['Old habit', '', 'Guitar'],
      ['Servant and democratic leadership.', 'hs', 'School'],
      ['Misc thought', '', '']
    ]);
    expect(new Set(s.notes.map((n) => n.id)).size).toBe(3);
  });

  it('are checked field by field, and no longer cut down to 30', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ ...newNote('note ' + i, { now: 1_700_000_000_000 + i }) }));
    expect(sanitize({ notes: many }).notes.length).toBe(40);
    const s = sanitize({
      notes: [
        {
          ...newNote('?q?'),
          qa: { q: { a: 42, ad: -5, snooze: '<script>' }, 'Not A Key': { a: 'x', ad: 1, snooze: '' }, x: 'bad' },
          media: [{ id: 'nte:abcdef123456', k: 'v', s: 12 }, { id: '../../etc', k: 'p' }, { id: 'nte:abcdef123456', k: 'p' }, 'x'],
          m: 99999,
          adds: [{ t: 'ok', at: 5 }, { t: '', at: 6 }, 'x']
        }
      ]
    });
    expect(s.notes[0]).toMatchObject({ qa: { q: { a: '', ad: 0, snooze: '' } }, media: [{ id: 'nte:abcdef123456', k: 'v', s: 12 }], m: 1440, adds: [{ t: 'ok', at: 5 }] });
    expect(KEEP_NOTES).toBeGreaterThan(1000);
  });

  it('that were questions before questions were lines keep their answer', () => {
    const s = sanitize({
      notes: [
        { ...newNote('x'), t: 'Why does my wrist hurt on octaves? Ask next lesson.', q: true, done: true, a: 'Tension', ad: 7 },
        { ...newNote('x'), t: 'Is ください polite?', q: true, done: false, snooze: '2026-11-25' },
        { ...newNote('x'), t: 'Just a note', q: false }
      ]
    });
    expect(s.notes.map((n) => n.t)).toEqual(['?Why does my wrist hurt on octaves? Ask next lesson.?', '?Is ください polite?', 'Just a note']);
    expect(questionsOf(s.notes[0])[0].ans).toEqual({ a: 'Tension', ad: 7, snooze: '' });
    expect(questionsOf(s.notes[1])[0].ans).toEqual({ a: '', ad: 0, snooze: '2026-11-25' });
    expect(s.notes[2].qa).toEqual({});
  });
});

describe('petal counts', () => {
  it('shorten from a thousand, always rounding down', () => {
    expect([0, 128, 999, 1000, 1450, 1999, 9999, 12_300, 999_999, 1_250_000].map(compact)).toEqual(['0', '128', '999', '1k', '1.4k', '1.9k', '9.9k', '12k', '999k', '1.2M']);
  });
});
