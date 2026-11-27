/*
 * The Random note widget's notes. The widget can't read the notebook itself (it only sees the small widget.json
 * summary), so the page hands it a handful of notes to choose from, and the widget picks one a day from those
 * (Widgets.kt RandomNoteWidget), plus another one each time ↻ is tapped.
 *
 * The handful is picked with the day as the seed. That way it stays the same all day, however often the app
 * saves, so the note on the home screen doesn't jump around while you use the app. Tomorrow brings a new handful.
 */
import { plainText } from './md';
import { bookOf } from './notes';
import type { Habit, Note } from './types';

/** How many notes the widget gets to choose from, and how long each may be. Small: widget.json is capped at 16 KB. */
export const POOL = 8;
export const POOL_TEXT = 160;

export interface PoolNote {
  /** The note's id, so a tap can open the notebook at it. */
  id: string;
  /** The words, without Markdown marks, cut to POOL_TEXT. */
  t: string;
  /** The notebook's name ('' for loose notes). */
  b: string;
  /** The day it was written (YYYY-MM-DD). */
  d: string;
}

/**
 * A number for a note on a day, that looks random but is always the same for the same note and day (a small
 * string hash, FNV-1a, mixed once more so close inputs land far apart).
 */
function score(day: string, id: string): number {
  let h = 0x811c9dc5;
  const s = day + '|' + id;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Cut to `max` characters at a word break where there is one, with "…" when something was cut. */
function cut(s: string, max: number): string {
  const chars = Array.from(s);
  if (chars.length <= max) return s;
  const part = chars.slice(0, max - 1).join('');
  const space = part.lastIndexOf(' ');
  return (space > max * 0.6 ? part.slice(0, space) : part).trimEnd() + '…';
}

/**
 * Today's handful of notes for the widget: never from a hidden notebook, never a note with no words (just a photo).
 * `day` is the seed (today's key), so the same day always gives the same handful.
 */
export function notePool(notes: Note[], habits: Habit[], day: string, size = POOL): PoolNote[] {
  const hidden = new Set(habits.filter((h) => h.hide).map((h) => h.id));
  const names = new Map(habits.map((h) => [h.id, h.name]));
  /* Each note gets its own number for the day and the lowest few win. Writing or deleting a note moves at most
     one note in or out of the handful, so the one on the home screen stays put. Only the winners' Markdown is
     read, so this stays quick with a big notebook. */
  const ranked = notes
    .filter((n) => !hidden.has(bookOf(n, habits)))
    .map((n) => ({ n, s: score(day, n.id) }))
    .sort((a, b) => a.s - b.s);
  const out: PoolNote[] = [];
  for (const { n } of ranked) {
    if (out.length >= size) break;
    const t = plainText(n.t).replace(/\s+/g, ' ').trim();
    if (!t) continue;
    const b = bookOf(n, habits);
    out.push({ id: n.id, t: cut(t, POOL_TEXT), b: b ? (names.get(b) ?? '') : '', d: n.d });
  }
  return out;
}
