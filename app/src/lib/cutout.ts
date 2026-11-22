/*
 * "Remove white background": makes the plain white around a drawing see-through, the same way the built-in
 * companions were cut out. Only white that touches the top edge or the upper sides is removed (flood fill), so
 * white inside the drawing, and white clothes reaching the bottom edge, stay. The edge is softened and the white
 * fringe taken out of the edge colours, so the outline looks clean on any theme.
 */

/** Near-white: every channel at least this. */
const WHITE = 246;
/** How far down the sides the fill may start (the bottom is usually the body, not background). */
const SIDE_FROM_TOP = 0.7;

/** Cut the white background out of RGBA pixels, in place. Returns how much of the picture was removed (0 to 1). */
export function cutWhite(px: Uint8ClampedArray, w: number, h: number): number {
  const n = w * h;
  const minc = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    minc[i] = px[o + 3] < 8 ? 255 : Math.min(px[o], px[o + 1], px[o + 2]);
  }
  /* 1. Flood fill the background from the top edge and the upper part of both sides. */
  const bg = new Uint8Array(n);
  const stack: number[] = [];
  const seed = (i: number) => {
    if (!bg[i] && minc[i] >= WHITE) {
      bg[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < w; x++) seed(x);
  const sideRows = Math.floor(h * SIDE_FROM_TOP);
  for (let y = 0; y < sideRows; y++) {
    seed(y * w);
    seed(y * w + w - 1);
  }
  while (stack.length) {
    const i = stack.pop() as number;
    const x = i % w;
    if (x > 0) seed(i - 1);
    if (x < w - 1) seed(i + 1);
    if (i >= w) seed(i - w);
    if (i < n - w) seed(i + w);
  }
  /* 2. Pixels next to the background (two rings) get a soft alpha from how white they are. */
  const ring = new Uint8Array(n);
  let edge: number[] = [];
  for (let i = 0; i < n; i++) if (bg[i]) edge.push(i);
  for (let pass = 0; pass < 2; pass++) {
    const next: number[] = [];
    for (const i of edge) {
      const x = i % w;
      const near = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i >= w ? i - w : -1, i < n - w ? i + w : -1];
      for (const j of near) if (j >= 0 && !bg[j] && !ring[j]) {
        ring[j] = 1;
        next.push(j);
      }
    }
    edge = next;
  }
  let removed = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    if (bg[i]) {
      px[o + 3] = 0;
      removed++;
      continue;
    }
    if (!ring[i]) continue;
    const a = Math.max(0, Math.min(1, (255 - minc[i]) / 30));
    if (a >= 1) continue;
    if (a <= 0.02) {
      px[o + 3] = 0;
      continue;
    }
    /* Take the white back out of the colour, so no pale halo shows on a dark theme. */
    for (let c = 0; c < 3; c++) px[o + c] = Math.max(0, Math.min(255, Math.round((px[o + c] - 255 * (1 - a)) / a)));
    px[o + 3] = Math.round(px[o + 3] * a);
  }
  return n ? removed / n : 0;
}

/** A picture with its white background removed, as a PNG (keeps the see-through parts losslessly until it's cropped). */
export async function cutPicture(src: Blob, max = 1024): Promise<{ blob: Blob; removed: number }> {
  const bmp = await createImageBitmap(src);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k));
  const h = Math.max(1, Math.round(bmp.height * k));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error("That picture couldn't be changed.");
  g.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const data = g.getImageData(0, 0, w, h);
  const removed = cutWhite(data.data, w, h);
  g.putImageData(data, 0, 0);
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
  if (!blob) throw new Error("That picture couldn't be changed.");
  return { blob, removed };
}
