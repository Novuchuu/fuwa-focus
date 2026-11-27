/** Short date words for the All habits view: "2 Nov", "Thu 19 Nov", "7:10 pm". */
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const shortDate = (d: Date): string => d.getDate() + ' ' + MON[d.getMonth()];
export const dayDate = (d: Date): string => DAY[d.getDay()] + ' ' + shortDate(d);
export const monthName = (d: Date): string => MON[d.getMonth()];
export const timeOf = (d: Date): string => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const plural = (n: number, one: string, many = one + 's'): string => n + ' ' + (n === 1 ? one : many);
/** Minutes as "45 min" or "1 h 20 min". */
export const mins = (m: number): string => (m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : ''));
/**
 * A count short enough for the top bar: 128, then 1.4k, 12k, 1.2M. Always rounded down, so it never shows more
 * than there is.
 */
export function compact(n: number): string {
  if (n < 1000) return String(Math.max(0, Math.floor(n)));
  const [div, suf] = n >= 1_000_000 ? [1_000_000, 'M'] : [1000, 'k'];
  const v = n / div;
  if (v >= 10) return Math.floor(v) + suf;
  const t = Math.floor(v * 10) / 10;
  return (t % 1 === 0 ? String(t) : t.toFixed(1)) + suf;
}

/** A file size people can read: 820 KB, 12.4 MB, 1.2 GB. */
export function sizeText(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes === 0) return '0 KB';
  if (bytes < 1_000_000) return Math.max(1, Math.round(bytes / 1000)) + ' KB';
  if (bytes < 1_000_000_000) return (bytes / 1_000_000).toFixed(bytes < 10_000_000 ? 1 : 0) + ' MB';
  return (bytes / 1_000_000_000).toFixed(1) + ' GB';
}
