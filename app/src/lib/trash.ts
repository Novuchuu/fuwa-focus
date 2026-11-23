/*
 * Recently deleted. Deleting a note or a habit moves it here instead of throwing it away; it can be restored for
 * TRASH_DAYS days, then it is cleared when the app opens (sanitize in store.svelte.ts drops anything older).
 *
 * A deleted habit takes nothing with it: its notes stay in the notebook (shown as Loose notes while the habit is
 * gone) and its sessions stay on record, so restoring the habit brings everything back as it was.
 *
 * These work on the state passed in, so they can be tested without the store.
 */
import type { AppState, Trashed } from './types';
import { removeSession, putBack } from './sessions';
import { unmerge } from './habitMerge';

export const TRASH_DAYS = 30;
/** At most this many things are kept; past that, the oldest go first. */
export const KEEP_TRASH = 500;
const DAY = 86_400_000;

type State = Pick<AppState, 'trash' | 'notes' | 'habits' | 'link' | 'sessions' | 'log' | 'misc'> & { moved?: AppState['moved'] };

const newTrashId = (now: number) => 'd' + now.toString(36) + Math.floor(Math.random() * 46656).toString(36);

function push(st: State, item: Trashed): string {
  st.trash.push(item);
  if (st.trash.length > KEEP_TRASH) st.trash.splice(0, st.trash.length - KEEP_TRASH);
  return item.id;
}

/** Move a note to Recently deleted. Returns the trash id (for Undo), or '' if there was no such note. */
export function trashNote(st: State, noteId: string, now = Date.now()): string {
  const i = st.notes.findIndex((n) => n.id === noteId);
  if (i < 0) return '';
  const [note] = st.notes.splice(i, 1);
  return push(st, { id: newTrashId(now), at: now, kind: 'note', note });
}

/** Move a habit to Recently deleted. Its notes and sessions are left where they are. */
export function trashHabit(st: State, habitId: string, now = Date.now()): string {
  const i = st.habits.findIndex((h) => h.id === habitId);
  if (i < 0) return '';
  const [habit] = st.habits.splice(i, 1);
  const link = st.link === habit.id;
  if (link) st.link = '';
  return push(st, { id: newTrashId(now), at: now, kind: 'habit', habit, i, link });
}

/** Move a session to Recently deleted; its minutes and day tick come off the habit (or Misc) until restored. */
export function trashSession(st: State, sessionId: string, now = Date.now()): string {
  const session = removeSession(st, sessionId);
  if (!session) return '';
  return push(st, { id: newTrashId(now), at: now, kind: 'session', session });
}

/**
 * Put something back where it was. A note goes back in date order; if its habit is gone for good it shows in
 * Loose notes (it still carries the habit's name). A habit goes back to its old place in the list. Returns false
 * when there is nothing with that id (already restored, or cleared).
 */
export function restore(st: State, trashId: string): boolean {
  const k = st.trash.findIndex((t) => t.id === trashId);
  if (k < 0) return false;
  const [t] = st.trash.splice(k, 1);
  if (t.kind === 'note') {
    if (st.notes.some((n) => n.id === t.note.id)) return true;
    const at = st.notes.findIndex((n) => n.at > t.note.at);
    st.notes.splice(at < 0 ? st.notes.length : at, 0, t.note);
  } else if (t.kind === 'session') {
    /* Its habit may be gone for good meanwhile: then it comes back as a Misc session. */
    const h = t.session.h && !st.habits.some((x) => x.id === t.session.h) ? '' : t.session.h;
    putBack(st, { ...t.session, h });
  } else if (t.into) {
    st.moved ??= {};
    unmerge(st as State & Pick<AppState, 'moved'>, t);
  } else {
    if (st.habits.some((h) => h.id === t.habit.id)) return true;
    st.habits.splice(Math.min(t.i, st.habits.length), 0, t.habit);
    if (t.link && !st.link) st.link = t.habit.id;
  }
  return true;
}

/** Delete one thing for good. */
export function forget(st: State, trashId: string): void {
  const k = st.trash.findIndex((t) => t.id === trashId);
  if (k >= 0) st.trash.splice(k, 1);
}

/** "Delete everything here now". */
export function emptyTrash(st: State): void {
  st.trash.splice(0, st.trash.length);
}

/** Whether a deleted thing is still within its TRASH_DAYS. */
export const stillKept = (t: { at: number }, now = Date.now()): boolean => now - t.at < TRASH_DAYS * DAY;

/** Days left before it is cleared, at least 1 while it is still kept. */
export const daysLeft = (t: { at: number }, now = Date.now()): number => Math.max(1, Math.ceil((t.at + TRASH_DAYS * DAY - now) / DAY));

/** Ids of habits waiting in Recently deleted: their sessions are kept so a restore brings them back. */
export const trashedHabitIds = (trash: Trashed[]): Set<string> =>
  new Set(trash.flatMap((t) => (t.kind === 'habit' ? [t.habit.id] : [])));

