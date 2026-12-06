/*
 * Chapters (experimental) and merging notebooks (experimental).
 *
 * A habit's dated chapters cover its whole life once it has any: the first one starts at the very beginning,
 * and each runs until the next starts. A note belongs to the chapter its day falls in, unless it was moved in
 * by a merge "as its own chapter" (note.c), which keeps those notes together in a chapter of their own.
 *
 * Merging moves every note of one notebook into another: they keep their dates, answers and additions, and get
 * a small "from <notebook>" tag. Sessions and minutes stay with the habit they belong to. All of it can be
 * undone right after.
 */
import { alive } from '@fuwa/core/merge';
import { bookOf } from './notes';
import { archiveHabit, unarchiveHabit, minutesOn } from './habits';
import type { AppState, Chapter, Habit, Note } from './types';

const START = '2000-01-01';
const newId = () => 'c' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);

export const dated = (h: Habit): Chapter[] => alive(h.ch).filter((c) => !c.merged);

/** The chapter a day falls in, or null when the habit has no dated chapters. */
export function chapterOn(h: Habit, k: string): Chapter | null {
  let found: Chapter | null = null;
  for (const c of dated(h)) if (c.from <= k) found = c;
  return found ?? dated(h)[0] ?? null;
}

export function chapterOfNote(h: Habit, n: Note): Chapter | null {
  if (n.c) {
    const c = h.ch.find((x) => x.id === n.c);
    if (c) return c;
  }
  return chapterOn(h, n.d);
}

/**
 * Start a new chapter from day `from`. The first time, the time before it becomes a chapter too, named
 * `before` (default "Chapter 1"), so every day belongs somewhere. Returns the new chapter.
 */
export function startChapter(h: Habit, name: string, from: string, before = ''): Chapter {
  if (!dated(h).length) h.ch.push({ id: newId() + 'a', name: before.trim().slice(0, 40) || 'Chapter 1', from: START, merged: false });
  const c: Chapter = { id: newId(), name: name.trim().slice(0, 40) || `Chapter ${dated(h).length + 1}`, from, merged: false };
  h.ch.push(c);
  h.ch.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  return c;
}

export function renameChapter(h: Habit, id: string, name: string): void {
  const c = h.ch.find((x) => x.id === id);
  if (c && name.trim()) c.name = name.trim().slice(0, 40);
}

/** Remove a chapter: its days join the chapter before; notes moved into a merged chapter go back to going by date. */
export function removeChapter(st: Pick<AppState, 'notes'>, h: Habit, id: string): void {
  h.ch = h.ch.filter((c) => c.id !== id);
  for (const n of st.notes) if (n.c === id) n.c = '';
  /* A single dated chapter left over covers everything, which is the same as having none. */
  if (dated(h).length === 1 && !h.ch.some((c) => c.merged)) h.ch = [];
}

export interface Span {
  c: Chapter;
  /** Day keys, inclusive; `to` is '' for the current chapter. */
  from: string;
  to: string;
  min: number;
  days: number;
  notes: number;
}

/** Each chapter with its dates, minutes, days done and notes, newest first. */
export function spans(h: Habit, notes: Note[], today: string): Span[] {
  const list = dated(h);
  const first = Object.keys(h.days).concat(Object.keys(h.min)).sort()[0] ?? today;
  const out: Span[] = list.map((c, i) => {
    const from = i === 0 ? (first < c.from || c.from === START ? first : c.from) : c.from;
    const nextFrom = list[i + 1]?.from ?? '';
    const inside = (k: string) => k >= c.from && (!nextFrom || k < nextFrom);
    const keys = new Set([...Object.keys(h.min), ...Object.keys(h.days)].filter(inside));
    let min = 0;
    for (const k of keys) min += minutesOn(h, k);
    return { c, from, to: nextFrom ? prevDay(nextFrom) : '', min, days: [...keys].filter((k) => h.days[k]).length, notes: notes.filter((n) => n.h === h.id && chapterOfNote(h, n)?.id === c.id).length };
  });
  for (const c of h.ch.filter((x) => x.merged)) out.push({ c, from: c.from, to: c.from, min: 0, days: 0, notes: notes.filter((n) => n.c === c.id).length });
  return out.sort((a, b) => (a.c.from < b.c.from ? 1 : a.c.from > b.c.from ? -1 : 0));
}

function prevDay(k: string): string {
  const d = new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10) - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/* ---------- merging notebooks ---------- */

export interface MergeUndo {
  notes: { id: string; h: string; hn: string; from: string; c: string }[];
  chapter: { habit: string; id: string } | null;
  archived: string;
}

/**
 * Move every note of notebook `from` (a habit id, or '' for Loose notes) into habit `to`. As its own chapter:
 * a chapter named after the old notebook holds them; otherwise they mix in by date. Optionally archive the old
 * habit. Returns what's needed to undo it.
 */
export function mergeNotebook(st: Pick<AppState, 'notes' | 'habits' | 'link'>, from: string, to: string, opts: { asChapter: boolean; archive: boolean; today: string; fromName: string }): MergeUndo | null {
  const target = st.habits.find((h) => h.id === to);
  if (!target || from === to) return null;
  const moving = st.notes.filter((n) => bookOf(n, st.habits) === from);
  const undo: MergeUndo = { notes: moving.map((n) => ({ id: n.id, h: n.h, hn: n.hn, from: n.from, c: n.c })), chapter: null, archived: '' };
  let chId = '';
  if (opts.asChapter && moving.length) {
    chId = newId();
    target.ch.push({ id: chId, name: opts.fromName.slice(0, 40) || 'Merged notes', from: opts.today, merged: true });
    undo.chapter = { habit: target.id, id: chId };
  }
  for (const n of moving) {
    n.from = n.from || opts.fromName;
    n.h = target.id;
    n.hn = target.name;
    n.c = chId;
  }
  const src = st.habits.find((h) => h.id === from);
  if (opts.archive && src && !src.arch) {
    archiveHabit(src);
    if (st.link === src.id) st.link = '';
    undo.archived = src.id;
  }
  return undo;
}

export function undoMerge(st: Pick<AppState, 'notes' | 'habits'>, u: MergeUndo): void {
  for (const was of u.notes) {
    const n = st.notes.find((x) => x.id === was.id);
    if (n) Object.assign(n, { h: was.h, hn: was.hn, from: was.from, c: was.c });
  }
  if (u.chapter) {
    const h = st.habits.find((x) => x.id === u.chapter!.habit);
    if (h) h.ch = h.ch.filter((c) => c.id !== u.chapter!.id);
  }
  const a = st.habits.find((x) => x.id === u.archived);
  if (a) unarchiveHabit(a);
}

/** Move one note to another notebook (habit id, or '' for Loose notes). It keeps everything and gets a "from" tag. */
export function moveNote(st: Pick<AppState, 'habits'>, n: Note, to: string): void {
  const fromName = st.habits.find((h) => h.id === n.h)?.name ?? n.hn ?? '';
  const target = st.habits.find((h) => h.id === to);
  if ((target?.id ?? '') === n.h) return;
  if (fromName && !n.from) n.from = fromName;
  n.h = target?.id ?? '';
  n.hn = target?.name ?? '';
  n.c = '';
}
