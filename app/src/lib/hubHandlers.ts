import type { HubApplyResult, HubCommand, HubHandlerMap } from '@fuwa/core/hub';
import { isDay } from '@fuwa/core/dates';
import { isColor } from './colors';
import {
  activeHabits,
  archiveHabit,
  creditSession,
  editHabit,
  newHabit,
  toggleDay,
  unarchiveHabit,
} from './habits';
import { S } from './store.svelte';
import type { Habit, Task } from './types';
import {
  addTaskWithId,
  openTasks,
  removeTask,
  renameTask,
  restoreTask,
  setDone,
} from './tasks';

const removedTasks = new Map<string, { t: Task; i: number }>();

function habitRow(id: string): Habit | undefined {
  return S.habits.find((h) => h.id === id);
}

function taskRow(id: string): Task | undefined {
  return S.tasks.find((t) => t.id === id);
}

function nameField(cmd: HubCommand): string {
  const t = cmd.fields?.name;
  return typeof t === 'string' ? t : typeof cmd.fields?.text === 'string' ? cmd.fields.text : '';
}

function numField(cmd: HubCommand, key: string, lo: number, hi: number, dflt: number): number {
  const v = cmd.fields?.[key];
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : dflt;
}

function boolField(cmd: HubCommand, key: string): boolean | undefined {
  const v = cmd.fields?.[key];
  if (typeof v === 'boolean') return v;
  if (v === 1 || v === '1' || v === 'true') return true;
  if (v === 0 || v === '0' || v === 'false') return false;
  return undefined;
}

function dayField(cmd: HubCommand, fallback: string): string {
  const d = cmd.fields?.day;
  return typeof d === 'string' && isDay(d) ? d : fallback;
}

function habitWithId(id: string, cmd: HubCommand): Habit {
  const goal = numField(cmd, 'goal', 1, 7, 7);
  const mins = numField(cmd, 'mins', 0, 600, 0);
  const color = cmd.fields?.color;
  const c = typeof color === 'string' && isColor(color) ? color : 'sage';
  const h = newHabit(nameField(cmd), goal, mins, c);
  h.id = id;
  return h;
}

function applyHabitCheck(h: Habit, cmd: HubCommand, today: string): HubApplyResult {
  const k = dayField(cmd, today);
  const want = boolField(cmd, 'done');
  if (want === undefined) return { ok: false, err: 'missing done' };
  const addMin = numField(cmd, 'minutes', 0, 600, 0);
  if (addMin > 0) creditSession(h, k, addMin);
  const has = !!h.days[k];
  if (want && !has) toggleDay(h, k);
  else if (!want && has) toggleDay(h, k);
  return { ok: true, eid: h.id };
}

export function focusHubHandlers(today: () => string): HubHandlerMap {
  const habitCheck = (cmd: HubCommand): HubApplyResult => {
    const id = cmd.eid!;
    const h = habitRow(id);
    if (!h) return { ok: false, err: 'missing habit' };
    return applyHabitCheck(h, cmd, today());
  };

  return {
    task: {
      add: (cmd): HubApplyResult => {
        const eid = cmd.eid!;
        const existing = taskRow(eid);
        if (existing) return { ok: true, eid };
        const h = typeof cmd.fields?.habit === 'string' ? cmd.fields.habit : '';
        if (!addTaskWithId(S, eid, nameField(cmd), h)) return { ok: false, err: 'could not add task' };
        removedTasks.delete(eid);
        return { ok: true, eid };
      },
      edit: (cmd): HubApplyResult => {
        const id = cmd.eid!;
        if (!renameTask(S, id, nameField(cmd))) return { ok: false, err: 'missing task' };
        return { ok: true, eid: id };
      },
      remove: (cmd): HubApplyResult => {
        const id = cmd.eid!;
        const existing = taskRow(id);
        if (!existing) return { ok: true, eid: id };
        const u = removeTask(S, id);
        if (u) removedTasks.set(id, u);
        return { ok: true, eid: id };
      },
      restore: (cmd): HubApplyResult => {
        const id = cmd.eid!;
        if (taskRow(id)) return { ok: true, eid: id };
        const u = removedTasks.get(id);
        if (!u) return { ok: false, err: 'missing task' };
        restoreTask(S, u);
        removedTasks.delete(id);
        return { ok: true, eid: id };
      },
      check: (cmd): HubApplyResult => {
        const id = cmd.eid!;
        const t = taskRow(id);
        if (!t) return { ok: false, err: 'missing task' };
        const want = boolField(cmd, 'done');
        if (want === undefined) return { ok: false, err: 'missing done' };
        setDone(S, id, want);
        return { ok: true, eid: id };
      },
    },
    habit: {
      add: (cmd): HubApplyResult => {
        const eid = cmd.eid!;
        const existing = habitRow(eid);
        if (existing) {
          if (existing.arch) unarchiveHabit(existing);
          return { ok: true, eid };
        }
        if (!nameField(cmd).trim()) return { ok: false, err: 'missing name' };
        S.habits.push(habitWithId(eid, cmd));
        return { ok: true, eid };
      },
      edit: (cmd): HubApplyResult => {
        const id = cmd.eid!;
        const h = habitRow(id);
        if (!h || h.arch) return { ok: false, err: 'missing habit' };
        const name = nameField(cmd);
        if (!name.trim()) return { ok: false, err: 'missing name' };
        const goal = numField(cmd, 'goal', 1, 7, h.goal);
        const mins = numField(cmd, 'mins', 0, 600, h.mins);
        const color = cmd.fields?.color;
        editHabit(h, name, goal, mins, typeof color === 'string' && isColor(color) ? color : h.color);
        return { ok: true, eid: id };
      },
      remove: (cmd): HubApplyResult => {
        const id = cmd.eid!;
        const h = habitRow(id);
        if (!h) return { ok: true, eid: id };
        if (!h.arch) archiveHabit(h);
        return { ok: true, eid: id };
      },
      restore: (cmd): HubApplyResult => {
        const id = cmd.eid!;
        const h = habitRow(id);
        if (!h) return { ok: false, err: 'missing habit' };
        if (!h.arch) return { ok: true, eid: id };
        unarchiveHabit(h);
        return { ok: true, eid: id };
      },
      check: habitCheck,
    },
    checkin: {
      check: habitCheck,
    },
  };
}

/** Active habits in list order (for tests and summaries). */
export function hubActiveHabits(): Habit[] {
  return activeHabits(S.habits);
}

export function hubOpenTasks(): Task[] {
  return openTasks(S);
}