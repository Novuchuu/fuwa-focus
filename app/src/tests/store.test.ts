import { afterEach, describe, expect, it, vi } from 'vitest';
import { S, exportBackup, parseBackup, pausePersist, restoreBackup, sanitize, saveNow } from '$lib/store.svelte';
import { addAppTime, topApps } from '$lib/apps';

describe('sanitize: saved data is treated as untrusted', () => {
  it('turns the dropped flip calendar look back into the paper slip', () => {
    expect(sanitize({ face: 'calendar' }).face).toBe('slip');
    expect(sanitize({ face: 'ribbon' }).face).toBe('ribbon');
  });
  it('returns safe defaults for junk', () => {
    for (const junk of [null, 42, 'x', [], { habits: 'nope' }]) {
      const s = sanitize(junk);
      expect(s.habits).toEqual([]);
      expect(s.petals).toBe(0);
      expect(s.dur).toEqual({ focus: 25, short: 5, long: 15 });
      expect(s.skin).toBe('bouquet');
      expect(s.mine).toEqual({ companions: [], sounds: [], themes: [] });
    }
  });

  it('clamps numbers, trims text and drops unknown values', () => {
    const s = sanitize({
      petals: -5,
      dur: { focus: 9999, short: 'a', long: 0 },
      skin: 'not-a-theme',
      view: 'weird',
      rhythm: 'custom',
      remind: { on: true, time: '25:99' },
      sound: { chime: 'loud', ambient: 'thunder', owned: [], volume: 400 },
      habits: [{ id: 'a', name: 'x'.repeat(100), goal: 99, days: { '2026-11-10': 3, nope: 5, '2026-11-09': 'x' } }]
    });
    expect(s.petals).toBe(0);
    expect(s.dur).toEqual({ focus: 180, short: 5, long: 1 });
    expect(s.skin).toBe('bouquet');
    expect(s.view).toBe('cal');
    expect(s.remind).toEqual({ on: true, time: '18:00' });
    expect(s.sound).toEqual({ chime: 'bell', ambient: '', volume: 100, voice: true, voiceVol: 80, quiet: false });
    expect(s.habits[0].name).toHaveLength(40);
    expect(s.habits[0].goal).toBe(7);
    expect(s.habits[0].days).toEqual({ '2026-11-10': 3 });
  });

  it('gives every habit and timer a unique id', () => {
    const s = sanitize({
      habits: [{ id: 'h1', name: 'a' }, { id: 'h1', name: 'b' }, { name: 'c' }],
      timers: [{ id: 't', name: 'a', f: 1, s: 1, l: 1 }, { id: 't', name: 'b', f: 1, s: 1, l: 1 }]
    });
    expect(new Set(s.habits.map((h) => h.id)).size).toBe(3);
    expect(new Set(s.timers.map((t) => t.id)).size).toBe(2);
  });

  it('keeps script-like text as plain text and ignores __proto__', () => {
    const s = sanitize(JSON.parse('{"habits":[{"id":"a","name":"<img onerror=x>"}],"__proto__":{"polluted":1}}'));
    expect(s.habits[0].name).toBe('<img onerror=x>');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('only wears a companion that exists', () => {
    expect(sanitize({ look: 'study' }).look).toBe('study');
    expect(sanitize({ look: '../x' }).look).toBe('default');
    expect(sanitize({ look: 'u-gone12' }).look).toBe('default');
  });

  it('skips the first-run question for anyone who already has habits', () => {
    expect(sanitize({ habits: [{ id: 'a', name: 'Read' }] }).onboarded).toBe(true);
    expect(sanitize({}).onboarded).toBe(false);
  });
});

describe('backup and restore', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not persist while media is still being restored', () => {
    vi.useFakeTimers();
    const set = vi.spyOn(Storage.prototype, 'setItem');
    const { end, mediaReady } = pausePersist();
    restoreBackup(sanitize({ habits: [{ id: 'h1', name: 'Read', color: 'sage', goal: 3, mins: 0, days: {}, min: {}, look: '', arch: 0, hide: 0, ch: [] }] }));
    vi.advanceTimersByTime(500);
    expect(set).not.toHaveBeenCalled();
    mediaReady();
    end();
    vi.useRealTimers();
    set.mockRestore();
  });

  it('saveNow waits until the media hold ends', async () => {
    const set = vi.spyOn(Storage.prototype, 'setItem');
    const { end, mediaReady } = pausePersist();
    restoreBackup(sanitize({ petals: 3 }));
    expect(await saveNow()).toBe(false);
    expect(set).not.toHaveBeenCalled();
    mediaReady();
    await saveNow();
    expect(set).toHaveBeenCalled();
    set.mockRestore();
    end();
  });

  it('overlapping restore media holds stack', async () => {
    const set = vi.spyOn(Storage.prototype, 'setItem');
    const a = pausePersist();
    const b = pausePersist();
    a.mediaReady();
    expect(await saveNow()).toBe(false);
    b.mediaReady();
    await saveNow();
    expect(set).toHaveBeenCalled();
    a.end();
    b.end();
    set.mockRestore();
  });

  it('round-trips the data and leaves the live timer out', () => {
    S.habits = [{ id: 'h1', name: 'Read', color: 'sage', goal: 3, mins: 0, days: { '2026-11-10': 1 }, min: {}, look: '', arch: 0, hide: 0, ch: [] }];
    S.petals = 77;
    const text = exportBackup();
    expect(JSON.parse(text).data.run).toBeUndefined();

    S.habits = [];
    S.petals = 0;
    const parsed = parseBackup(text);
    expect(parsed).not.toBeNull();
    restoreBackup(parsed!);
    expect(S.petals).toBe(77);
    expect(S.habits[0].name).toBe('Read');
    expect(S.onboarded).toBe(true);
  });

  it('rejects text that is not a backup', () => {
    expect(parseBackup('hello')).toBeNull();
    expect(parseBackup('{"habits":[]}')).toBeNull();
    expect(parseBackup('{"app":"other","data":{}}')).toBeNull();
    expect(parseBackup('x'.repeat(2_100_000))).toBeNull();
  });
});

