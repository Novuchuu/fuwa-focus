import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { S } from '$lib/store.svelte';
import { clock } from '$lib/clock.svelte';
import { T, pickRhythm, reset, restoreRun, setMode, skip, startTicker, setPlain, titleText, toggle, toggleActionLabel, total, untilLongBreak, finishNow, focusLength, setStyle, shown, startBreak, saveRecall, startCountUp } from '$lib/timer.svelte';

/*
 * The clock is an end time, so "the phone slept for N minutes" is simulated by jumping the system clock and
 * then letting one tick run, exactly what happens when Android wakes the page up.
 */
const MIN = 60_000;
let stop: () => void;

function sleep(minutes: number) {
  vi.setSystemTime(Date.now() + minutes * MIN);
  vi.advanceTimersByTime(300);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 10, 11, 9, 0, 0));
  S.habits = [{ id: 'h1', name: 'Read', color: 'sage', goal: 3, mins: 0, days: {}, min: {}, look: '', arch: 0, hide: 0, ch: [] }];
  S.link = 'h1';
  S.tasks = [];
  S.task = '';
  S.petals = 0;
  S.count = 0;
  S.log = {};
  S.misc = {};
  S.sessions = [];
  S.lastBonus = '';
  S.flip = false;
  S.chime = false;
  S.run = { mode: 'focus', left: 25 * 60, endAt: null, running: false };
  S.style = 'pomodoro';
  S.plain = 30;
  S.breakMin = 5;
  T.offer = 0;
  pickRhythm('classic');
  setMode('focus');
  T.faceDown = false;
  T.fast = false;
  stop = startTicker();
});
afterEach(() => {
  stop();
  vi.useRealTimers();
});

