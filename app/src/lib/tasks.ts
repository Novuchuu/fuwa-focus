/*
 * Tasks: things to finish once, like "Lab 4", next to the habits that keep going. A task can belong to a habit, so
 * its focus time also counts for that habit and its notes go in that habit's notebook. The timer counts toward a
 * task through two fields: `link` (the habit, '' for Misc, as before) and `task` (which task). A session saves the
 * task's id as `t`, and the minutes "so far" are added up from those sessions, so they sync like any session.
 */
import type { AppState, Session, Task } from './types';
import { cleanName, NAME } from './names';

type State = Pick<AppState, 'tasks' | 'task' | 'link' | 'habits'>;

export function newTask(name: string, h: string, now = Date.now()): Task {
  return { id: 't' + now.toString(36) + Math.floor(Math.random() * 1296).toString(36), name: cleanName(name, NAME.habit), h, at: now, done: 0 };
}

/** Rename an open or done task (Hub inbox and edits). */
export function renameTask(st: State, id: string, name: string): boolean {
  const t = st.tasks.find((x) => x.id === id);
  if (!t) return false;
  const clean = cleanName(name, NAME.habit);
  if (!clean) return false;
  t.name = clean;
  return true;
}

/** Add a task with a client-chosen id (Hub). Returns false if the id is taken. */
export function addTaskWithId(st: State, id: string, name: string, h = '', now = Date.now()): boolean {
  if (st.tasks.some((x) => x.id === id)) return false;
  const clean = cleanName(name, NAME.habit);
  if (!clean) return false;
  st.tasks.push({ id, name: clean, h, at: now, done: 0 });
  return true;
}

/** Tasks still to do, oldest first; and the finished ones, last finished first. */
export const openTasks = (st: Pick<AppState, 'tasks'>): Task[] => st.tasks.filter((t) => !t.done);
export const doneTasks = (st: Pick<AppState, 'tasks'>): Task[] => st.tasks.filter((t) => t.done).sort((a, b) => b.done - a.done);

/** The task the timer is counting toward right now: picked, not done, and its habit still the linked one. */
export function pickedTask(st: State): Task | null {
  const t = st.tasks.find((x) => x.id === st.task);
  return t && !t.done && t.h === st.link ? t : null;
}

/**
 * Point the timer at a task with this name. An open task with that name is selected. Otherwise a new task
 * with no habit is added and selected. Returns false when the name is empty after cleaning.
 */
export function focusOnName(st: State, name: string): boolean {
  const clean = cleanName(name, NAME.habit);
  if (!clean) return false;
  const existing = openTasks(st).find((t) => t.name === clean);
  if (existing) {
    pickTask(st, existing.id);
    return true;
  }
  const t = newTask(clean, '');
  st.tasks.push(t);
  pickTask(st, t.id);
  return true;
}

/** Point the timer at a task (its habit, or Misc), or at a habit with no task ('' for Misc). */
export function pickTask(st: State, id: string): void {
  const t = st.tasks.find((x) => x.id === id && !x.done);
  if (!t) return;
  st.task = t.id;
  st.link = st.habits.some((h) => h.id === t.h) ? t.h : '';
}
export function pickHabit(st: State, id: string): void {
  st.task = '';
  st.link = id;
}

/** Minutes focused on a task, from its sessions. */
export function taskMinutes(sessions: Session[], id: string): number {
  let m = 0;
  for (const s of sessions) if (s.t === id) m += s.m;
  return m;
}

/** Tick a task off (or back on). A finished task stops being the timer's pick. */
export function setDone(st: State, id: string, done: boolean, now = Date.now()): void {
  const t = st.tasks.find((x) => x.id === id);
  if (!t) return;
  t.done = done ? now : 0;
  if (done && st.task === id) st.task = '';
}

/** Remove a task; the returned copy and position put it back for Undo. Its sessions keep their minutes. */
export function removeTask(st: State, id: string): { t: Task; i: number } | null {
  const i = st.tasks.findIndex((x) => x.id === id);
  if (i < 0) return null;
  const [t] = st.tasks.splice(i, 1);
  if (st.task === id) st.task = '';
  return { t, i };
}
export function restoreTask(st: State, u: { t: Task; i: number }): void {
  if (!st.tasks.some((x) => x.id === u.t.id)) st.tasks.splice(Math.min(u.i, st.tasks.length), 0, u.t);
}
