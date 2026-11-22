/** Local calendar date as "YYYY-MM-DD". Local, not UTC, so a late-night session lands on the right day. */
export function day(d: Date): string {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
export const today = (): string => day(new Date());

/** Midnight at the start of the current Sunday-to-Saturday week. */
export function weekStart(): Date {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay());
}

/** The seven dates of the current week, Sunday first. */
export function weekDays(): string[] {
  const s = weekStart();
  return Array.from({ length: 7 }, (_, i) => day(new Date(s.getFullYear(), s.getMonth(), s.getDate() + i)));
}

/** Seconds as a clock face: "24:59". */
export function clockText(secs: number): string {
  const s = Math.max(0, Math.ceil(secs));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