describe('timer', () => {
  it('counts down by the clock, even across a long gap', () => {
    toggle();
    sleep(10);
    expect(T.mode).toBe('focus');
    expect(Math.round(T.left)).toBe(15 * 60);
  });

  it('credits a session that ended while asleep and starts the break from that moment', () => {
    toggle();
    sleep(26);
    expect(T.mode).toBe('short');
    expect(T.running).toBe(true);
    expect(Math.round(T.left)).toBe(4 * 60);
    expect(S.petals).toBe(25); // one petal per focused minute, and no extra for showing up
    expect(S.log['2026-11-11']).toEqual({ min: 25, n: 1 });
    expect(S.habits[0].days['2026-11-11']).toBe(1);
    expect(T.recallOpen).toBe(true);
    /* Kept with the time it ended, not the time the app woke up. */
    expect(S.sessions).toEqual([{ id: expect.stringMatching(/^s[a-z0-9]+$/), h: 'h1', at: new Date(2026, 10, 11, 9, 25).getTime(), m: 25, added: false }]);
    /* A note written now goes in the notebook, tied to this habit and session, with its photos. */
    S.notes = [];
    saveRecall('  ?Why does my wrist hurt?  ', [{ id: 'nte:abcdefabcdef', k: 'p', s: 0 }]);
    expect(S.notes).toHaveLength(1);
    expect(S.notes[0]).toMatchObject({ t: '?Why does my wrist hurt?', h: 'h1', media: [{ id: 'nte:abcdefabcdef' }], s: new Date(2026, 10, 11, 9, 25).getTime(), m: 25 });
    expect(T.recallOpen).toBe(false);
    saveRecall('   ');
    expect(S.notes).toHaveLength(1);
  });

  it('ends the break too if the gap covers it, then waits for the user', () => {
    toggle();
    sleep(45);
    expect(T.mode).toBe('focus');
    expect(T.running).toBe(false);
    expect(T.left).toBe(25 * 60);
    expect(S.log['2026-11-11'].n).toBe(1);
  });

  it('earns petals only for the minutes, including a second session the same day', () => {
    toggle();
    sleep(31);
    toggle();
    sleep(26);
    expect(S.petals).toBe(25 + 25);
  });

  it('makes every fourth break a long one', () => {
    for (let i = 0; i < 4; i++) {
      toggle();
      sleep(25.1);
      if (i < 3) {
        expect(T.mode).toBe('short');
        sleep(5);
      }
    }
    expect(T.mode).toBe('long');
  });

  it('files a session with no habit under Misc', () => {
    S.link = '';
    toggle();
    sleep(26);
    expect(S.misc['2026-11-11']).toBe(1);
    expect(S.habits[0].days).toEqual({});
    expect(S.sessions.map((x) => [x.h, x.m])).toEqual([['', 25]]);
  });

  it('a session for a task counts for its habit and is saved with the task', () => {
    S.tasks = [{ id: 't1', name: 'Lab 4', h: 'h1', at: 1, done: 0 }];
    S.task = 't1';
    toggle();
    sleep(26);
    expect(S.habits[0].days).toEqual({ '2026-11-11': 1 });
    expect(S.sessions.map((x) => [x.h, x.t, x.m])).toEqual([['h1', 't1', 25]]);
  });

  it('a picked task stops counting once another habit is linked', () => {
    S.tasks = [{ id: 't1', name: 'Lab 4', h: '', at: 1, done: 0 }];
    S.task = 't1';
    toggle();
    sleep(26);
    expect(S.sessions[0].t).toBeUndefined();
  });

  it('pausing keeps the time left, and reset restores it', () => {
    toggle();
    sleep(3);
    toggle();
    sleep(20);
    expect(Math.round(T.left)).toBe(22 * 60);
    reset();
    expect(T.left).toBe(25 * 60);
  });

  it('skipping earns nothing', () => {
    skip();
    expect(T.mode).toBe('short');
    expect(T.running).toBe(true);
    skip();
    expect(T.mode).toBe('focus');
    expect(S.petals).toBe(0);
    expect(S.log).toEqual({});
  });

  it('flip to focus: the clock only runs face down and pauses when lifted', () => {
    S.flip = true;
    toggle();
    sleep(5);
    expect(T.left).toBe(25 * 60);
    T.faceDown = true;
    vi.advanceTimersByTime(300);
    sleep(5);
    expect(Math.round(T.left / 60)).toBe(20);
    T.faceDown = false;
    vi.advanceTimersByTime(300);
    sleep(5);
    expect(Math.round(T.left / 60)).toBe(20);
  });

  it('flip to focus does not hold up breaks', () => {
    S.flip = true;
    skip();
    sleep(2);
    expect(Math.round(T.left)).toBe(3 * 60);
  });

  it('picks a running session back up after the app was closed', () => {
    toggle();
    sleep(5);
    stop();
    vi.setSystemTime(Date.now() + 5 * MIN);
    stop = startTicker();
    expect(T.running).toBe(true);
    expect(Math.round(T.left / 60)).toBe(15);
  });

  it('credits a session that ended while the app was closed', () => {
    toggle();
    sleep(5);
    stop();
    vi.setSystemTime(Date.now() + 60 * MIN);
    stop = startTicker();
    expect(S.log['2026-11-11']).toEqual({ min: 25, n: 1 });
    expect(T.mode).toBe('focus');
    expect(T.running).toBe(false);
  });

  it('restores an idle saved run as idle when began is false', () => {
    setStyle('timer');
    S.run = { mode: 'focus', left: 25 * 60, endAt: null, running: false, began: false };
    setPlain(45);
    restoreRun();
    expect(T.began).toBe(false);
    expect(finishNow()).toBe(false);
    expect(toggleActionLabel(S.plain)).toBe('Start 45 min');
  });

  it('restores a paused simple-timer session so the main control can say Resume', () => {
    setStyle('timer');
    toggle();
    sleep(5);
    toggle();
    expect(T.running).toBe(false);
    expect(T.began).toBe(true);
    expect(T.left).toBeLessThan(total());
    stop();
    restoreRun();
    expect(T.began).toBe(true);
    expect(T.left).toBeLessThan(total());
    expect(toggleActionLabel(S.plain)).toBe('Resume');
  });

  it('shows the time left in the window title while a session is under way', () => {
    expect(titleText()).toBe('Fuwa Focus');
    toggle();
    sleep(5);
    expect(titleText()).toBe('20:00 Focus · Fuwa Focus');
    expect(document.title).toBe('20:00 Focus · Fuwa Focus');
    toggle();
    expect(titleText()).toBe('20:00 Focus (paused) · Fuwa Focus');
    reset();
    expect(titleText()).toBe('Fuwa Focus');
  });

  it('moves on to the next day at midnight while the app stays open', () => {
    expect(clock.day).toBe('2026-11-11');
    sleep(16 * 60);
    expect(clock.day).toBe('2026-11-12');
  });

  it('a habit with a minute target is ticked only once the minutes are in', () => {
    S.habits[0].mins = 40;
    toggle();
    sleep(25);
    expect(S.habits[0].min['2026-11-11']).toBe(25);
    expect(S.habits[0].days['2026-11-11']).toBeUndefined();
    expect(T.done.toGo).toBe('25 of 40 min');
    sleep(5);
    expect(T.mode).toBe('focus');
    toggle();
    sleep(25);
    expect(S.habits[0].min['2026-11-11']).toBe(50);
    expect(S.habits[0].days['2026-11-11']).toBe(1);
    expect(T.done.toGo).toBe('');
  });

  it('counts toward the long break from scratch each day', () => {
    expect(untilLongBreak()).toBe(4);
    for (let i = 0; i < 3; i++) {
      toggle();
      sleep(25);
      sleep(5);
    }
    expect(untilLongBreak()).toBe(1);
    sleep(20 * 60);
    expect(untilLongBreak()).toBe(4);
    toggle();
    sleep(25);
    expect(T.mode).toBe('short');
    expect(untilLongBreak()).toBe(3);
  });
});

