import { pickedTask } from './tasks';
import { S, save, widgetHooks, MINE_ID } from './store.svelte';
import { clockText, day } from './dates';
import { syncDay } from './clock.svelte';
import { sampleApp } from './apps';
import { allowNotifications, buzz, cancelEnd, keepAwake, notifyNow, scheduleEnd, setWindowTitle } from './native';
import { ambientPlaying, playChime, startAmbient, stopAmbient, wake, type Phrase } from './audio';
import { activeLook, speakMoment, soundFile } from './mine.svelte';
import { creditSession, currentWeek, minutesOn } from './habits';
import { prune, KEEP_SESSIONS, newSessionId } from './together';
import { pushLive, type LiveTimer } from './native';
import { companionOf } from './looks';
import { newNote, KEEP_NOTES } from './notes';
import type { Mode, NoteMedia, SavedTimer, Style } from './types';

/** Flowtime counts up with no end, so its session is simply a very long one: it stops by itself after this many minutes. */
export const FLOW_CAP = 180;

export const RHYTHMS: Record<'classic' | 'gentle', [number, number, number]> = {
  classic: [25, 5, 15],
  gentle: [12, 3, 10]
};

/** Live timer state for the screen. The saved copy is S.run. */
export const T = $state({
  mode: 'focus' as Mode,
  left: S.dur.focus * 60,
  running: false,
  /** True once the clock has actually counted in this session. */
  began: false,
  faceDown: false,
  mood: null as null | 'done' | 'back',
  /** What the last finished session earned. `toGo` is set when the habit has a minute target not reached yet, e.g. "25 of 40 min". */
  done: { earned: 0, bonus: 0, habit: '', toGo: '', auto: true, week: false, mins: 0 },
  /** Outside Pomodoro: minutes of break on offer after a finished session (0 = none on offer). */
  offer: 0,
  recallOpen: false,
  recallFor: '',
  /** The session a note written now belongs to: its habit's id ('' for none), when it ended, and its minutes. */
  recallId: '',
  recallAt: 0,
  recallMin: 0,
  /** Simple timer: this session counts up (the "Count up" button) instead of down. Ends with Finish, like Flowtime. */
  up: false,
  /** Dev only: one minute per second. */
  fast: false
});

/*
 * The clock is kept as an end time, not a countdown. Android freezes a page's timers when the app is in the
 * background or the screen is off, so a countdown would stall; an end time is still right whenever the page
 * wakes up. While the clock is counting, endAt is the moment it reaches zero. While paused it is null and
 * T.left holds the seconds remaining.
 */
let endAt: number | null = null;
/** True while an end-of-session notification is waiting with Android. */
let armed = false;

const speed = (): number => (T.fast ? 60 : 1);
export const total = (): number => S.dur[T.mode] * 60;
/** Flip-to-focus only gates focus sessions; breaks run with the phone in hand. */
export const blocked = (): boolean => S.flip && T.mode === 'focus' && !T.faceDown;
export const counting = (): boolean => endAt !== null;
/** Flowtime, or a simple-timer session started with Count up: no set end, the clock shows time gone by. */
export const flowing = (): boolean => T.up && S.style !== 'pomodoro';
/** Counting up shows time gone by; everything else shows time left. */
export const countsUp = (): boolean => flowing() && T.mode === 'focus';
/** The seconds on the clock face. */
export const shown = (): number => (countsUp() ? Math.floor(total() - T.left) : T.left);

const remaining = (): number => (endAt === null ? T.left : Math.max(0, ((endAt - Date.now()) / 1000) * speed()));

/** 0..1 through the current focus session, read straight from the clock so the bouquet grows smoothly. Breaks read as 1. */
export function progress(): number {
  if (T.mode !== 'focus') return 1;
  /* Flowtime has no end to grow toward, so the bouquet fills over an hour. */
  if (flowing()) return Math.max(0, Math.min(1, (total() - remaining()) / 3600));
  return Math.max(0, Math.min(1, 1 - remaining() / total()));
}

/*
 * The session widget's part of the widget summary: what's running, until when, and for which habit. Flowtime
 * counts up, so it has no end time to count down to.
 */
widgetHooks.timer = () => {
  const h = S.habits.find((x) => x.id === S.link);
  return {
    run: {
      on: T.running,
      began: T.running || T.began,
      mode: T.mode,
      flow: flowing(),
      endAt: T.running && !flowing() ? endAt : null,
      left: Math.round(remaining()),
      len: total(),
      label: h ? h.name : 'Misc'
    },
    focus: focusLength()
  };
};

