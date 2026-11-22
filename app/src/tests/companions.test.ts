import { describe, it, expect } from 'vitest';
import { COMPANIONS, LOOKS, FACES, POSES, faceSrc, poseSrc, soundOf, scriptOf } from '$lib/looks';
import { MOMENTS } from '$lib/lines';

/*
 * These checks run over every pack in src/lib/companions, so a new pack is tested the moment its file
 * exists. A failure names the pack and what is wrong with it.
 */
const shipped = Object.keys(import.meta.glob('/static/mascot/**/*.webp'));
const image = (src: string) => shipped.includes('/static' + src);

describe('companion packs', () => {
  it('have ids that are unique and safe to use as folder names', () => {
    const ids = LOOKS.map((l) => l.id);
    expect(new Set(ids).size, 'two companions or outfits share an id').toBe(ids.length);
    for (const id of ids) expect(id, id).toMatch(/^[a-z0-9][a-z0-9-]{0,30}$/);
    expect(COMPANIONS[0].id, 'Hana comes first').toBe('default');
  });

  for (const c of COMPANIONS) {
    describe(c.name, () => {
      it('has a name and a description', () => {
        expect(c.name.trim().length).toBeGreaterThan(0);
        expect(c.desc.trim().length).toBeGreaterThan(0);
      });

      it('has all seven images', () => {
        for (const f of FACES) expect(image(faceSrc(c.id, f)), 'missing static' + faceSrc(c.id, f)).toBe(true);
        for (const p of POSES) expect(image(poseSrc(c.id, p)), 'missing static' + poseSrc(c.id, p)).toBe(true);
      });

      it('has four faces for each outfit', () => {
        for (const o of c.outfits ?? [])
          for (const f of FACES) expect(image(faceSrc(o.id, f)), 'missing static' + faceSrc(o.id, f)).toBe(true);
      });

      it('says three different short things at every moment', () => {
        for (const m of MOMENTS) {
          const lines = c.lines[m];
          expect(lines, m).toHaveLength(3);
          expect(new Set(lines).size, m + ' repeats a phrase').toBe(3);
          for (const l of lines) {
            expect(l.trim().length, m).toBeGreaterThan(1);
            expect(l.length, `"${l}" is over 52 characters`).toBeLessThanOrEqual(52);
          }
        }
      });

      it('has a sound that can be played', () => {
        expect(['pluck', 'flute', 'mew']).toContain(c.sound.kind);
        expect(c.sound.base).toBeGreaterThanOrEqual(110);
        expect(c.sound.base).toBeLessThanOrEqual(1760);
        expect(c.sound.len).toBeGreaterThan(0.05);
        expect(c.sound.len).toBeLessThanOrEqual(1);
        expect(c.sound.step).toBeGreaterThan(0.05);
        expect(c.sound.step).toBeLessThanOrEqual(1);
      });
    });
  }

  it('outfits borrow poses, sound and words; unknown looks fall back to the free companion', () => {
    expect(faceSrc('default', 'open')).toBe('/mascot/default/open.webp');
    expect(faceSrc('study', 'open')).toBe('/mascot/study/open.webp');
    expect(poseSrc('study', 'cheer')).toBe('/mascot/default/cheer.webp');
    expect(soundOf('study')).toBe(soundOf('default'));
    expect(scriptOf('study')).toBe(scriptOf('default'));
    expect(faceSrc('../nobody', 'open')).toBe('/mascot/default/open.webp');
    expect(poseSrc('nobody', 'reading')).toBe('/mascot/default/reading.webp');
    expect(scriptOf('nobody')).toBe(scriptOf('default'));
    expect(scriptOf('mochi')).not.toBe(scriptOf('default'));
  });
});
