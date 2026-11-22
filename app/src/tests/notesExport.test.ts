import { describe, expect, it } from 'vitest';
import { cardCount, exportName, exportNotes } from '$lib/notesExport';
import { newNote } from '$lib/notes';
import type { Note } from '$lib/types';

const at = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m).getTime();
const n = (d: number, h: number, text: string, extra: Partial<Note> = {}): Note => ({ ...newNote(text, { now: at(d, h) }), ...extra });
const today = new Date(2026, 10, 20, 9);
const piano = [
  n(19, 20, '?Why does my wrist hurt on octaves?\nAsk about posture.', { qa: { 'why does my wrist hurt on octaves': { a: 'Drop the wrist.\nLet the arm work.', ad: at(21, 10), snooze: '' } }, s: at(19, 20, 30), m: 25 }),
  n(17, 19, 'Left hand steady at 80 bpm.', { adds: [{ t: 'Try 90 next.', at: at(18, 9) }], media: [{ id: 'nte:abcdefabcdef', k: 'p', s: 0 }] }),
  n(3, 18, '* not a heading\n?Is pedal on the beat?')
];
const school = [n(16, 18, 'Servant and democratic leadership.')];

describe('exporting notes', () => {
  it('Markdown: oldest first, by month, answers right under their question', () => {
    const md = exportNotes('md', [{ name: 'Piano', notes: piano }], { all: false, today });
    expect(md.startsWith('# Piano · Fuwa Focus notebook\n\n_Exported Fri 20 Nov 2026 from Fuwa Focus · 3 notes_')).toBe(true);
    expect(md).toContain('## November 2026');
    expect(md.indexOf('Is pedal on the beat?')).toBeLessThan(md.indexOf('Left hand steady'));
    expect(md).toContain('### Thu 19 Nov 2026, 8:05 PM · 25 min session\n\n?Why does my wrist hurt on octaves?\nAsk about posture.\n\n> **Why does my wrist hurt on octaves?** Answered Sat 21 Nov 2026: Drop the wrist.\n> Let the arm work.');
    expect(md).toContain('> **Is pedal on the beat?** Still open.');
    expect(md).toContain('*A photo in the app*');
    expect(md).toContain('*Added Wed 18 Nov 2026:* Try 90 next.');
    expect(md).not.toMatch(/\n{3,}/);
  });

  it('Markdown with every notebook gets a section each, one level deeper', () => {
    const md = exportNotes('md', [{ name: 'Piano', notes: piano }, { name: 'School', notes: school }, { name: 'Empty', notes: [] }], { all: true, today });
    expect(md.startsWith('# Fuwa Focus notebook')).toBe(true);
    expect(md).toContain('## Piano\n\n### November 2026\n\n#### ');
    expect(md).toContain('## School');
    expect(md).not.toContain('Empty');
    expect(md).toContain('4 notes');
  });

  it('plain text has no markup and indents answers and additions', () => {
    const txt = exportNotes('txt', [{ name: 'Piano', notes: piano }], { all: false, today });
    expect(txt.startsWith('PIANO · FUWA FOCUS NOTEBOOK\nExported Fri 20 Nov 2026')).toBe(true);
    expect(txt).toContain('==== November 2026 ====');
    expect(txt).toContain('    Why does my wrist hurt on octaves? Answered Sat 21 Nov 2026: Drop the wrist.\n    Let the arm work.');
    expect(txt).toContain('    Added Wed 18 Nov 2026: Try 90 next.');
    expect(txt).toContain('    Is pedal on the beat? Still open.');
  });

  it('Org: questions are TODO / DONE with CLOSED, notes keep their words under the heading', () => {
    const o = exportNotes('org', [{ name: 'Piano', notes: piano }], { all: false, today });
    expect(o.startsWith('#+TITLE: Piano · Fuwa Focus notebook\n#+DATE: [2026-11-20 Fri]\n#+TODO: TODO | DONE')).toBe(true);
    expect(o).toContain('* November 2026');
    expect(o).toContain('** [2026-11-19 Thu 20:05] ?Why does my wrist hurt on octaves?\n   :PROPERTIES:\n   :CREATED: [2026-11-19 Thu 20:05]\n   :HABIT: Piano\n   :SESSION: 25 min\n   :END:');
    expect(o).toContain('*** DONE Why does my wrist hurt on octaves?  :question:\n    CLOSED: [2026-11-21 Sat 10:00]\n    Drop the wrist.');
    expect(o).toContain('** [2026-11-17 Tue 19:00] Left hand steady at 80 bpm.');
    expect(o).toContain('*** Added [2026-11-18 Wed]\n    Try 90 next.');
    expect(o).toContain('*** TODO Is pedal on the beat?  :question:');
    expect(o).toContain('** [2026-11-03 Tue 18:00] * not a heading');
    /* A line of the note that starts with "*" stays body text, not a heading. */
    expect(o.split('\n').filter((l) => /^\*+ /.test(l)).every((l) => !l.startsWith('* not'))).toBe(true);
    expect(o).toContain('   * not a heading');
  });

  it('Org with every notebook nests one level deeper', () => {
    const o = exportNotes('org', [{ name: 'Piano', notes: piano }, { name: 'School', notes: school }], { all: true, today });
    expect(o).toContain('* Piano\n** November 2026\n*** ');
    expect(o).toContain('* School');
    expect(o).toContain('**** DONE Why does my wrist');
  });

  it('names files plainly, so every device accepts them', () => {
    expect(exportName('Piano', 'md', today)).toBe('fuwa-notes-piano-2026-11-20.md');
    expect(exportName('日本語 Japanese!', 'org', today)).toBe('fuwa-notes-japanese-2026-11-20.org');
    expect(exportName('日本語', 'txt', today)).toBe('fuwa-notes-notebook-2026-11-20.txt');
    expect(exportName('all', 'txt', today)).toMatch(/^[a-z0-9-]+\.txt$/);
  });

  it('Anki: only answered questions, as tab-separated cards Anki can import', () => {
    const tricky = n(18, 9, '?What does <b> & "quote" do?', { qa: { 'what does <b> & "quote" do': { a: 'Tab\there.\nSecond line.', ad: at(18, 10), snooze: '' } } });
    const books = [{ name: 'HTB Academy', notes: [...piano, tricky] }, { name: 'Security+', notes: [n(16, 18, '?IDS vs IPS?', { qa: { 'ids vs ips': { a: 'IPS blocks.', ad: at(17, 9), snooze: '' } } })] }];
    expect(cardCount(books)).toBe(3);
    const txt = exportNotes('anki', books, { all: true, today });
    const lines = txt.trimEnd().split('\n');
    expect(lines.slice(0, 4)).toEqual(['#separator:tab', '#html:true', '#guid column:1', '#tags column:4']);
    /* Open questions and plain notes are left out; every row has four quoted fields. */
    expect(lines).toHaveLength(7);
    expect(txt).not.toContain('Left hand steady');
    expect(txt).not.toContain('pedal');
    for (const l of lines.slice(4)) expect(l.split('\t')).toHaveLength(4);
    expect(txt).toContain(`"fuwa-${books[0].notes[0].id}"\t"Why does my wrist hurt on octaves?"\t"Drop the wrist.<br>Let the arm work."\t"Fuwa_Focus HTB_Academy"`);
    expect(txt).toContain('"What does &lt;b&gt; &amp; ""quote"" do?"\t"Tab here.<br>Second line."');
    expect(txt).toContain('"Fuwa_Focus Security+"');
    expect(exportName('Security+', 'anki', today)).toBe('fuwa-anki-security-2026-11-20.txt');
  });

  it('Anki: what was added to a note goes on the back too', () => {
    const q = n(18, 9, '?Why?', { qa: { why: { a: 'Because.', ad: at(18, 10), snooze: '' } }, adds: [{ t: 'Also this.', at: at(19, 9) }] });
    expect(exportNotes('anki', [{ name: 'X', notes: [q] }], { all: false, today })).toContain('"Because.<br><br>Also this."');
    expect(cardCount([{ name: 'X', notes: [n(18, 9, '?Open?')] }])).toBe(0);
  });

  it('Anki: two questions in one note make two cards with their own ids', () => {
    const q = n(18, 9, '?One?\n?Two?', { qa: { one: { a: '1', ad: 5, snooze: '' }, two: { a: '2', ad: 6, snooze: '' } } });
    const lines = exportNotes('anki', [{ name: 'X', notes: [q] }], { all: false, today }).trimEnd().split('\n').slice(4);
    expect(lines).toHaveLength(2);
    expect(lines[0].startsWith(`"fuwa-${q.id}"\t"One?"`)).toBe(true);
    expect(lines[1]).toMatch(new RegExp(`^"fuwa-${q.id}-[a-z0-9]+"\\t"Two\\?"`));
  });
});
