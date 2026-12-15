import { describe, expect, it } from 'vitest';
import { parseHubCommand, wasApplied, recordApplied, parseTodayFile } from '@fuwa/core/hub';
import { buildFocusToday } from '$lib/hubToday';
import { focusHubHandlers } from '$lib/hubHandlers';
import { S, sanitize, storage } from '$lib/store.svelte';
import { newHabit } from '$lib/habits';

const DAY = '2026-12-15';

function reset(): void {
  Object.assign(S, sanitize({ habits: [], tasks: [], sessions: [], log: {} }));
  storage.ready = true;
  storage.mayPersist = false;
}

describe('focus hub today', () => {
  it('summarizes open tasks and habits', () => {
    reset();
    S.tasks.push({ id: 't1', name: 'Lab 4', h: '', at: 1, done: 0 });
    S.log[DAY] = { min: 12, n: 1 };
    const h = newHabit('Read', 7, 0);
    h.id = 'h1';
    h.days[DAY] = 1;
    S.habits.push(h);
    const t = buildFocusToday(DAY, null);
    expect(t.app).toBe('focus');
    expect(t.minutesToday).toBe(12);
    expect(t.tasks?.open?.[0]?.name).toBe('Lab 4');
    expect(t.habits?.[0]?.doneToday).toBe(true);
    expect(t.streak).toBeGreaterThanOrEqual(1);
  });
});

describe('focus hub handlers', () => {
  const handlers = () => focusHubHandlers(() => DAY);

  it('adds a task idempotently', async () => {
    reset();
    const h = handlers();
    const cmd = {
      v: 1 as const,
      id: 'c-test',
      ts: 1,
      from: 'fuwa-hub',
      app: 'focus' as const,
      op: 'add' as const,
      entity: 'task' as const,
      eid: 'task-1',
      fields: { name: 'From hub' },
    };
    const r1 = await h.task!.add!(cmd);
    const r2 = await h.task!.add!(cmd);
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    expect(S.tasks.filter((t) => t.id === 'task-1').length).toBe(1);
  });

  it('rejects unknown op at validation', () => {
    expect(
      parseHubCommand({
        v: 1,
        id: 'c-1',
        ts: 1,
        from: 'fuwa-hub',
        app: 'focus',
        op: 'fly',
        entity: 'task',
        eid: 't-1',
      }),
    ).toBeNull();
  });

  it('archives a habit on remove without dropping it from the list', async () => {
    reset();
    const habit = newHabit('Stretch', 3, 0);
    habit.id = 'h-arch';
    S.habits.push(habit);
    const before = S.habits.length;
    const r = await handlers().habit!.remove!({
      v: 1,
      id: 'c-rm',
      ts: 1,
      from: 'fuwa-hub',
      app: 'focus',
      op: 'remove',
      entity: 'habit',
      eid: 'h-arch',
    });
    expect(r.ok).toBe(true);
    expect(S.habits.length).toBe(before);
    expect(S.habits.find((x) => x.id === 'h-arch')?.arch).toBeGreaterThan(0);
  });
});

describe('hub today idempotency helpers', () => {
  it('records applied command ids', () => {
    const base = parseTodayFile('{"app":"focus","applied":[]}')!;
    const next = recordApplied(base, 'c-1', { ok: true, eid: 't-1' });
    expect(wasApplied(next, 'c-1')).toBe(true);
  });
});