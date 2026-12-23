import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppState, Habit, Session } from '$lib/types';

/* A pretend PC on the other end of the native sync commands. */
const pc = vi.hoisted(() => ({
  data: '',
  base: null as string | null,
  sent: [] as string[],
  finished: [] as { merged: string; wanted: string[] }[],
  failSend: false,
  version: false,
  order: [] as string[],
  during: () => {},
  handlers: {} as Record<string, (p: unknown) => unknown>,
  replies: [] as [string, string][]
}));

const away = vi.hoisted(() => ({
  on: false,
  collect: [] as { id: string; data: string }[],
  published: [] as string[]
}));

vi.mock('../../../../fuwa-core/src/native', async (orig) => {
  const real = await orig<typeof import('../../../../fuwa-core/src/native')>();
  return {
    ...real,
    canSync: () => true,
    syncAway: async () => ({ on: away.on, path: away.on ? '/tmp/fuwa-away' : '' }),
    syncAwayCollect: async () => away.collect,
    syncAwayPublish: async (data: string) => {
      away.published.push(data);
    }
  };
});

vi.mock('$lib/native', async (orig) => {
  const real = await orig<typeof import('$lib/native')>();
  return {
    ...real,
    canSync: () => true,
    onDesktopApp: () => false,
    syncPeers: async () => [{ id: 'abcd', name: 'Desk', last: 0, version: '0.2.0', format: 2, apk: false }],
    syncMe: async () => ({ version: '0.2.0', format: 2 }),
    syncOpen: async () => {
      pc.order.push('open');
      if (pc.version) throw new Error('VERSION 0.3.0 3 1');
      return { data: pc.data, base: pc.base };
    },
    syncSend: async (m: string) => {
      pc.order.push('send');
      if (pc.failSend) throw new Error('lost');
      pc.sent.push(m);
      pc.during();
    },
    syncFinish: async (merged: string, wanted: string[]) => {
      pc.order.push('finish');
      pc.finished.push({ merged, wanted });
      return 0;
    },
    syncCancel: () => pc.order.push('cancel'),
    syncReply: (what: string, answer: string) => pc.replies.push([what, answer]),
    syncSetName: () => {},
    onSyncEvent: async (name: string, f: (p: unknown) => unknown) => {
      pc.handlers[name] = f;
      return () => {};
    }
  };
});

const { S, sanitize, widgetSummary } = await import('$lib/store.svelte');
const { baselineFrom } = await import('$lib/stamps');
const { syncedPart } = await import('$lib/sync');
const { syncWith, startSyncHost, sync, firstSync, newerVersion, versionState, newestElsewhere, olderElsewhere, focusSync, catchUp } = await import('$lib/syncRun.svelte');
const { setMode, setStyle, startTicker, toggle } = await import('$lib/timer.svelte');

const habit = (id: string, extra: Partial<Habit> = {}): Habit =>
  ({ id, name: id, goal: 3, color: 'sage', mins: 0, days: {}, min: {}, look: '', arch: 0, hide: 0, ch: [], ...extra }) as Habit;
const pcState = (over: Partial<AppState>) => JSON.stringify(syncedPart({ ...sanitize({}), onboarded: true, ...over }));

beforeEach(() => {
  Object.assign(pc, { data: '', base: null, sent: [], finished: [], failSend: false, version: false, order: [], during: () => {}, handlers: {}, replies: [] });
  Object.assign(away, { on: false, collect: [], published: [] });
  Object.assign(S, sanitize({}), { onboarded: true });
  sync.busy = '';
});

afterEach(() => vi.useRealTimers());