describe('other ways to time a session', () => {
  it('simple timer: one session of the chosen length, then a break only if asked for', () => {
    setStyle('timer');
    expect(Math.round(T.left)).toBe(30 * 60);
    toggle();
    sleep(30);
    expect(S.log['2026-11-11']).toEqual({ min: 30, n: 1 });
    expect(T.mode).toBe('focus');
    expect(T.running).toBe(false);
    expect(T.offer).toBe(5);
    startBreak();
    expect(T.mode).toBe('short');
    expect(T.running).toBe(true);
    expect(Math.round(T.left)).toBe(5 * 60);
    sleep(5);
    expect(T.mode).toBe('focus');
    expect(T.running).toBe(false);
  });

  it('finishing early counts the minutes done', () => {
    setStyle('timer');
    toggle();
    sleep(0.5);
    expect(finishNow()).toBe(false);
    sleep(11.5);
    expect(finishNow()).toBe(true);
    expect(S.log['2026-11-11']).toEqual({ min: 12, n: 1 });
    expect(S.habits[0].min['2026-11-11']).toBe(12);
    expect(S.sessions.map((x) => x.m)).toEqual([12]);
    expect(T.running).toBe(false);
    expect(Math.round(T.left)).toBe(30 * 60);
  });

  it('habit length: the timer takes what the habit still needs today', () => {
    S.habits[0].mins = 40;
    setStyle('habit');
    expect(focusLength()).toBe(40);
    toggle();
    sleep(15);
    finishNow();
    expect(focusLength()).toBe(25);
    sleep(0.1);
    expect(Math.round(T.left)).toBe(25 * 60);
    toggle();
    sleep(25);
    expect(S.habits[0].days['2026-11-11']).toBe(1);
    expect(focusLength()).toBe(40);
    S.link = '';
    expect(focusLength()).toBe(30);
  });

  it('counting up: ends when told, and sizes the break to the work (what Flowtime used to do)', () => {
    setStyle('timer');
    startCountUp();
    sleep(42);
    expect(shown()).toBe(42 * 60);
    expect(titleText()).toBe('42:00 Focus · Fuwa Focus');
    finishNow();
    expect(S.log['2026-11-11']).toEqual({ min: 42, n: 1 });
    expect(T.offer).toBe(8);
    expect(shown()).toBe(30 * 60);
    startBreak();
    expect(Math.round(T.left)).toBe(8 * 60);
  });

  it('simple timer: Count up runs one session with no end, then goes back to the set length', () => {
    setStyle('timer');
    expect(focusLength()).toBe(30);
    startCountUp();
    expect(T.running).toBe(true);
    sleep(50);
    expect(shown()).toBe(50 * 60);
    expect(T.mode).toBe('focus');
    expect(S.run.up).toBe(true);
    finishNow();
    expect(S.log['2026-11-11']).toEqual({ min: 50, n: 1 });
    expect(T.offer).toBe(10);
    expect(T.up).toBe(false);
    expect(focusLength()).toBe(30);
    expect(shown()).toBe(30 * 60);
  });

  it('simple timer: a count-up session survives the app closing, and Reset goes back to the set length', () => {
    setStyle('timer');
    startCountUp();
    sleep(5);
    stop();
    T.up = false;
    stop = startTicker();
    expect(T.up).toBe(true);
    sleep(5);
    expect(shown()).toBe(10 * 60);
    toggle();
    reset();
    expect(T.up).toBe(false);
    expect(shown()).toBe(30 * 60);
  });

  it('asking for a break mid-session finishes the session first', () => {
    setStyle('timer');
    toggle();
    sleep(10);
    startBreak();
    expect(S.log['2026-11-11']).toEqual({ min: 10, n: 1 });
    expect(T.mode).toBe('short');
  });

  it('going back to Pomodoro restores its rhythm and automatic break', () => {
    setStyle('timer');
    setStyle('pomodoro');
    expect(S.dur).toEqual({ focus: 25, short: 5, long: 15 });
    toggle();
    sleep(25);
    expect(T.mode).toBe('short');
    expect(T.running).toBe(true);
  });
});
