import type { TodayFile } from '@fuwa/core/hub';
import { hubReadToday } from '@fuwa/core/native';
import { activeHabits } from './habits';
import { clock } from './clock.svelte';
import { S } from './store.svelte';
import { addDays, keyOf } from './together';
import { day } from './dates';
import { openTasks, pickedTask, taskMinutes } from './tasks';
import { T, focusLength } from './timer.svelte';

const TASK_CAP = 30;
const HABIT_CAP = 40;

export type FocusTodayTask = { id: string; name: string; minutes?: number; onTimer?: boolean };
export type FocusTodayHabit = { id: string; name: string; doneToday?: boolean };

export type FocusTodayFile = TodayFile & {
  day?: string;
  minutesToday?: number;
  streak?: number;
  session?: { running?: boolean; task?: string; minutes?: number };
  tasks?: { open?: FocusTodayTask[] };
  habits?: FocusTodayHabit[];
};

function focusStreak(td: string): number {
  let n = 0;
  let d = keyOf(td);
  for (;;) {
    const k = day(d);
    const row = S.log[k];
    if ((row?.min ?? 0) > 0 || (row?.n ?? 0) > 0) {
      n++;
      d = addDays(d, -1);
    } else break;
  }
  return n;
}

function sessionSummary(td: string): FocusTodayFile['session'] | undefined {
  const running = T.running && T.mode === 'focus';
  const active = running || T.began;
  if (!active) return undefined;
  const pt = pickedTask(S);
  const taskName = pt?.name ?? (S.link ? S.habits.find((h) => h.id === S.link)?.name : undefined);
  let minutes = S.log[td]?.min ?? 0;
  if (running) {
    const totalSec = focusLength() * 60;
    const left = T.left;
    const elapsed = Math.max(0, totalSec - left);
    minutes = Math.max(minutes, Math.floor(elapsed / 60));
  }
  return { running, task: taskName, minutes };
}

export function buildFocusToday(dayKey: string, prev: TodayFile | null): FocusTodayFile {
  const minsToday = S.log[dayKey]?.min ?? 0;
  const open = openTasks(S)
    .slice(0, TASK_CAP)
    .map((t) => ({
      id: t.id,
      name: t.name,
      minutes: taskMinutes(S.sessions, t.id) || undefined,
      onTimer: t.id === S.task,
    }));
  const habits = activeHabits(S.habits)
    .slice(0, HABIT_CAP)
    .map((h) => ({
      id: h.id,
      name: h.name,
      doneToday: !!h.days[dayKey],
    }));
  return {
    app: 'focus',
    day: dayKey,
    minutesToday: minsToday,
    streak: focusStreak(dayKey),
    session: sessionSummary(dayKey),
    tasks: { open },
    habits,
    updatedAt: Date.now(),
    applied: prev?.applied ?? [],
  };
}

export async function mergePrevToday(dayKey: string): Promise<TodayFile | null> {
  const raw = await hubReadToday('focus');
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as TodayFile;
    if (o && (o as FocusTodayFile).day === dayKey) return o;
  } catch {
    /* */
  }
  return null;
}

/** Default day for summaries while the clock module is not wired yet. */
export function focusTodayDay(): string {
  return clock.day;
}