describe('away folder', () => {
  it('publishes this device when the folder is on but collect finds no peers', async () => {
    away.on = true;
    await focusSync.awayFolderTick();
    expect(away.published).toHaveLength(1);
    expect(JSON.parse(away.published[0]).habits).toEqual([]);
  });

  it('still runs the away tick on catch-up when no background job is waiting', async () => {
    away.on = true;
    await catchUp();
    expect(away.published).toHaveLength(1);
  });

  it('schedules away publish after this device answers a sync', async () => {
    vi.useFakeTimers();
    away.on = true;
    await startSyncHost();
    S.habits = [habit('mine')];
    await pc.handlers.begin({ id: 'ph1' });
    await pc.handlers.merged({ id: 'ph1', data: pcState({ habits: [habit('mine'), habit('theirs')] }) });
    await pc.handlers.done({ id: 'ph1', ok: true, files: 0 });
    sync.busy = '';
    await vi.advanceTimersByTimeAsync(10_000);
    expect(away.published.length).toBeGreaterThanOrEqual(1);
  });
});

describe('answering a sync from another device', () => {
  it('keeps a change made here while the other device was merging', async () => {
    await startSyncHost();
    S.habits = [habit('mine')];
    await pc.handlers.begin({ id: 'ph1' });
    S.habits = [...S.habits, habit('meanwhile')];
    await pc.handlers.merged({ id: 'ph1', data: pcState({ habits: [habit('mine'), habit('theirs')] }) });
    expect(S.habits.map((h) => h.id).sort()).toEqual(['meanwhile', 'mine', 'theirs']);
    expect(pc.replies.at(-1)).toEqual(['merged', 'ok']);
    await pc.handlers.done({ id: 'ph1' });
  });

  it('keeps a new day logged here while answering and adds the one the other device already had', async () => {
    const fri = '2026-11-27';
    const sat = '2026-11-28';
    const monday = '2026-11-23';
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 28, 0, 20, 0));
    await startSyncHost();
    S.habits = [habit('piano', { name: 'Piano', days: { [monday]: 1, [fri]: 1 }, min: { [fri]: 20 } })];
    S.log = { [fri]: { min: 20, n: 1 } };
    S.sessions = [{ id: 'sFri', h: 'piano', at: new Date(2026, 10, 27, 21).getTime(), m: 20, added: false }];
    S.petals = 20;
    S.count = 3;
    S.lastBonus = fri;
    await pc.handlers.begin({ id: 'ph1' });
    /* This device crosses midnight while the other one is merging. */
    S.habits[0].min = { [fri]: 30, [sat]: 15 };
    S.habits[0].days = { [monday]: 1, [fri]: 2, [sat]: 1 };
    S.log = { [fri]: { min: 30, n: 2 }, [sat]: { min: 15, n: 1 } };
    S.sessions = [...S.sessions, { id: 'sHere', h: 'piano', at: new Date(2026, 10, 28, 0, 15).getTime(), m: 15, added: false }];
    S.petals = 55;
    S.count = 1;
    S.lastBonus = sat;
    await pc.handlers.merged({
      id: 'ph1',
      data: pcState({
        habits: [habit('piano', { name: 'Piano', days: { [monday]: 1, [fri]: 1, [sat]: 1 }, min: { [fri]: 20, [sat]: 25 } })],
        log: { [fri]: { min: 20, n: 1 }, [sat]: { min: 25, n: 1 } },
        sessions: [
          { id: 'sFri', h: 'piano', at: new Date(2026, 10, 27, 21).getTime(), m: 20, added: false },
          { id: 'sThere', h: 'piano', at: new Date(2026, 10, 28, 0, 5).getTime(), m: 25, added: false }
        ],
        petals: 55,
        count: 1,
        lastBonus: sat
      })
    });
    expect(S.log[fri]).toEqual({ min: 30, n: 2 });
    expect(S.log[sat]).toEqual({ min: 40, n: 2 });
    expect(S.habits[0].days[fri]).toBe(2);
    expect(S.habits[0].days[sat]).toBe(2);
    expect(S.habits[0].days[monday]).toBe(1);
    expect(S.count).toBe(2);
    expect(S.sessions.map((s) => s.m)).toEqual([20, 25, 15]);
    /* Saturday is done, and the week is Monday, Friday and Saturday: three days, not two and not four. */
    const w = widgetSummary();
    expect(w.d).toBe(sat);
    expect(w.habits[0]).toMatchObject({ done: true, week: 3, today: 40, days: [0, 1, 0, 0, 0, 1, 1] });
    expect(w.ahead[0].habits[0]).toMatchObject({ week: 0, done: false, days: [0, 2, 2, 2, 2, 2, 2] });
    await pc.handlers.done({ id: 'ph1' });
  });
});

