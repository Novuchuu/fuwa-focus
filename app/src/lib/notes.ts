/*
 * The notebook: notes written in Markdown, with photos and videos. Any line that starts and ends with "?"
 * (or the full-width "？") is a question, so one note can hold several; each question stays open until it is
 * answered, and its answer is kept on the same note, so the two never come apart. Pure functions over the saved
 * notes, so they can be tested without a screen. Weeks run Sunday to Saturday, like the rest of the app.
 */
import { day } from './dates';
import { addDays, keyOf, sundayOf } from './together';
import type { Answer, Habit, Note } from './types';

/** At most this many notes are kept (oldest dropped first), and this long each. Generous on purpose. */
export const KEEP_NOTES = 2000;
export const NOTE_MAX = 10_000;
/** Photos and videos one note can hold. */
export const MEDIA_MAX = 12;
/** A question Hana asks about is left alone for this many days after "Not yet". */
export const SNOOZE_DAYS = 3;

let seq = 0;
/** A new note. `h` is the habit's id ('' for none), `hn` its name at the time, kept for if the habit is deleted later. */
export function newNote(text: string, opts: { h?: string; hn?: string; s?: number; m?: number; now?: number; media?: Note['media'] } = {}): Note {
  const now = opts.now ?? Date.now();
  return {
    id: 'n' + now.toString(36) + (seq++ % 1296).toString(36).padStart(2, '0'),
    at: now,
    d: day(new Date(now)),
    h: opts.h ?? '',
    hn: opts.hn ?? '',
    t: text.trim().slice(0, NOTE_MAX),
    qa: {},
    media: (opts.media ?? []).slice(0, MEDIA_MAX),
    s: opts.s ?? 0,
    m: opts.m ?? 0,
    adds: [],
    from: '',
    c: ''
  };
}

/** Which notebook a note belongs in: its habit when that habit still exists, otherwise the loose notes (''). */
export const bookOf = (n: Note, habits: Habit[]): string => (n.h && habits.some((h) => h.id === n.h) ? n.h : '');

/* ---------- questions ---------- */

/** A question line: starts and ends with "?" or "？", with words between. */
const Q_LINE = /^\s*[?？]\s*(\S(?:.*\S)?)\s*[?？]\s*$/;
/** The question's words from a line, or null when the line isn't a question. */
export function questionText(line: string): string | null {
  const m = Q_LINE.exec(line);
  return m ? m[1] : null;
}
/** How a question is matched to its answer: its words, ignoring case and spacing. */
export const qKey = (text: string): string => text.trim().replace(/\s+/g, ' ').toLowerCase().slice(0, 200);

/** One question in a note, with its answer when it has one. */
export interface Q {
  n: Note;
  k: string;
  text: string;
  ans: Answer | null;
}
export const isAnswered = (q: Q): boolean => !!q.ans && q.ans.ad > 0;

/** A note's questions, in order, each once. */
export function questionsOf(n: Note): Q[] {
  const out: Q[] = [];
  const seen = new Set<string>();
  for (const line of n.t.split('\n')) {
    const text = questionText(line);
    if (!text) continue;
    const k = qKey(text);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ n, k, text, ans: n.qa[k] ?? null });
  }
  return out;
}
const allQuestions = (notes: Note[]): Q[] => notes.flatMap(questionsOf);

/** Open questions, oldest first: the ones waiting longest come first. */
export const openQuestions = (notes: Note[]): Q[] => allQuestions(notes).filter((q) => !isAnswered(q)).sort((a, b) => a.n.at - b.n.at);
export const answered = (notes: Note[]): Q[] => allQuestions(notes).filter(isAnswered).sort((a, b) => (b.ans?.ad ?? 0) - (a.ans?.ad ?? 0) || b.n.at - a.n.at);
export const hasOpenQuestion = (n: Note): boolean => questionsOf(n).some((q) => !isAnswered(q));

/** Answer a question (an empty answer just marks it answered). Keeps the first answered time when the answer is edited. */
export function answer(n: Note, k: string, text: string, now = Date.now()): void {
  const old = n.qa[k];
  n.qa[k] = { a: text.trim().slice(0, NOTE_MAX), ad: old?.ad || now, snooze: '' };
}
/** "Not answered after all". */
export function reopen(n: Note, k: string): void {
  if (n.qa[k]) n.qa[k] = { ...n.qa[k], ad: 0 };
}
export function snooze(n: Note, k: string, until: string): void {
  n.qa[k] = { a: n.qa[k]?.a ?? '', ad: n.qa[k]?.ad ?? 0, snooze: until };
}

/**
 * Notes saved before questions were lines: a note ticked "This is a question" becomes one question line with its
 * answer kept. Returns the note's text and answers in the new form.
 */
