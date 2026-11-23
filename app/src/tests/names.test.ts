import { describe, expect, it } from 'vitest';
import { cleanName } from '$lib/names';
import { splitAtMidnight } from '$lib/timer.svelte';
import { sanitize } from '$lib/store.svelte';

describe('names', () => {
  it('keeps one line of visible text', () => {
    expect(cleanName('  Read\n\tbooks  ', 40)).toBe('Read books');
    expect(cleanName('Piano‮evil​', 40)).toBe('Piano evil');
    expect(cleanName('​⁦', 40, 'Habit')).toBe('Habit');
    expect(cleanName(42, 40, 'Habit')).toBe('Habit');
  });

  it('keeps emoji whole, including joined ones, and cuts by characters', () => {
    expect(cleanName('Run 🏃‍♀️', 40)).toBe('Run 🏃‍♀️');
    expect(cleanName('😀'.repeat(50), 30)).toBe('😀'.repeat(30));
  });

  it('cleans names when loading saved data', () => {
    const s = sanitize({ habits: [{ id: 'h1', name: 'Study\r\n‮now', days: {} }], you: '​Mei  ', timers: [{ id: 't', name: 'x'.repeat(99), f: 25, s: 5, l: 15 }] });
    expect(s.habits[0].name).toBe('Study now');
    expect(s.you).toBe('Mei');
    expect(s.timers[0]?.name.length ?? 24).toBeLessThanOrEqual(24);
  });
});

describe('sessions past midnight', () => {
  const at = (h: number, m: number, d = 12) => new Date(2026, 10, d, h, m).getTime();

  it('a session inside one day stays whole', () => {
    expect(splitAtMidnight(at(22, 0), 30)).toEqual([{ at: at(22, 0), m: 30 }]);
  });

  it('a session over midnight is split between the two days', () => {
    const parts = splitAtMidnight(at(0, 20, 13), 40);
    expect(parts.map((p) => p.m)).toEqual([20, 20]);
    expect(new Date(parts[0].at).getDate()).toBe(12);
    expect(new Date(parts[1].at).getDate()).toBe(13);
  });

  it('never makes an empty part', () => {
    expect(splitAtMidnight(at(0, 0, 13) + 10_000, 25).map((p) => p.m)).toEqual([24, 1]);
    expect(splitAtMidnight(at(0, 1, 13), 1)).toHaveLength(1);
  });
});