describe('desktop settings', () => {
  it('keep-on-top is off unless it was saved as true', () => {
    expect(sanitize({}).onTop).toBe(false);
    expect(sanitize({ onTop: 'yes' }).onTop).toBe(false);
    expect(sanitize({ onTop: true }).onTop).toBe(true);
  });
});

describe('habit minute targets', () => {
  it('older habits load with no minute target, and bad values are cleaned', () => {
    const s = sanitize({ habits: [{ id: 'a', name: 'Old', goal: 3, days: {} }, { id: 'b', name: 'New', goal: 3, mins: 9999, min: { '2026-11-10': 5000, junk: 3 } }] });
    expect(s.habits[0].mins).toBe(0);
    expect(s.habits[0].min).toEqual({});
    expect(s.habits[1].mins).toBe(600);
    expect(s.habits[1].min).toEqual({ '2026-11-10': 1440 });
  });
});

describe('apps used while focusing', () => {
  it('is off by default and the saved record is cleaned', () => {
    const s = sanitize({ apps: { '2026-11-16': { chrome: 120.4, '': 5, bad: 'x', huge: 9e9 }, nope: { a: 1 }, '2026-11-15': 'x' } });
    expect(s.track).toBe(false);
    expect(s.apps).toEqual({ '2026-11-16': { chrome: 120, huge: 86400 } });
  });

  it('adds time per program and ranks the week', () => {
    const log = {};
    addAppTime(log, '2026-11-16', 'chrome', 300);
    addAppTime(log, '2026-11-16', 'Code', 600);
    addAppTime(log, '2026-11-17', 'chrome', 400);
    addAppTime(log, '2026-11-17', '  ', 400);
    expect(topApps(log, ['2026-11-16', '2026-11-17'])).toEqual([{ name: 'chrome', secs: 700 }, { name: 'Code', secs: 600 }]);
  });
});