/** Keep the saved copy in step, so the session survives the app being closed. */
function persist(): void {
  S.run = { mode: T.mode, left: Math.round(remaining()), endAt, running: T.running, up: T.up };
  save();
  pushLive(liveTimer());
  /* The screen stays on while the clock runs, and may sleep again once it's paused or done. */
  keepAwake(T.running);
}

/**
 * The lock-screen timer (Android, LiveTimer.kt): what it should show now, or null to take it away. Shown while a
 * session or break is under way (running or paused), never when idle. The phone itself counts the seconds, so
 * this only changes when the timer starts, pauses, finishes or skips.
 */
export function liveTimer(): LiveTimer | null {
  const active = T.running || T.began || T.mode !== 'focus';
  if (!S.lock.on || !active) return null;
  const h = S.habits.find((x) => x.id === S.link);
  const brk = T.mode !== 'focus';
  const name = brk ? (T.mode === 'long' ? 'Long break' : 'Break') : S.lock.private ? 'Focus' : (h?.name ?? 'Focus');
  const rem = Math.round(remaining());
  const flow = countsUp();
  return {
    on: T.running && endAt !== null,
    brk,
    title: name,
    endAt: !flow && T.running ? endAt : null,
    since: flow && T.running ? Date.now() - Math.max(0, total() - rem) * 1000 : null,
    left: rem,
    next: brk && !S.lock.private ? (h?.name ?? '') : '',
    chip: S.lock.chip,
    look: companionOf(S.look).id
  };
}

function notifyAtEnd(): void {
  /* Flowtime ends when the person says so, so there is nothing to announce ahead of time. */
  if (endAt === null || T.fast || countsUp()) return;
  armed = true;
  if (T.mode === 'focus') scheduleEnd(endAt, 'Focus session done', 'Nice work. Your break has started.');
  else scheduleEnd(endAt, 'Break is over', 'Ready for the next one?');
}

function startCounting(from = Date.now()): void {
  endAt = from + (T.left * 1000) / speed();
  T.began = true;
  notifyAtEnd();
  persist();
}

function stopCounting(): void {
  T.left = remaining();
  endAt = null;
  cancelEnd();
  persist();
}

export function setMode(m: Mode): void {
  T.mode = m;
  T.left = total();
  T.running = false;
  T.began = false;
  T.mood = null;
  endAt = null;
  cancelEnd();
  persist();
}

function chime(): void {
  if (!S.chime) return;
  buzz();
  playChime(S.sound.chime);
}

/** The companion makes their sound for this moment, if companion sounds are on. After a chime they wait for it to ring out. */
function say(line: Phrase, afterChime = false): void {
  if (!S.sound.voice) return;
  const m = line === 'done' && T.done.week ? 'weekGoal' : PHRASE_MOMENT[line];
  speakMoment(activeLook(), m, afterChime && S.chime ? 1.5 : 0);
}
/** The moment each of the timer's sounds belongs to (see MOMENT_PHRASE in mine.svelte.ts). */
const PHRASE_MOMENT = { start: 'focus', done: 'done', back: 'back', flip: 'waitFlip', hello: 'ready' } as const;

/** The background sound plays only while a focus session is actually counting. */
function syncAmbient(): void {
  const want = endAt !== null && T.mode === 'focus' ? S.sound.ambient : '';
  /* An added sound waits until its file has been read in; this runs every second, so it starts as soon as it is there. */
  const file = soundFile(want);
  if (want && (file || !MINE_ID.test(want))) startAmbient(want, S.sound.volume, file);
  else if (ambientPlaying()) stopAmbient();
}

/**
 * A focus session of `mins` minutes that ended at `at`, as the parts on each day: one part, or two when it ran past
 * midnight (the first ends a moment before midnight). Parts are whole minutes, at least 1 each.
 */
export function splitAtMidnight(at: number, mins: number): { at: number; m: number }[] {
  const end = new Date(at);
  const midnight = new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime();
  const start = at - mins * 60_000;
  if (start >= midnight || mins < 2) return [{ at, m: mins }];
  const before = Math.min(mins - 1, Math.max(1, Math.round((midnight - start) / 60_000)));
  return [{ at: midnight - 1000, m: before }, { at, m: mins - before }];
}

/**
 * The stretch that was counting reached zero at time `at`. That may be right now, or a while ago if the
 * app was asleep, so everything is dated from `at` and not from the current time.
 */
