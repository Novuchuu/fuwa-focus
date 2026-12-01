import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppState, Habit } from '$lib/types';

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

const { S, sanitize } = await import('$lib/store.svelte');
const { syncedPart } = await import('$lib/sync');
const { syncWith, startSyncHost, sync, newerVersion, versionState, newestElsewhere, olderElsewhere } = await import('$lib/syncRun.svelte');

const habit = (id: string, extra: Partial<Habit> = {}): Habit =>
  ({ id, name: id, goal: 3, color: 'sage', mins: 0, days: {}, min: {}, look: '', arch: 0, hide: 0, ch: [], ...extra }) as Habit;
const pcState = (over: Partial<AppState>) => JSON.stringify(syncedPart({ ...sanitize({}), onboarded: true, ...over }));

beforeEach(() => {
  Object.assign(pc, { data: '', base: null, sent: [], finished: [], failSend: false, version: false, order: [], during: () => {} });
  Object.assign(S, sanitize({}), { onboarded: true });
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
    expect(sync.combine?.rows).toEqual([{ name: 'Piano', mine: 'pA', theirs: 'pB', mineSays: '1 session', theirsSays: '1 session' }]);
    /* Background syncs leave it for later. */
    pc.order = [];
    expect(await syncWith('abcd', { quiet: true })).toBe('skip');
    expect(sync.waiting).toEqual(['abcd']);
    pc.order = [];
    expect(await syncWith('abcd', { combine: { pB: 'pA' } })).toBe('done');
    expect(S.habits.map((h) => h.id)).toEqual(['pA']);
    expect(S.sessions.map((x) => x.h)).toEqual(['pA', 'pA']);
    expect(S.petals).toBe(500);
    expect(sync.result).toMatchObject({ petals: 500, mine: 300, theirs: 200, combined: ['Piano'], apart: [] });
    expect(sync.waiting).toEqual([]);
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
    const me = { version: '0.2.0', format: 2 };
    const p = (version: string, format: number, apk = false) => ({ id: 'x', name: 'PC', last: 0, version, format, apk });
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
  const me = { version: '0.3.1', format: 3 };
  const peer = (name: string, version: string, extra = {}) => ({ id: name, name, last: 0, version, format: 3, apk: false, ...extra });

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