describe('free to use', () => {
  it('lets any real theme, companion or sound be used, and keeps petals just to collect', () => {
    const s = sanitize({ skin: 'everscape', look: 'mochi', sound: { ambient: 'rain' }, petals: 12, owned: [], looks: [] });
    /* A dark theme saved before dark mode existed becomes the dark theme, with Dark mode on, so the app looks the same. */
    expect(s.skinDark).toBe('everscape');
    expect(s.dark).toBe('dark');
    expect(s.skin).toBe('bouquet');
    expect(s.look).toBe('mochi');
    expect(s.sound.ambient).toBe('rain');
    expect(s.petals).toBe(12);
    expect(s).not.toHaveProperty('owned');
    expect(s).not.toHaveProperty('looks');
    expect(sanitize({ skin: 'made-up', sound: { ambient: 'made-up' } })).toMatchObject({ skin: 'bouquet', sound: { ambient: '' } });
  });
});

describe('companions and sounds made on this device', () => {
  const mine = {
    companions: [
      {
        id: 'u-abc123',
        name: '  Kiri  ',
        desc: 'x'.repeat(200),
        sound: { kind: 'boom', base: 99999, len: -1, step: 'x' },
        lines: { ready: ['Hi!', '', 'y'.repeat(100), 'four', 'five'], focus: 'not a list', nonsense: ['x'], __proto__: ['p'] },
        pics: ['open', 'joy', 'open', '../../etc', 'full'],
        voice: ['hello', 'scream']
      },
      { id: 'u-abc123', name: 'same id twice' },
      { id: '../evil', name: 'bad id' },
      { id: 'u-x', name: 'too short' }
    ],
    sounds: [{ id: 'u-rain01', name: '' }, { id: 'snd:../x', name: 'bad' }, { id: 'u-rain01', name: 'again' }]
  };

  it('keeps only well-formed entries and cleans every field', () => {
    const s = sanitize({ mine, look: 'u-abc123', sound: { ambient: 'u-rain01' } });
    expect(s.mine.companions).toHaveLength(1);
    const c = s.mine.companions[0];
    expect(c.name).toBe('Kiri');
    expect(c.desc).toHaveLength(80);
    expect(c.sound).toEqual({ kind: 'pluck', base: 1760, len: 0.06, step: 0.13 });
    expect(c.lines).toEqual({ ready: ['Hi!', 'y'.repeat(80), 'four', 'five'] });
    expect(c).toMatchObject({ moments: {}, order: 'turns', clipSecs: {}, outfits: [] });
    expect(c.pics).toEqual(['open', 'joy', 'full']);
    expect(c.voice).toEqual(['hello']);
    expect(s.mine.sounds).toEqual([{ id: 'u-rain01', name: 'My sound' }]);
    expect(s.look).toBe('u-abc123');
    expect(s.sound.ambient).toBe('u-rain01');
  });

  it('falls back when what was chosen has been deleted', () => {
    const s = sanitize({ look: 'u-abc123', sound: { ambient: 'u-rain01' } });
    expect(s.look).toBe('default');
    expect(s.sound.ambient).toBe('');
  });

  it('survives a backup round trip', () => {
    const before = sanitize({ mine, look: 'u-abc123' });
    Object.assign(S, before);
    const back = parseBackup(exportBackup());
    expect(back?.mine).toEqual(before.mine);
    expect(back?.look).toBe('u-abc123');
  });
});

