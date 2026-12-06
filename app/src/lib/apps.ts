/*
 * Which programs were in front while a focus session was counting, and for how long. Desktop and Android, and
 * only when the person has switched it on in Settings. What is kept is a program name and a number of seconds
 * per day: no window titles, no web addresses, nothing typed. It stays on this device like everything else.
 *
 * The data is S.apps: { "2026-11-16": { chrome: 1260, Code: 840 } }. Insights (All together > Looking back)
 * shows a top list and, per program, the days in the last two weeks.
 */
import { S, save } from './store.svelte';
import { today } from './dates';
import { frontApp, inApp } from './native';

export type AppLog = Record<string, Record<string, number>>;

const MAX_PER_DAY = 60;

export function addAppTime(log: AppLog, k: string, name: string, secs: number): void {
  const n = name.trim().slice(0, 60);
  if (!n || secs <= 0) return;
  const rec = (log[k] ??= {});
  if (!(n in rec) && Object.keys(rec).length >= MAX_PER_DAY) return;
  rec[n] = Math.min(86_400, (rec[n] || 0) + secs);
}

/** Seconds per program over the given days, longest first. */
export function topApps(log: AppLog, days: string[], limit = 6): { name: string; secs: number }[] {
  const sum: Record<string, number> = {};
  for (const k of days) for (const [name, secs] of Object.entries(log[k] ?? {})) sum[name] = (sum[name] || 0) + secs;
  return Object.entries(sum).map(([name, secs]) => ({ name, secs })).sort((a, b) => b.secs - a.secs).slice(0, limit);
}

/** A friendlier label for a few common program file names; anything else is shown as it is. */
const NICE: Record<string, string> = {
  chrome: 'Chrome', msedge: 'Edge', firefox: 'Firefox', brave: 'Brave', code: 'VS Code', explorer: 'File Explorer',
  'fuwa-focus': 'Fuwa Focus', emacs: 'Emacs', winword: 'Word', excel: 'Excel', powerpnt: 'PowerPoint',
  notepad: 'Notepad', discord: 'Discord', spotify: 'Spotify', obsidian: 'Obsidian', windowsterminal: 'Terminal'
};
export const prettyApp = (name: string): string => NICE[name.toLowerCase()] ?? name;

/** A short name for the music strip. A Windows file name is tidied; a phone sends the app's own label. */
export function playerLabel(source: string): string {
  const s = source.trim();
  if (/\.exe$/i.test(s)) return prettyApp(s.replace(/\.exe$/i, '')).slice(0, 40);
  if (!s || /[./\\]/.test(s)) return '';
  return prettyApp(s).slice(0, 40);
}

export const spanText = (secs: number): string => {
  const m = Math.round(secs / 60);
  return m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : m + ' min';
};

const EVERY = 5000;
let last = 0;
let unsaved = 0;

/** Called from the timer's tick. `counting` is true only while a focus session is actually running. */
export function sampleApp(counting: boolean): void {
  if (!counting || !S.track || !inApp()) {
    last = 0;
    return;
  }
  const now = Date.now();
  if (!last) last = now;
  if (now - last < EVERY) return;
  /* A long gap means the PC slept; count one sample's worth, not the whole gap. */
  const secs = Math.min(EVERY * 2, now - last) / 1000;
  last = now;
  frontApp().then((name) => {
    if (!name) return;
    addAppTime(S.apps, today(), name, Math.round(secs));
    if (++unsaved >= 6) {
      unsaved = 0;
      save();
    }
  });
}
