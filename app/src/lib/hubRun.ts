import { startHubInbox, stopHubInbox } from '@fuwa/core/hub';
import { hubWriteToday, onDesktopApp } from '@fuwa/core/native';
import { clock } from './clock.svelte';
import { focusHubHandlers } from './hubHandlers';
import { buildFocusToday, focusTodayDay, mergePrevToday } from './hubToday';
import { onChange, saveNow } from './store.svelte';

let todayTimer: ReturnType<typeof setTimeout> | null = null;

async function pushToday(): Promise<void> {
  if (!onDesktopApp()) return;
  const day = focusTodayDay();
  const prev = await mergePrevToday(day);
  const body = JSON.stringify(buildFocusToday(day, prev));
  await hubWriteToday('focus', body);
}

function scheduleToday(): void {
  if (todayTimer) clearTimeout(todayTimer);
  todayTimer = setTimeout(() => {
    todayTimer = null;
    void pushToday();
  }, 1500);
}

export function startFocusHub(): () => void {
  if (!onDesktopApp()) return () => {};
  const today = () => clock.day;
  startHubInbox({
    app: 'focus',
    handlers: focusHubHandlers(today),
    buildToday: () => buildFocusToday(today(), null),
    onApplied: async () => {
      await saveNow();
      await pushToday();
    },
  });
  const stopChange = onChange(scheduleToday);
  void pushToday();
  return () => {
    stopHubInbox();
    stopChange();
    if (todayTimer) clearTimeout(todayTimer);
  };
}