describe('companion choices', () => {
  it('keeps only real moments, pictures and sounds in Advanced, and real outfits', () => {
    const s = sanitize({
      mine: {
        companions: [
          {
            id: 'u-kiri01',
            name: 'Kiri',
            pics: ['open'],
            moments: { done: { pic: 'cheer', sound: 'start' }, focus: { sound: 'silent' }, ready: { pic: '../x', sound: 'scream' }, nope: { pic: 'open' } },
            order: 'random',
            clipSecs: { done: 3.5, start: -4, scream: 2 },
            outfits: [{ id: 'u-glass1', name: 'Glasses', pics: ['open', 'cheer', 'joy'] }, { id: 'u-kiri01', name: 'clash' }, { id: 'bad', name: 'x' }]
          }
        ],
        sounds: []
      },
      habits: [{ id: 'h1', name: 'Piano', look: 'u-glass1' }, { id: 'h2', name: 'Read', look: 'u-gone99' }, { id: 'h3', name: 'Run', look: 'mochi' }],
      look: 'u-glass1'
    });
    const c = s.mine.companions[0];
    expect(c.moments).toEqual({ done: { pic: 'cheer', sound: 'start' }, focus: { sound: 'silent' } });
    expect(c.order).toBe('random');
    expect(c.clipSecs).toEqual({ done: 3.5, start: 0 });
    expect(c.outfits).toEqual([{ id: 'u-glass1', name: 'Glasses', pics: ['open', 'joy'] }]);
    expect(s.habits.map((h) => h.look)).toEqual(['u-glass1', '', 'mochi']);
    expect(s.look).toBe('u-glass1');
  });

  it('keeps the name companions use and the companion volume in range', () => {
    expect(sanitize({ you: '  Ama  ', sound: { voiceVol: 300, quiet: true } })).toMatchObject({ you: 'Ama', sound: { voiceVol: 100, quiet: true } });
    expect(sanitize({ you: 42 }).you).toBe('');
  });
});

describe('timer style', () => {
  it('defaults to the Timer and cleans odd values', () => {
    expect(sanitize({})).toMatchObject({ style: 'timer', plain: 30, breakMin: 5 });
    expect(sanitize({ style: 'pomodoro' }).style).toBe('pomodoro');
    expect(sanitize({ style: 'flow', plain: 999, breakMin: 0 })).toMatchObject({ style: 'timer', plain: 180, breakMin: 1 });
    expect(sanitize({ style: 'nonsense' }).style).toBe('timer');
  });
});

describe('saving in batches', () => {
  it('writes once after a burst of changes, and at once when flushed', async () => {
    const { vi } = await import('vitest');
    const { save, flushSave } = await import('$lib/store.svelte');
    vi.useFakeTimers();
    const spy = vi.spyOn(Storage.prototype, 'setItem');
    spy.mockClear();
    for (let i = 0; i < 20; i++) save();
    expect(spy.mock.calls.filter(([k]) => k === 'fuwa-focus-v1')).toHaveLength(0);
    vi.advanceTimersByTime(300);
    expect(spy.mock.calls.filter(([k]) => k === 'fuwa-focus-v1')).toHaveLength(1);
    spy.mockClear();
    save();
    flushSave();
    expect(spy.mock.calls.filter(([k]) => k === 'fuwa-focus-v1')).toHaveLength(1);
    flushSave();
    expect(spy.mock.calls.filter(([k]) => k === 'fuwa-focus-v1')).toHaveLength(1);
    spy.mockRestore();
    vi.useRealTimers();
  });
});

describe('warning before storage runs out', () => {
  it('warns while there is still room: under 300 MB free, under 5× the data, or data near the file limit', async () => {
    const { lowOnRoom } = await import('$lib/store.svelte');
    const MB = 1_000_000;
    expect(lowOnRoom(2000 * MB, 2 * MB)).toBe(false);
    expect(lowOnRoom(299 * MB, 2 * MB)).toBe(true);
    expect(lowOnRoom(400 * MB, 90 * MB)).toBe(true);
    expect(lowOnRoom(null, 2 * MB)).toBe(false);
    expect(lowOnRoom(null, 52 * MB)).toBe(true);
  });
});