function finish(at: number, mins = S.dur.focus): void {
  /* Only make noise if it just happened; a notification already covered a session that ended while away. */
  const live = Date.now() - at < 3000;
  if (T.mode !== 'focus') {
    setMode('focus');
    T.mood = 'back';
    if (live) {
      chime();
      say('back', true);
      if (away()) notifyNow('Break is over', 'Ready for the next one?');
    }
    return;
  }
  const td = day(new Date(at));
  /* The count toward the long break starts fresh each day, like sitting down for a new set of four. */
  if (S.lastBonus !== td) S.count = 0;
  S.lastBonus = td;
  /* Petals are the minutes focused. A saved total is left as it is; nothing is taken off for time already counted. */
  S.petals += mins;
  S.count++;
  const h = S.habits.find((x) => x.id === S.link);
  /* The task it was for, if one was picked (tasks.ts): saved on the session, so its minutes add up. */
  const task = pickedTask(S);
  /* Did this session meet the habit's goal for the week? The companion says so instead of the usual "done". */
  const weekBefore = h ? currentWeek(h).count : 0;
  /*
   * A session that ran past midnight is split there: the minutes before it count on the day it started, the rest
   * on the new day, each part as a session of its own (so both days' charts, ticks and Misc are right).
   */
  const parts = splitAtMidnight(at, mins);
  let ticked = false;
  for (const p of parts) {
    const k = day(new Date(p.at));
    if (!S.log[k]) S.log[k] = { min: 0, n: 0 };
    S.log[k].min += p.m;
    S.log[k].n++;
    /* No habit picked: the session still lands on a calendar, under Misc. */
    if (h) {
      const t = creditSession(h, k, p.m);
      if (k === td) ticked = t;
    }
    else S.misc[k] = (S.misc[k] || 0) + 1;
    /* Kept so the habit page can list each session with its time. */
    if (p.m > 0) S.sessions.push({ id: newSessionId(p.at), h: h ? h.id : '', at: p.at, m: p.m, added: false, ...(task ? { t: task.id } : {}) });
  }
  if (parts.length > 1) S.sessions.sort((a, b) => a.at - b.at);
  const week = !!h && weekBefore < (h.goal || 7) && currentWeek(h).count >= (h.goal || 7);
  if (S.sessions.length > KEEP_SESSIONS) S.sessions = prune(S.sessions);
  const auto = S.style === 'pomodoro';
  if (auto) {
    /* The break starts on its own: fixed break schedules beat "I'll stop when I feel like it". */
    T.mode = S.count % 4 === 0 ? 'long' : 'short';
    T.left = total();
    T.running = true;
  } else {
    /* The other styles stop here and offer a break; Flowtime sizes it to the time worked. */
    endAt = null;
    cancelEnd();
    T.offer = flowing() ? breakFor(mins) : S.breakMin;
    T.up = false;
    S.dur.focus = focusLength();
    T.left = total();
    T.running = false;
  }
  T.began = false;
  T.mood = 'done';
  T.done = { earned: mins, bonus: 0, habit: h ? h.name : '', toGo: h && !ticked ? minutesOn(h, td) + ' of ' + h.mins + ' min' : '', auto, week, mins };
  T.recallFor = h ? h.name : 'Misc';
  T.recallId = h ? h.id : '';
  T.recallAt = at;
  T.recallMin = mins;
  T.recallOpen = true;
  if (auto) startCounting(at);
  else persist();
  if (live) {
    chime();
    say('done', true);
    if (away()) notifyNow('Focus session done', 'Nice work. Your break has started.');
  }
}

/** True when the app is not the window being looked at. The desktop app then says so with a notification. */
const away = (): boolean => document.hidden || !document.hasFocus();

/** What the title bar, taskbar and browser tab show: the time left while a session is under way. */
export function titleText(): string {
  if (!T.running && !T.began) return 'Fuwa Focus';
  const what = T.mode === 'focus' ? 'Focus' : 'Break';
  return clockText(shown()) + ' ' + what + (endAt === null ? ' (paused)' : '') + ' · Fuwa Focus';
}

/** Main start / pause / resume control on the Timer screen. */
export function toggleActionLabel(plainMin: number): string {
  const idleFocus = T.mode === 'focus' && !T.running && !T.began;
  if (S.style === 'timer' && idleFocus) return `Start ${plainMin} min`;
  if (T.running) return 'Pause';
  if (T.left < total()) return 'Resume';
  return 'Start';
}

function tick(): void {
  syncDay();
  step();
  sampleApp(endAt !== null && T.mode === 'focus');
  setWindowTitle(titleText());
}

