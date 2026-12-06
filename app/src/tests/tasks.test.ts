import { describe, expect, it } from 'vitest';
import { sanitize } from '$lib/store.svelte';
import { merge, syncedPart, DEVICE_ONLY } from '$lib/sync';
import { newTask, openTasks, doneTasks, pickedTask, pickTask, pickHabit, taskMinutes, setDone, removeTask, restoreTask, focusOnName } from '$lib/tasks';
import type { AppState, Habit, Task } from '$lib/types';

const habit = (id: string, extra: Partial<Habit> = {}): Habit =>
  ({ id, name: id, goal: 3, color: 'sage', mins: 0, days: {}, min: {}, look: '', arch: 0, hide: 0, ch: [], ...extra }) as Habit;
const task = (id: string, extra: Partial<Task> = {}): Task => ({ id, name: id, h: '', at: 1, done: 0, ...extra });
const state = (over: Partial<AppState> = {}): AppState => ({ ...sanitize({}), onboarded: true, ...over });

describe('tasks in saved data', () => {
  it('keeps good tasks and drops broken ones', () => {
    const s = sanitize({
      habits: [habit('h1')],
      tasks: [{ id: 't1', name: '  Lab   4 ', h: 'h1', at: 5, done: 0 }, { id: 't1', name: 'twin' }, { name: 'no id' }, { id: 't2', name: '' }, 'x', { id: 't3', name: 'Gone habit', h: 'h9' }]
    });
    expect(s.tasks).toEqual([task('t1', { name: 'Lab 4', h: 'h1', at: 5 }), task('t3', { name: 'Gone habit', at: 0 })]);
  });

  it('follows a habit that was merged into another', () => {
    const s = sanitize({ habits: [habit('h2')], moved: { h1: { to: 'h2', at: Date.now() } }, tasks: [task('t1', { h: 'h1' })] });
    expect(s.tasks[0].h).toBe('h2');
  });

  it('keeps a session\'s task, and forgets a picked task that is done', () => {
    const s = sanitize({ habits: [habit('h1')], sessions: [{ id: 's1', h: 'h1', at: Date.now() - 1000, m: 20, t: 't1' }], tasks: [task('t1', { done: 9 })], task: 't1' });
    expect(s.sessions[0].t).toBe('t1');
    expect(s.task).toBe('');
  });

  it('the picked task stays on this device; the list syncs', () => {
    expect(DEVICE_ONLY).toContain('task');
    expect(syncedPart(state({ tasks: [task('t1')], task: 't1' }))).toMatchObject({ tasks: [task('t1')] });
  });

  it('tasks added and ticked off on two devices both survive a sync', () => {
    const base = syncedPart(state({ tasks: [task('t1')] }));
    const mine = syncedPart(state({ tasks: [task('t1', { done: 50 }), task('t2')] }));
    const theirs = syncedPart(state({ tasks: [task('t1', { name: 'Lab 4b' }), task('t3')] }));
    expect(merge(base, mine, theirs).tasks).toEqual([task('t1', { name: 'Lab 4b', done: 50 }), task('t2'), task('t3')]);
  });
});

describe('picking and finishing', () => {
  it('a start name selects an open task, or adds one', () => {
    const s = state({ habits: [habit('h1')], tasks: [task('t1', { name: 'Lab 4', h: 'h1' })] });
    expect(focusOnName(s, '  Lab   4 ')).toBe(true);
    expect(s.task).toBe('t1');
    expect(s.link).toBe('h1');
    expect(s.tasks).toHaveLength(1);
    expect(focusOnName(s, 'Essay')).toBe(true);
    expect(s.tasks.map((t) => t.name)).toEqual(['Lab 4', 'Essay']);
    expect(pickedTask(s)?.name).toBe('Essay');
    expect(s.link).toBe('');
    expect(focusOnName(s, '   ')).toBe(false);
  });

  it('picking a task points the timer at its habit; picking a habit clears the task', () => {
    const s = state({ habits: [habit('h1')], tasks: [task('t1', { h: 'h1' }), task('t2')] });
    pickTask(s, 't1');
    expect([s.link, s.task, pickedTask(s)?.id]).toEqual(['h1', 't1', 't1']);
    pickTask(s, 't2');
    expect([s.link, pickedTask(s)?.id]).toEqual(['', 't2']);
    pickHabit(s, 'h1');
    expect([s.link, s.task, pickedTask(s)]).toEqual(['h1', '', null]);
  });

  it('a task only counts while its habit is still the linked one', () => {
    const s = state({ habits: [habit('h1'), habit('h2')], tasks: [task('t1', { h: 'h1' })] });
    pickTask(s, 't1');
    s.link = 'h2';
    expect(pickedTask(s)).toBeNull();
  });

  it('ticking off, undoing and deleting', () => {
    const s = state({ tasks: [task('t1'), task('t2')] });
    pickTask(s, 't1');
    setDone(s, 't1', true, 100);
    expect([openTasks(s).map((t) => t.id), doneTasks(s).map((t) => t.id), s.task]).toEqual([['t2'], ['t1'], '']);
    setDone(s, 't1', false);
    const u = removeTask(s, 't1');
    expect(s.tasks.map((t) => t.id)).toEqual(['t2']);
    restoreTask(s, u!);
    expect(s.tasks.map((t) => t.id)).toEqual(['t1', 't2']);
  });

  it('adds up minutes from the task\'s sessions', () => {
    const sessions = [
      { id: 'a', h: '', at: 1, m: 25, added: false, t: 't1' },
      { id: 'b', h: '', at: 2, m: 30, added: false },
      { id: 'c', h: '', at: 3, m: 55, added: false, t: 't1' }
    ];
    expect(taskMinutes(sessions, 't1')).toBe(80);
  });

  it('new tasks get a tidy name and their own id', () => {
    const a = newTask('  Lab   4 ', '', 1000);
    expect([a.name, a.done, a.at]).toEqual(['Lab 4', 0, 1000]);
  });
});
