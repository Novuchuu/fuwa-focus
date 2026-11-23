/*
 * Every name in the app (habits and their notebooks, chapters, timers, themes, companions, outfits, sounds, your
 * own name, and names that came with a note) goes through cleanName: on typing, on every save, on loading and on
 * every sync. A name is one short line of visible text:
 *
 * - invisible and control characters are removed: line breaks, tabs, zero-width spaces, and the right-to-left
 *   overrides that can make a name show differently from what it is (the joiner that holds emoji together stays);
 * - runs of spaces become one space, and the ends are trimmed;
 * - it is cut to a maximum length, counted in characters (an emoji is never cut in half).
 */

/** Longest names, in characters. */
export const NAME = { habit: 40, chapter: 40, sound: 40, short: 30, timer: 24, desc: 80 } as const;

/* Control characters and invisible format characters, except U+200D (the zero-width joiner inside emoji). */
const HIDDEN = /[\p{Cc}\p{Zl}\p{Zp}]|(?!‍)\p{Cf}/gu;

export function cleanName(v: unknown, max: number, fallback = ''): string {
  if (typeof v !== 'string') return fallback;
  const s = v.normalize('NFC').replace(HIDDEN, ' ').replace(/\s+/g, ' ').trim();
  const cut = Array.from(s).slice(0, max).join('').trim();
  return cut || fallback;
}

/** Clean a name field in place, only writing when it changes (so a save doesn't touch what's already fine). */
export function tidy<T extends Record<K, string>, K extends string>(o: T, k: K, max: number, fallback: string): void {
  const v = cleanName(o[k], max, fallback);
  if (v !== o[k]) (o as Record<K, string>)[k] = v;
}
