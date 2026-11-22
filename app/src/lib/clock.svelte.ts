import { today } from './dates';

/*
 * Today's date as state the screen can react to. The desktop app can stay open for days, so "today" has to
 * move on at midnight by itself: the timer's tick calls syncDay(), and anything that reads clock.day
 * (the calendars, the week summary, "Today: ...") redraws when the date changes.
 */
export const clock = $state({ day: today() });

export function syncDay(): void {
  const d = today();
  if (d !== clock.day) clock.day = d;
}