describe('a sync from the phone', () => {
  it('combines both sides, sends the result, and only then keeps it here', async () => {
    S.habits = [habit('phone')];
    S.dark = 'dark' as AppState['dark'];
    pc.data = pcState({ habits: [habit('pc')], dark: 'light' as AppState['dark'] });
    await syncWith('abcd');
    expect(pc.order).toEqual(['open', 'send', 'finish']);
    expect(S.habits.map((h) => h.id).sort()).toEqual(['pc', 'phone']);
    expect(JSON.parse(pc.sent[0]).habits.map((h: Habit) => h.id).sort()).toEqual(['pc', 'phone']);
    // What was sent is what both keep as the shared base.
    expect(pc.finished[0].merged).toBe(pc.sent[0]);
    // This device's own settings stay.
    expect(S.dark).toBe('dark');
    expect('dark' in JSON.parse(pc.sent[0])).toBe(false);
  });

  it('keeps a change made here while the PC was answering', async () => {
    S.habits = [habit('phone')];
    pc.data = pcState({ habits: [habit('pc')] });
    pc.during = () => {
      S.habits = [...S.habits, habit('meanwhile')];
    };
    await syncWith('abcd');
    expect(S.habits.map((h) => h.id).sort()).toEqual(['meanwhile', 'pc', 'phone']);
    // The PC got the result without it; it goes over at the next sync.
    expect(JSON.parse(pc.sent[0]).habits.map((h: Habit) => h.id).sort()).toEqual(['pc', 'phone']);
  });

  it('keeps a session that crosses midnight during the sync and does not count it twice afterwards', async () => {
    const fri = '2026-11-27';
    const sat = '2026-11-28';
    const monday = '2026-11-23';
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 27, 23, 50, 0));
    const friday = habit('piano', { name: 'Piano', goal: 3, days: { [monday]: 1, [fri]: 1 }, min: { [fri]: 20 } });
    const fridayLog = { [fri]: { min: 20, n: 1 } };
    const fridaySession: Session = { id: 'sFri', h: 'piano', at: new Date(2026, 10, 27, 21).getTime(), m: 20, added: false };
    S.habits = [friday];
    S.link = 'piano';
    S.log = fridayLog;
    S.sessions = [fridaySession];
    S.petals = 20;
    S.count = 1;
    S.lastBonus = fri;
    S.chime = false;
    const shared = {
      habits: [friday],
      log: fridayLog,
      sessions: [fridaySession],
      petals: 20,
      count: 1,
      lastBonus: fri
    };
    pc.base = pcState(shared);
    const pcSession: Session = { id: 'sPc', h: 'piano', at: new Date(2026, 10, 28, 0, 5).getTime(), m: 25, added: false };
    pc.data = pcState({
      habits: [habit('piano', { name: 'Piano', goal: 3, days: { [monday]: 1, [fri]: 1, [sat]: 1 }, min: { [fri]: 20, [sat]: 25 } })],
      log: { [fri]: { min: 20, n: 1 }, [sat]: { min: 25, n: 1 } },
      sessions: [fridaySession, pcSession],
      petals: 55,
      count: 1,
      lastBonus: sat
    });
    const stop = startTicker(false);
    try {
      setStyle('pomodoro');
      setMode('focus');
      toggle();
      pc.during = () => {
        vi.setSystemTime(new Date(2026, 10, 28, 0, 16, 0));
        vi.advanceTimersByTime(300);
      };
      await syncWith('abcd');
      /* 20 already synced, plus 10 before midnight. Saturday is 15 here and 25 on the PC. */
      expect(S.log[fri]).toEqual({ min: 30, n: 2 });
      expect(S.log[sat]).toEqual({ min: 40, n: 2 });
      expect(S.habits[0].min[fri]).toBe(30);
      expect(S.habits[0].min[sat]).toBe(40);
      expect(S.habits[0].days[fri]).toBe(2);
      expect(S.habits[0].days[sat]).toBe(2);
      expect(S.habits[0].days[monday]).toBe(1);
      expect(S.sessions.map((s) => s.m)).toEqual([20, 10, 25, 15]);
      expect(S.count).toBe(2);
      /* 20 already saved, plus 25 minutes from the session that finished. No show-up bonus. The PC's 55 is its saved total. */
      expect(S.petals).toBe(80);
      const sent = JSON.parse(pc.sent[0]);
      expect(sent.log[sat]).toEqual({ min: 25, n: 1 });
      expect(sent.sessions.map((s: Session) => s.id).sort()).toEqual(['sFri', 'sPc']);
      const w = widgetSummary();
      expect(w.d).toBe(sat);
      expect(w.habits[0]).toMatchObject({ done: true, week: 3, today: 40, days: [0, 1, 0, 0, 0, 1, 1] });
      /* Sunday starts a fresh week, so Saturday's tick does not carry over. */
      expect(w.ahead[0].d).toBe('2026-11-29');
      expect(w.ahead[0].habits[0]).toMatchObject({ week: 0, done: false, days: [0, 2, 2, 2, 2, 2, 2] });
      /* Next sync: the saved base is the text that was sent, which lacks this device's half of Saturday. */
      pc.during = () => {};
      pc.base = pc.sent[0];
      pc.data = pc.sent[0];
      await syncWith('abcd');
      expect(S.log[fri]).toEqual({ min: 30, n: 2 });
      expect(S.log[sat]).toEqual({ min: 40, n: 2 });
      expect(S.habits[0].days[sat]).toBe(2);
      expect(S.sessions).toHaveLength(4);
      expect(S.count).toBe(2);
      expect(widgetSummary().habits[0].week).toBe(3);
    } finally {
      stop();
    }
  });

  it('changes nothing here when the PC never got the result', async () => {
    S.habits = [habit('phone')];
    pc.data = pcState({ habits: [habit('pc')] });
    pc.failSend = true;
    await expect(syncWith('abcd')).rejects.toThrow();
    expect(S.habits.map((h) => h.id)).toEqual(['phone']);
    expect(pc.order).toEqual(['open', 'send']);
  });

  it('cancels when the PC sends something unreadable', async () => {
    pc.data = '{not json';
    await expect(syncWith('abcd')).rejects.toThrow("The PC's data couldn't be read.");
    expect(pc.order).toEqual(['open', 'cancel']);
  });

  it('uses the shared base, so a deletion on the PC sticks', async () => {
    const both = pcState({ habits: [habit('a'), habit('b')] });
    S.habits = [habit('a'), habit('b')];
    baselineFrom(S);
    pc.base = both;
    pc.data = pcState({ habits: [habit('a')] });
    await syncWith('abcd');
    expect(S.habits.map((h) => h.id)).toEqual(['a']);
  });

  it('first sync: asks about same-named habits, then combines the ticked ones and adds up petals', async () => {
    S.habits = [habit('pA', { name: 'Piano' })];
    S.petals = 300;
    S.sessions = [{ id: 's1', h: 'pA', at: 1_795_000_000_000, m: 25, added: false }];
    pc.data = pcState({ habits: [habit('pB', { name: 'Piano' })], petals: 200, sessions: [{ id: 's2', h: 'pB', at: 1_795_100_000_000, m: 40, added: false }] });
    expect(await syncWith('abcd')).toBe('ask');
    expect(pc.order).toEqual(['open', 'cancel']);
    expect(firstSync.combine?.rows).toEqual([{ name: 'Piano', mine: 'pA', theirs: 'pB', mineSays: '1 session', theirsSays: '1 session' }]);
    /* Background syncs leave it for later. */
    pc.order = [];
    expect(await syncWith('abcd', { quiet: true })).toBe('skip');
    expect(firstSync.waiting).toEqual(['abcd']);
    pc.order = [];
    expect(await syncWith('abcd', { combine: { pB: 'pA' } })).toBe('done');
    expect(S.habits.map((h) => h.id)).toEqual(['pA']);
    expect(S.sessions.map((x) => x.h)).toEqual(['pA', 'pA']);
    expect(S.petals).toBe(500);
    expect(firstSync.result).toMatchObject({ petals: 500, mine: 300, theirs: 200, combined: ['Piano'], apart: [] });
    expect(firstSync.waiting).toEqual([]);
  });
});

