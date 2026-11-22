import { describe, expect, it } from 'vitest';
import { cutWhite } from '$lib/cutout';

/** A w×h picture: white, with a filled square of colour in the middle and an optional white patch inside it. */
function picture(w: number, h: number, box: [number, number, number, number], hole?: [number, number]) {
  const px = new Uint8ClampedArray(w * h * 4).fill(255);
  const [x0, y0, x1, y1] = box;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) px.set([200, 60, 90, 255], (y * w + x) * 4);
  if (hole) px.set([255, 255, 255, 255], (hole[1] * w + hole[0]) * 4);
  return px;
}
const alpha = (px: Uint8ClampedArray, w: number, x: number, y: number) => px[(y * w + x) * 4 + 3];

describe('cutWhite', () => {
  it('clears the white around a drawing and keeps the drawing', () => {
    const px = picture(20, 20, [5, 5, 15, 15]);
    const removed = cutWhite(px, 20, 20);
    expect(alpha(px, 20, 0, 0)).toBe(0);
    expect(alpha(px, 20, 10, 10)).toBe(255);
    expect(removed).toBeGreaterThan(0.6);
  });
  it('keeps white inside the drawing', () => {
    const px = picture(20, 20, [5, 5, 15, 15], [10, 10]);
    cutWhite(px, 20, 20);
    expect(alpha(px, 20, 10, 10)).toBe(255);
  });
  it('keeps white reaching the bottom edge below the drawing', () => {
    /* A drawing across the full width above a white strip at the bottom: the strip can't be reached from the top. */
    const px = picture(20, 20, [0, 8, 20, 14]);
    cutWhite(px, 20, 20);
    expect(alpha(px, 20, 10, 18)).toBe(255);
    expect(alpha(px, 20, 10, 2)).toBe(0);
  });
  it('does nothing to a picture with no white', () => {
    const px = picture(10, 10, [0, 0, 10, 10]);
    expect(cutWhite(px, 10, 10)).toBe(0);
    expect(alpha(px, 10, 0, 0)).toBe(255);
  });
  it('softens a pale edge and takes the white out of its colour', () => {
    const w = 10;
    const px = picture(w, 10, [3, 3, 7, 7]);
    px.set([250, 230, 240, 255], (2 * w + 4) * 4); // a pale pink edge pixel above the square, below the white
    px.set([252, 252, 252, 255], (1 * w + 4) * 4);
    cutWhite(px, w, 10);
    // 250,230,240 has min 230 → not background, alpha (255-230)/30 ≈ 0.83
    const a = alpha(px, w, 4, 2);
    expect(a).toBeGreaterThan(150);
    expect(a).toBeLessThan(255);
    expect(px[(2 * w + 4) * 4 + 1]).toBeLessThan(230);
  });
});
