/*
 * What the Habits screens share: the merge sheet that's open, a habit whose edit form should open (from a hold
 * menu), and the last merge for Undo.
 */
export const hx = $state<{
  /** The merge sheet: merge `from` into `to` (no `to` yet: pick one first). `keep`: which name to keep, preset. */
  merge: { from: string; to?: string; keep?: 'to' | 'from' } | null;
  /** A habit whose edit form opens as soon as its card is on screen. */
  edit: string;
  /** Switch Habits to "Edit habits". */
  editView: number;
  /** The last merge, for its Undo row. */
  merged: { trash: string; text: string } | null;
}>({ merge: null, edit: '', editView: 0, merged: null });