function step(): void {
  syncAmbient();
  /* Outside Pomodoro the session length follows the chosen habit, the day's progress and the settings, whenever nothing is under way. */
  if (S.style !== 'pomodoro' && T.mode === 'focus' && !T.running && !T.began) {
    const want = focusLength();
    if (want !== S.dur.focus) {
      const mood = T.mood;
      useDur(want, S.dur.short, S.dur.long);
      T.mood = mood;
    }
  }
  if (!T.running) return;
  const up = blocked();
  if (up && endAt !== null) stopCounting();
  else if (!up && endAt === null) startCounting();
  /* Catch up: after a long sleep both the session and its break may already be over. */
  while (T.running && endAt !== null && Date.now() >= endAt) finish(endAt);
  if (endAt !== null) T.left = remaining();
  /* Watching the last second on screen: the chime is enough, so call the notification off. */
  if (armed && endAt !== null && !document.hidden && endAt - Date.now() < 1200) {
    armed = false;
    cancelEnd();
  }
}

/** Start the clock loop and the tilt sensor, and pick up a session saved before the app closed. Call once on mount; returns the cleanup. */
/**
 * Put the clock back where it was saved (S.run). Called as soon as the saved data is in, before anything is
 * drawn, so the first picture is already the right one (not the default 25:00 for a moment).
 */
export function restoreRun(): void {
  T.mode = S.run.mode;
  T.up = !!S.run.up && S.style !== 'pomodoro';
  T.left = Math.min(S.run.left, total());
  T.running = S.run.running;
  endAt = S.run.running ? S.run.endAt : null;
  /* Paused sessions save endAt null but still have time left on the clock. */
  T.began = endAt !== null || (S.run.mode === 'focus' && S.run.left < total());
}

/** Starts the clock ticking, first putting it back where it was saved (the page has done that already, so it passes false). */
export function startTicker(restore = true): () => void {
  if (restore) restoreRun();
  tick();
  const id = setInterval(tick, 250);
  const onTilt = (e: DeviceOrientationEvent) => {
    if (e.beta == null) return;
    /* beta is near ±180° when the screen faces the table. */
    T.faceDown = Math.abs(e.beta) > 150;
  };
  /* Coming back to the app: bring the clock up to date at once instead of waiting for the next tick. */
  const onShow = () => {
    if (!document.hidden) tick();
  };
  window.addEventListener('deviceorientation', onTilt);
  document.addEventListener('visibilitychange', onShow);
  return () => {
    clearInterval(id);
    window.removeEventListener('deviceorientation', onTilt);
    document.removeEventListener('visibilitychange', onShow);
  };
}

export function toggle(): void {
  T.running = !T.running;
  T.mood = null;
  if (T.running && T.mode === 'focus') T.offer = 0;
  if (T.running) {
    if (T.mode === 'focus') T.recallOpen = false;
    /* Browsers only allow sound after a tap, so wake the audio context here. */
    wake();
    /* The companion pipes up at the start of a focus session, not on every resume. */
    const fresh = T.mode === 'focus' && T.left >= total() - 0.5;
    if (blocked()) {
      persist();
      if (fresh) say('flip');
    } else {
      startCounting();
      if (fresh) say('start');
    }
    /* First start asks for notification permission, then arms the end-of-session notification. */
    allowNotifications().then((ok) => ok && notifyAtEnd());
  } else stopCounting();
  syncAmbient();
}

/** Focus sessions still to finish before the next long break (1 = this one earns it). */
export const untilLongBreak = (): number => (S.lastBonus === day(new Date()) ? 4 - (S.count % 4) : 4);

export const reset = (): void => {
  T.offer = 0;
  if (T.up && T.mode === 'focus') {
    /* Back to the usual length for the next session. */
    T.up = false;
    S.dur.focus = focusLength();
  }
  setMode(T.mode);
};

/** Simple timer: start a session that counts up from zero instead of down from the set length. */
export function startCountUp(): void {
  if (S.style === 'pomodoro' || T.mode !== 'focus' || T.running || T.began) return;
  T.up = true;
  useDur(FLOW_CAP, S.dur.short, S.dur.long);
  toggle();
}

/* ---------- styles other than Pomodoro ---------- */

const clampMin = (v: number, max: number): number => Math.max(1, Math.min(max, Math.round(v) || 1));
/** Flowtime's break: about a fifth of the time worked, between 1 and 30 minutes. */
export const breakFor = (worked: number): number => clampMin(worked / 5, 30);