export function fromOldQuestion(t: string, old: { q: boolean; done: boolean; a: string; ad: number; snooze: string; at: number }): { t: string; qa: Record<string, Answer> } {
  if (!old.q || !t.trim()) return { t, qa: {} };
  const words = t.replace(/\s+/g, ' ').trim().replace(/[?？]+$/, '').replace(/^[?？]+/, '').trim();
  if (!words) return { t, qa: {} };
  const k = qKey(words);
  const ans: Answer = { a: old.a, ad: old.done ? old.ad || old.at || 1 : 0, snooze: old.snooze };
  return { t: '?' + words + '?', qa: ans.a || ans.ad || ans.snooze ? { [k]: ans } : {} };
}

/** Notes written this week (Sunday to today), newest first. */
export function thisWeek(notes: Note[], today: string): Note[] {
  const sun = day(sundayOf(keyOf(today)));
  return notes.filter((n) => n.d >= sun && n.d <= today).sort((a, b) => b.at - a.at);
}

/** One notebook split the way it is shown: this week and last week in full, everything before as one timeline. */
export function bookParts(notes: Note[], today: string): { now: Note[]; last: Note[]; before: Note[] } {
  const sun = sundayOf(keyOf(today));
  const thisSun = day(sun);
  const lastSun = day(addDays(sun, -7));
  const sorted = notes.slice().sort((a, b) => b.at - a.at);
  return {
    now: sorted.filter((n) => n.d >= thisSun),
    last: sorted.filter((n) => n.d >= lastSun && n.d < thisSun),
    before: sorted.filter((n) => n.d < lastSun)
  };
}

/** Notes whose words, answers or additions contain every word of the search, any case. */
export function search(notes: Note[], query: string): Note[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return notes;
  return notes.filter((n) => {
    const all = [n.t, ...Object.values(n.qa).map((x) => x.a), ...n.adds.map((x) => x.t)].join(' ').toLowerCase();
    return words.every((w) => all.includes(w));
  });
}

const daysBetween = (a: string, b: string): number => Math.round((keyOf(b).getTime() - keyOf(a).getTime()) / 86_400_000);

/**
 * Hana's pick for a day: at most one note. First an open question asked at least two days ago (and not put off
 * with "Not yet"), the one waiting longest; otherwise a note written exactly a day, a week or a month ago, so
 * things come back at growing gaps. Otherwise nothing: no pick is better than a forced one. The same day always
 * gives the same pick.
 */
export function pickFor(notes: Note[], today: string): { note: Note; kind: 'question' | 'again'; ago: number; q?: Q } | null {
  const q = openQuestions(notes).find((x) => daysBetween(x.n.d, today) >= 2 && (!x.ans?.snooze || x.ans.snooze <= today));
  if (q) return { note: q.n, kind: 'question', ago: daysBetween(q.n.d, today), q };
  for (const ago of [30, 7, 1]) {
    const n = notes.filter((x) => daysBetween(x.d, today) === ago && !hasOpenQuestion(x)).sort((a, b) => a.at - b.at)[0];
    if (n) return { note: n, kind: 'again', ago };
  }
  return null;
}

/** "yesterday", "a week ago", "on Thursday", "3 weeks ago"... for Hana's pick. */
export function agoText(ago: number, d: string): string {
  if (ago === 1) return 'yesterday';
  if (ago < 7) return 'on ' + ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][keyOf(d).getDay()];
  if (ago === 7) return 'a week ago';
  if (ago < 28) return `${Math.round(ago / 7)} weeks ago`;
  if (ago <= 31) return 'a month ago';
  return `${Math.round(ago / 30)} months ago`;
}

/** Lines shown before Hana's resurfaced note can expand. */
export const PICK_CLAMP_LINES = 6;

/** Whether the pick card should offer expand/collapse (approximate; matches MdView line-clamp). */
export function pickNoteLong(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  if (t.split('\n').length > PICK_CLAMP_LINES) return true;
  return t.length > PICK_CLAMP_LINES * 48;
}

/** Header on Hana's daily pick card (reminder, not a prompt to re-confirm). */
export function pickReminderLine(kind: 'question' | 'again', ago: number, d: string): string {
  const when = agoText(ago, d);
  return kind === 'question' ? `You asked this ${when}.` : `You wrote this ${when} 🌸`;
}

/** Notes grouped by day, newest day first, keeping each day's order. */
export function byDay(notes: Note[]): { d: string; notes: Note[] }[] {
  const out: { d: string; notes: Note[] }[] = [];
  for (const n of notes) {
    const last = out[out.length - 1];
    if (last && last.d === n.d) last.notes.push(n);
    else out.push({ d: n.d, notes: [n] });
  }
  return out;
}
