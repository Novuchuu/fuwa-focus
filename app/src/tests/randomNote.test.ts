import { describe, expect, it } from 'vitest';
import { notePool, POOL, POOL_TEXT } from '$lib/randomNote';
import { newNote } from '$lib/notes';
import { newHabit } from '$lib/habits';
import { S, widgetSummary, WIDGET_ROOM } from '$lib/store.svelte';

const piano = newHabit('Piano', 3, 0);
const secret = { ...newHabit('Diary', 3, 0), hide: 1 };
const many = Array.from({ length: 30 }, (_, i) => newNote(`Note number ${i}`, { h: piano.id, hn: 'Piano', now: 1_790_000_000_000 + i * 86_400_000 }));

describe('the random note widget', () => {
  it('gets the same handful all day, and a new one the next day', () => {
    const a = notePool(many, [piano], '2026-11-27');
    expect(a).toHaveLength(POOL);
    expect(notePool(many, [piano], '2026-11-27')).toEqual(a);
    expect(notePool(many, [piano], '2026-11-28').map((n) => n.id)).not.toEqual(a.map((n) => n.id));
    expect(a[0]).toMatchObject({ b: 'Piano' });
    expect(a[0].d).toMatch(/^\d{4}-\d\d-\d\d$/);
  });

  it('keeps the handful when a note is written', () => {
    const a = notePool(many, [piano], '2026-11-27').map((n) => n.id);
    const b = notePool([...many, newNote('A new one', { h: piano.id })], [piano], '2026-11-27').map((n) => n.id);
    expect(b.filter((id) => a.includes(id)).length).toBeGreaterThanOrEqual(POOL - 1);
  });

  it('never shows hidden notebooks or notes with no words', () => {
    const notes = [
      newNote('Lift the pedal on the beat', { h: piano.id }),
      newNote('Only for me', { h: secret.id }),
      { ...newNote('x'), t: '' },
      newNote('Loose thought')
    ];
    const pool = notePool(notes, [piano, secret], '2026-11-27');
    expect(pool.map((n) => n.t).sort()).toEqual(['Lift the pedal on the beat', 'Loose thought']);
    expect(pool.find((n) => n.t === 'Loose thought')?.b).toBe('');
  });

  it('shows plain words, cut short', () => {
    const [n] = notePool([newNote('# Scales\n**Slow** first,\n- then *fast*\n\n' + 'la '.repeat(200))], [], 'd');
    expect(n.t.startsWith('Scales · Slow first')).toBe(true);
    expect(n.t).not.toMatch(/[#*]/);
    expect(Array.from(n.t).length).toBeLessThanOrEqual(POOL_TEXT);
    expect(n.t.endsWith('…')).toBe(true);
  });

  it('is part of the widget summary and keeps it under the size cap', () => {
    S.habits = [{ ...piano, name: 'P'.repeat(40) }];
    S.notes = Array.from({ length: 50 }, (_, i) => newNote('長'.repeat(400) + i, { h: piano.id }));
    const w = widgetSummary();
    expect(w.notes.length).toBeGreaterThan(0);
    expect(new TextEncoder().encode(JSON.stringify(w)).length).toBeLessThanOrEqual(WIDGET_ROOM);
  });
});