/** Minutes the next focus session runs for, under the chosen style. */
export function focusLength(): number {
  if (flowing()) return FLOW_CAP;
  if (S.style === 'timer') return S.plain;
  if (S.style === 'habit') {
    const h = S.habits.find((x) => x.id === S.link);
    if (!h || h.mins <= 0) return S.plain;
    const left = h.mins - minutesOn(h, day(new Date()));
    return clampMin(left > 0 ? left : h.mins, 180);
  }
  return S.dur.focus;
}

/** Change how sessions are timed. Only between sessions: Settings disables the choice while one is under way. */
export function setStyle(style: Style): void {
  S.style = style;
  T.up = false;
  T.offer = 0;
  if (style !== 'pomodoro') return useDur(focusLength(), S.breakMin, S.dur.long);
  /* Back to Pomodoro: put its rhythm's lengths back. */
  pickRhythm(S.rhythm === 'custom' && !S.timers.length ? 'classic' : S.rhythm);
}

export function setPlain(mins: number): void {
  const m = clampMin(mins, 180);
  if (m === S.plain) return;
  S.plain = m;
  save();
  /* Show the new length on the clock now, not at the next second's tick. */
  step();
}

/** Whole minutes on the clock in the current focus session. */
export const spentMinutes = (): number => (T.mode === 'focus' ? Math.floor((total() - remaining()) / 60) : 0);

/**
 * Outside Pomodoro: end the focus session now and count the whole minutes done. This is how a Flowtime session
 * ends, and how a timed one ends early without losing the work. Under a minute there is nothing to count.
 */
export function finishNow(): boolean {
  const mins = spentMinutes();
  if (S.style === 'pomodoro' || T.mode !== 'focus' || mins < 1) return false;
  finish(Date.now(), mins);
  syncAmbient();
  return true;
}

/** Outside Pomodoro: start a break now, of the length on offer or the usual one. A session under way is finished first. */
export function startBreak(): void {
  if (S.style === 'pomodoro') return skip();
  if (T.mode === 'focus' && (T.running || T.began)) finishNow();
  S.dur.short = clampMin(T.offer || S.breakMin, 60);
  T.offer = 0;
  T.recallOpen = T.recallOpen && T.mood === 'done';
  const mood = T.mood;
  setMode('short');
  T.mood = mood === 'done' ? 'done' : null;
  T.running = true;
  wake();
  startCounting();
  syncAmbient();
}

/** Skipping pays nothing and ticks nothing. A skipped-to break starts on its own, like an earned one. */
export function skip(): void {
  if (T.mode === 'focus') {
    setMode('short');
    T.running = true;
    startCounting();
  } else setMode('focus');
}

/** Dev only. Re-anchors the end time so changing speed mid-session keeps the seconds remaining. */
export function setFast(on: boolean): void {
  const wasCounting = endAt !== null;
  if (wasCounting) T.left = remaining();
  T.fast = on;
  if (wasCounting) startCounting();
}

function useDur(f: number, s: number, l: number): void {
  S.dur = { focus: f, short: s, long: l };
  save();
  if (!T.running) setMode(T.mode);
}

export function pickRhythm(r: 'classic' | 'gentle' | 'custom'): void {
  S.rhythm = r;
  if (r !== 'custom') return useDur(...RHYTHMS[r]);
  const t = S.timers.find((x) => x.id === S.timerId) ?? S.timers[0];
  if (t) pickTimer(t);
  else save();
}

export function pickTimer(t: SavedTimer): void {
  S.timerId = t.id;
  useDur(t.f, t.s, t.l);
}

export function addTimer(name: string, f: number, s: number, l: number): void {
  const clamp = (v: number, max: number) => Math.max(1, Math.min(max, Math.round(v) || 1));
  const t: SavedTimer = { id: 't' + Date.now(), name: name.trim() || clamp(f, 180) + ' minute focus', f: clamp(f, 180), s: clamp(s, 60), l: clamp(l, 90) };
  S.timers.push(t);
  pickTimer(t);
}

export function deleteTimer(id: string): void {
  S.timers = S.timers.filter((x) => x.id !== id);
  if (S.timerId === id) {
    const n = S.timers[0];
    S.timerId = n ? n.id : '';
    if (n) pickTimer(n);
  }
  save();
}

/** Keep what was written after a session as a note in the notebook (a question, if ticked). */
export function saveRecall(text: string, media: NoteMedia[] = []): void {
  const v = text.trim();
  if (v || media.length) {
    S.notes.push(newNote(v, { h: T.recallId, hn: T.recallId ? T.recallFor : '', s: T.recallAt, m: T.recallMin, media }));
    if (S.notes.length > KEEP_NOTES) S.notes = S.notes.slice(-KEEP_NOTES);
    save();
  }
  T.recallOpen = false;
}