describe('versions', () => {
  it('compares dotted versions as numbers', () => {
    expect(newerVersion('0.10.0', '0.9.9')).toBe(true);
    expect(newerVersion('0.2.0', '0.2.0')).toBe(false);
    expect(newerVersion('0.2', '0.2.1')).toBe(false);
    expect(newerVersion('1.0.0', '0.99.99')).toBe(true);
  });

  it('says which device should update', () => {
    const me = { version: '0.2.0', format: 2, app_id: 'fuwa-focus' };
    const p = (version: string, format: number, apk = false) =>
      ({ id: 'x', name: 'PC', last: 0, version, format, apk, app_id: 'fuwa-focus' });
    expect(versionState(p('0.3.0', 3), me)).toBe('update-me');
    expect(versionState(p('0.1.0', 1), me)).toBe('update-them');
    expect(versionState(p('0.2.5', 2, true), me)).toBe('newer');
    expect(versionState(p('0.2.5', 2, false), me)).toBe('');
    expect(versionState(p('0.2.0', 2, true), me)).toBe('');
    expect(versionState(p('', 0), me)).toBe(''); // never reached yet
  });

  it('a different data format exchanges nothing and shows no error', async () => {
    pc.version = true;
    S.habits = [habit('phone')];
    expect(await syncWith('abcd')).toBe('skip');
    expect(pc.order).toEqual(['open']);
    expect(pc.sent).toEqual([]);
    expect(sync.msg).toBe('');
    expect(S.habits.map((h) => h.id)).toEqual(['phone']);
  });

  it('a hidden notebook stays hidden through a save and a sync', async () => {
    S.habits = [habit('ear', { hide: 1700000000000 })];
    expect(sanitize(JSON.parse(JSON.stringify(S))).habits[0].hide).toBe(1700000000000);
    pc.data = pcState({ habits: [habit('ear')] });
    pc.base = pcState({ habits: [habit('ear')] });
    await syncWith('abcd');
    expect(S.habits[0].hide).toBe(1700000000000);
    expect(JSON.parse(pc.sent[0]).habits[0].hide).toBe(1700000000000);
  });
});

