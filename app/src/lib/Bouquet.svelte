<script lang="ts">
  import { onMount } from 'svelte';
  import { S } from './store.svelte';
  import { T, progress, counting } from './timer.svelte';

  /*
   * Focus: the bouquet grows from sparse to full. Breaks: the full bouquet sways while the break clock runs.
   * Every stem starts on a spine hidden behind the timer card, so nothing hangs in mid-air.
   */
  let cv: HTMLCanvasElement;

  function rng(a: number) {
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* Golden-angle spacing so the bouquet fills in evenly on every side as it grows. */
  const items = (() => {
    const R = rng(7);
    const a = [];
    for (let i = 0; i < 70; i++) {
      const t = R();
      a.push({ a: i * 2.39996 + R() * 0.5, d: 0.2 + R() * 0.25, s: 0.045 + R() * 0.05, flower: t < 0.5, n: 5 + Math.floor(R() * 4), r: R() * 6.283 });
    }
    return a;
  })();

  onMount(() => {
    const cx = cv.getContext('2d')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let sig = '';
    let pal = { skin: '', line: '', leaf: '', petal: '' };
    let cvW = 0;
    let disp: number | null = null;
    let lastT = 0;
    let raf = 0;

    function draw(p: number, sway: number, W: number) {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      if (cvW !== W * dpr) {
        cvW = W * dpr;
        cv.width = cv.height = cvW;
      }
      cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cx.clearRect(0, 0, W, W);
      if (pal.skin !== S.skin) {
        const cs = getComputedStyle(document.documentElement);
        pal = { skin: S.skin, line: cs.getPropertyValue('--line').trim(), leaf: cs.getPropertyValue('--leaf').trim(), petal: cs.getPropertyValue('--petal').trim() };
      }
      const shown = items.length * (0.28 + 0.72 * p);
      cx.lineWidth = 0.9;
      cx.strokeStyle = pal.line;
      cx.lineJoin = 'round';
      const live = [];
      for (let i = Math.min(items.length, Math.ceil(shown)) - 1; i >= 0; i--) {
        const it = items[i];
        const g = Math.min(1, shown - i);
        const sc = g * g * (3 - 2 * g);
        if (sc <= 0) continue;
        const ph = sway * 1.1 + it.r;
        const off = sway ? Math.sin(ph) * 0.06 : 0;
        const tx = W * (0.5 + Math.cos(it.a) * it.d) + (sway ? Math.sin(ph) * W * 0.006 : 0);
        const ty = W * (0.5 + Math.sin(it.a) * Math.min(0.45, it.d * 1.15));
        const ox = W * 0.5;
        const oy = W * 0.5 + Math.max(-0.26 * W, Math.min(0.26 * W, (ty - W * 0.5) * 0.6));
        /* Items slide out along their stem as they grow. */
        live.push({ it, off, ox, oy, x: ox + (tx - ox) * sc, y: oy + (ty - oy) * sc, r: it.s * W * (0.3 + 0.7 * sc), ang: Math.atan2(ty - oy, tx - ox) });
      }
      for (const o of live) {
        cx.beginPath();
        cx.moveTo(o.ox, o.oy);
        cx.quadraticCurveTo((o.ox + o.x) / 2 + (o.y - o.oy) * 0.12, (o.oy + o.y) / 2 - (o.x - o.ox) * 0.12, o.x, o.y);
        cx.stroke();
      }
      for (const { it, off, x, y, r, ang } of live) {
        if (!it.flower) {
          cx.save();
          cx.translate(x, y);
          cx.rotate(ang + (it.r - 3.14) * 0.1 + off);
          cx.beginPath();
          cx.moveTo(0, 0);
          cx.lineTo(r * 2.5, 0);
          cx.stroke();
          for (let j = 0; j < 4; j++) {
            const px = r * (0.4 + j * 0.55);
            const sd = j % 2 ? 1 : -1;
            cx.beginPath();
            cx.moveTo(px, 0);
            cx.quadraticCurveTo(px + r * 0.3, sd * r * 0.55, px + r * 0.85, sd * r * 0.42);
            cx.quadraticCurveTo(px + r * 0.5, sd * r * 0.05, px, 0);
            cx.fillStyle = pal.leaf;
            cx.fill();
            cx.stroke();
          }
          cx.restore();
        } else {
          for (let j = 0; j < it.n; j++) {
            cx.save();
            cx.translate(x, y);
            cx.rotate(it.r + off * 2 + (j * 6.283) / it.n);
            cx.beginPath();
            cx.moveTo(0, 0);
            cx.bezierCurveTo(r * 0.5, -r * 0.5, r * 1.05, -r * 0.32, r, 0);
            cx.bezierCurveTo(r * 1.05, r * 0.32, r * 0.5, r * 0.5, 0, 0);
            cx.fillStyle = pal.petal;
            cx.fill();
            cx.stroke();
            cx.restore();
          }
          cx.beginPath();
          cx.arc(x, y, r * 0.17, 0, 6.283);
          cx.fillStyle = pal.leaf;
          cx.fill();
          cx.stroke();
        }
      }
    }

    function frame(now: number) {
      const W = cv.clientWidth;
      const dt = Math.min(0.1, (now - lastT) / 1000);
      lastT = now;
      if (W) {
        /* Ease toward the target so a reset or a new session folds the bouquet back in smoothly. */
        const target = progress();
        if (disp === null || still.matches || Math.abs(target - disp) < 0.004) disp = target;
        else disp += (target - disp) * Math.min(1, dt * 3.5);
        /* The sway is slow, so 20 redraws a second look the same as 60 and cost a third of the work. */
        const sway = T.mode !== 'focus' && counting() && !still.matches ? Math.round(now / 50) / 20 : 0;
        const s = W + '|' + S.skin + '|' + disp.toFixed(4) + '|' + sway;
        if (s !== sig) {
          sig = s;
          draw(disp, sway, W);
        }
      }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  });
</script>

<canvas bind:this={cv} aria-hidden="true"></canvas>
