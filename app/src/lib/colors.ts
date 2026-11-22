/*
 * The colours a habit can have. They mark the habit wherever its time is drawn: the weekly bars, Insights
 * and the dot beside its name.
 *
 * The set and its ORDER are deliberate: neighbours in this order stay distinguishable for people with the
 * common kinds of colour blindness, and every colour has enough contrast on both the light and the dark
 * themes' cards (checked with a palette validator on 16 Nov 2026). New habits take the first colour not yet
 * in use, so the first few habits always get well-separated colours. If you change a value or the order,
 * re-check the set rather than judging by eye. The ids are saved with each habit: never rename them.
 */
export const HABIT_COLORS = [
  { id: 'sage', name: 'Sage', hex: '#2f8f62' },
  { id: 'lilac', name: 'Lilac', hex: '#7a63c4' },
  { id: 'aqua', name: 'Aqua', hex: '#1fa39a' },
  { id: 'plum', name: 'Plum', hex: '#9a58a3' },
  { id: 'peach', name: 'Peach', hex: '#cf7038' },
  { id: 'sky', name: 'Sky', hex: '#3a7fc0' },
  { id: 'gold', name: 'Marigold', hex: '#b5840a' },
  { id: 'rose', name: 'Rose', hex: '#cf5f84' }
] as const;

/** Time that belongs to no habit (Misc, or logged before habits kept their own minutes). */
export const OTHER_COLOR = '#9a98a8';

export const isColor = (id: unknown): boolean => HABIT_COLORS.some((c) => c.id === id);
export const colorHex = (id: string): string => HABIT_COLORS.find((c) => c.id === id)?.hex ?? HABIT_COLORS[0].hex;

/** The first colour no habit is using yet; once all eight are taken, the least used one. */
export function nextColor(habits: { color: string }[]): string {
  const used = (id: string) => habits.filter((h) => h.color === id).length;
  return [...HABIT_COLORS].sort((a, b) => used(a.id) - used(b.id))[0].id;
}