describe('versions across devices', () => {
  const me = { version: '0.3.1', format: 3, app_id: 'fuwa-focus' };
  const peer = (name: string, version: string, extra = {}) =>
    ({ id: name, name, last: 0, version, format: 3, apk: false, app_id: 'fuwa-focus', ...extra });

  it('offers the newest version on any device, and which PC can send it', () => {
    const o = newestElsewhere([peer('Desktop', '0.3.2', { apk: true }), peer('Pixel', '0.3.1')], me);
    expect(o).toMatchObject({ version: '0.3.2', by: 'Desktop', must: false });
    expect(o?.from?.name).toBe('Desktop');
  });

  it('passes along a newer version a device only heard of (the mesh)', () => {
    const o = newestElsewhere([peer('Desktop', '0.3.1', { apk: true, best_v: '0.4.0', best_by: 'Pixel 8' })], me);
    expect(o).toMatchObject({ version: '0.4.0', by: 'Pixel 8', from: null });
  });

  it('says nothing when everyone is on the same version, and finds an older one', () => {
    expect(newestElsewhere([peer('Desktop', '0.3.1')], me)).toBeNull();
    expect(olderElsewhere([peer('Desktop', '0.3.1'), peer('Pixel', '0.3.0'), peer('Tab', '0.2.0')], me)?.name).toBe('Tab');
  });
});
