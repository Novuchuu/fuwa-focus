import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppState, Habit } from '$lib/types';

/* A pretend PC on the other end of the native sync commands. */
const pc = vi.hoisted(() => ({
  data: '',
  base: null as string | null,
  sent: [] as string[],
  finished: [] as { merged: string; wanted: string[] }[],
  failSend: false,
  order: [] as string[]
}));

vi.mock('$lib/native', async (orig) => {
  const real = await orig<typeof import('$lib/native')>();
  return {
    ...real,
    canSync: () => true,
    onDesktopApp: () => false,
    syncPeers: async () => [{ id: 'abcd', name: 'Desk', last: 0 }],
    syncOpen: async () => {
      pc.order.push('open');
      return { data: pc.data, base: pc.base };
    },
    syncSend: async (m: string) => {
      pc.order.push('send');
      if (pc.failSend) throw new Error('lost');
      pc.sent.push(m);
    },
    syncFinish: async (merged: string, wanted: string[]) => {
      pc.order.push('finish');
      pc.finished.push({ merged, wanted });
      return 0;
    },
    syncCancel: () => pc.order.push('cancel')
  };
});

const { S, sanitize } = await import('$lib/store.svelte');
const { syncedPart } = await import('$lib/sync');
const { syncWith, sync } = await import('$lib/syncRun.svelte');

const habit = (id: string, extra: Partial<Habit> = {}): Habit =>
  ({ id, name: id, goal: 3, color: 'sage', mins: 0, days: {}, min: {}, look: '', arch: 0, ch: [], ...extra }) as Habit;
const pcState = (over: Partial<AppState>) => JSON.stringify(syncedPart({ ...sanitize({}), onboarded: true, ...over }));

beforeEach(() => {
  Object.assign(pc, { data: '', base: null, sent: [], finished: [], failSend: false, order: [] });
  Object.assign(S, sanitize({}), { onboarded: true });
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
