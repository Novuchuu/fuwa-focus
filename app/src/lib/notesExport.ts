/*
 * Notes as a file to keep or open elsewhere: Markdown, plain text or Org mode. Oldest first, like a diary,
 * grouped by notebook (when exporting all of them) and by month. Notes are written in Markdown already, so
 * they go in as written; each question's answer follows the note. In Org, questions become TODO / DONE
 * headings, so Org users can see open questions in their agenda. Photos and videos stay in the app.
 * "Anki" is different: only answered questions, as flashcards to import into Anki.
 */
import { keyOf } from './together';
import { questionsOf, isAnswered, type Q } from './notes';
import type { Note } from './types';

export type ExportFormat = 'md' | 'txt' | 'org' | 'anki';
export const FORMATS: { id: ExportFormat; name: string }[] = [
  { id: 'md', name: 'Markdown' },
  { id: 'txt', name: 'Plain text' },
  { id: 'org', name: 'Org mode' },
  { id: 'anki', name: 'Anki' }
];

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = (n: number) => String(n).padStart(2, '0');
const dateWords = (d: Date) => `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`;
const clock = (d: Date) => {
  const h = d.getHours();
  return `${h % 12 || 12}:${pad(d.getMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
};
/** Org's inactive timestamp: [2026-11-19 Thu 20:05], or without the time. */
const orgStamp = (d: Date, time = true) => `[${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${DAYS[d.getDay()]}${time ? ` ${pad(d.getHours())}:${pad(d.getMinutes())}` : ''}]`;
/** When the note was written: the session's start for a note written after one, otherwise when it was saved. */
const whenOf = (n: Note) => new Date(n.s ? n.s - n.m * 60_000 : n.at);
const monthOf = (n: Note) => {
  const d = keyOf(n.d);
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

export interface ExportBook {
  name: string;
  notes: Note[];
}

/** Group into months, oldest first. */
function months(notes: Note[]): { month: string; notes: Note[] }[] {
  const out: { month: string; notes: Note[] }[] = [];
  for (const n of notes.slice().sort((a, b) => a.at - b.at)) {
    const m = monthOf(n);
    const last = out[out.length - 1];
    if (last && last.month === m) last.notes.push(n);
    else out.push({ month: m, notes: [n] });
  }
  return out;
}

const count = (n: number) => (n === 1 ? '1 note' : n + ' notes');
const meta = (n: Note) => {
  const w = whenOf(n);
  return [dateWords(w) + ', ' + clock(w), n.m ? n.m + ' min session' : ''].filter(Boolean).join(' · ');
};
const indent = (text: string, by: string) =>
  text
    .split('\n')
    .map((l) => (l.trim() ? by + l : ''))
    .join('\n');

function markdown(books: ExportBook[], title: string, today: Date, all: boolean): string {
  const total = books.reduce((a, b) => a + b.notes.length, 0);
  const out = [`# ${title}`, '', `_Exported ${dateWords(today)} from Fuwa Focus · ${count(total)}_`, ''];
  const mh = all ? '###' : '##';
  const nh = all ? '####' : '###';
  for (const b of books) {
    if (all) out.push(`## ${b.name}`, '');
    for (const m of months(b.notes)) {
      out.push(`${mh} ${m.month}`, '');
      for (const n of m.notes) {
        out.push(`${nh} ${meta(n)}`, '');
        out.push(n.t, '');
        for (const q of questionsOf(n))
          out.push(isAnswered(q) ? indent(`**${q.text}?** Answered ${dateWords(new Date(q.ans?.ad ?? 0))}${q.ans?.a ? ': ' + q.ans.a : '.'}`, '> ').replace(/^$/gm, '>') : `> **${q.text}?** Still open.`, '');
        if (n.media.length) out.push(`*${mediaWords(n)} in the app*`, '');
        for (const x of n.adds) out.push(`*Added ${dateWords(new Date(x.at))}:* ${x.t}`, '');
      }
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

function plain(books: ExportBook[], title: string, today: Date, all: boolean): string {
  const total = books.reduce((a, b) => a + b.notes.length, 0);
  const out = [title.toUpperCase(), `Exported ${dateWords(today)} from Fuwa Focus · ${count(total)}`, ''];
  for (const b of books) {
    if (all) out.push('', '#'.repeat(b.name.length + 8), `### ${b.name} ###`, '#'.repeat(b.name.length + 8), '');
    for (const m of months(b.notes)) {
      out.push(`==== ${m.month} ====`, '');
      for (const n of m.notes) {
        out.push(meta(n));
        out.push(n.t);
        for (const q of questionsOf(n)) out.push(indent(isAnswered(q) ? `${q.text}? Answered ${dateWords(new Date(q.ans?.ad ?? 0))}${q.ans?.a ? ': ' + q.ans.a : '.'}` : `${q.text}? Still open.`, '    '));
        if (n.media.length) out.push(`[${mediaWords(n)} in the app]`);
        for (const x of n.adds) out.push(indent(`Added ${dateWords(new Date(x.at))}: ${x.t}`, '    '));
        out.push('', '----', '');
      }
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

/** An Org headline's title: the note's first line, short, on one line. */
const headline = (t: string) => {
  const first = t.split('\n')[0].replace(/\s+/g, ' ').trim();
  return first.length > 70 ? first.slice(0, 67).trimEnd() + '…' : first;
};

function org(books: ExportBook[], title: string, today: Date, all: boolean): string {
  const out = [`#+TITLE: ${title}`, `#+DATE: ${orgStamp(today, false)}`, '#+TODO: TODO | DONE', ''];
  const star = all ? '*' : '';
  const body = (s: string, level: number) => indent(s, ' '.repeat(level + 1));
  for (const b of books) {
    if (all) out.push(`* ${b.name}`);
    for (const m of months(b.notes)) {
      out.push(`${star}* ${m.month}`);
      const level = all ? 3 : 2;
      const stars = '*'.repeat(level);
      for (const n of m.notes) {
        const w = whenOf(n);
        out.push(`${stars} ${orgStamp(w)} ${headline(n.t)}`);
        const props = [`:CREATED: ${orgStamp(w)}`, `:HABIT: ${b.name}`, n.m ? `:SESSION: ${n.m} min` : '', n.media.length ? `:MEDIA: ${mediaWords(n)} in the app` : ''].filter(Boolean);
        out.push(body([':PROPERTIES:', ...props, ':END:'].join('\n'), level));
        /* A short one-line note is already whole in its heading. */
        if (headline(n.t) !== n.t.trim()) out.push(body(n.t, level));
        for (const q of questionsOf(n)) {
          out.push(`${stars}* ${isAnswered(q) ? 'DONE' : 'TODO'} ${headline(q.text)}?  :question:`);
          if (isAnswered(q)) {
            out.push(' '.repeat(level + 2) + 'CLOSED: ' + orgStamp(new Date(q.ans?.ad ?? 0)));
            if (q.ans?.a) out.push(body(q.ans.a, level + 1));
          }
        }
        for (const x of n.adds) out.push(`${stars}* Added ${orgStamp(new Date(x.at), false)}`, body(x.t, level + 1));
      }
    }
  }
  return out.join('\n').trimEnd() + '\n';
}

/* ---------- Anki ---------- */

/** A question that can become a flashcard: answered, with an answer written down. */
export const isCard = (q: Q): boolean => isAnswered(q) && !!q.ans?.a.trim();
const cardsOf = (n: Note): Q[] => questionsOf(n).filter(isCard);
export const cardCount = (books: ExportBook[]): number => books.reduce((a, b) => a + b.notes.reduce((x, n) => x + cardsOf(n).length, 0), 0);

/** "2 photos and a video" for a note's media. */
function mediaWords(n: Note): string {
  const p = n.media.filter((m) => m.k === 'p').length;
  const v = n.media.length - p;
  const say = (k: number, one: string, many: string) => (k === 1 ? 'a ' + one : k + ' ' + many);
  return [p ? say(p, 'photo', 'photos') : '', v ? say(v, 'video', 'videos') : ''].filter(Boolean).join(' and ').replace(/^a /, 'A ').replace(/^(\d)/, '$1');
}

/** Anki reads the fields as HTML, so the person's words are escaped, and line breaks become <br>. */
const html = (t: string) =>
  t
    .trim()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r?\n/g, '<br>');
/** One field, quoted the CSV way (inner quotes doubled), so tabs, quotes and line breaks inside can't break the row. */
const field = (t: string) => '"' + t.replace(/\t/g, ' ').replace(/"/g, '""') + '"';
/** A tag for the notebook: Anki tags can't hold spaces. "Security+" → "Security+", "HTB Academy" → "HTB_Academy". */
const tagOf = (name: string) => name.trim().replace(/\s+/g, '_').replace(/["]/g, '') || 'Loose_notes';

/** The back of the card: the answer, then anything added to the note later. */
export const backOf = (q: Q): string => [q.ans?.a ?? '', ...q.n.adds.map((x) => x.t)].map(html).filter(Boolean).join('<br><br>');
/** A card's fixed id: the note's id for its first question (as before questions were lines), then one per question. */
export function cardId(q: Q): string {
  const i = questionsOf(q.n).findIndex((x) => x.k === q.k);
  if (i <= 0) return 'fuwa-' + q.n.id;
  let h = 0;
  for (const c of q.k) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
  return 'fuwa-' + q.n.id + '-' + (h >>> 0).toString(36);
}

/**
 * A text file Anki imports as Basic cards (File → Import): question on the front, answer on the back, tagged
 * with the notebook. The headers at the top (Anki 2.1.54 and newer) tell Anki how to read it. Each card has a
 * fixed id taken from the note, so importing a newer export updates the cards instead of adding them twice.
 */
function anki(books: ExportBook[]): string {
  const out = ['#separator:tab', '#html:true', '#guid column:1', '#tags column:4'];
  for (const b of books)
    for (const n of b.notes.slice().sort((x, y) => x.at - y.at))
      for (const q of cardsOf(n)) out.push([field(cardId(q)), field(html(q.text + '?')), field(backOf(q)), field('Fuwa_Focus ' + tagOf(b.name))].join('\t'));
  return out.join('\n') + '\n';
}

/**
 * The file's text. `books` holds one notebook, or every notebook for "all"; empty notebooks are left out.
 * Notes are the person's own words and are written as they are; only Org's structure is protected, by
 * indenting the words under their heading so a line starting with "*" can't become a heading of its own.
 */
export function exportNotes(format: ExportFormat, books: ExportBook[], opts: { all: boolean; today?: Date }): string {
  const today = opts.today ?? new Date();
  const kept = books.filter((b) => b.notes.length);
  const title = opts.all ? 'Fuwa Focus notebook' : `${kept[0]?.name ?? 'Notebook'} · Fuwa Focus notebook`;
  if (format === 'md') return markdown(kept, title, today, opts.all);
  if (format === 'txt') return plain(kept, title, today, opts.all);
  if (format === 'anki') return anki(kept);
  return org(kept, title, today, opts.all);
}

/** fuwa-notes-piano-2026-11-20.org: only letters, digits and dashes, so every device accepts it. */
export function exportName(book: string, format: ExportFormat, today = new Date()): string {
  const slug =
    book
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 30) || 'notebook';
  const date = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  /* Anki imports plain .txt files. */
  return format === 'anki' ? `fuwa-anki-${slug}-${date}.txt` : `fuwa-notes-${slug}-${date}.${format}`;
}
