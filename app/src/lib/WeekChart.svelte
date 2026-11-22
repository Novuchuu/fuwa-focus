<script lang="ts">
  import { valueOf, type WeekStat } from './together';
  import { shortDate, monthName, plural } from './fmt';

  /*
   * A habit's weeks as a line, oldest on the left. The current week is still under way, so it is a hollow
   * point joined by a dashed line. Each week has a tap target the full height of the chart: tapping picks it
   * (and tapping it again lets go). The dashed green line is the weekly goal, when there is one.
   */
  let { weeks, metric, goal, color, name, picked = $bindable(null) }: { weeks: WeekStat[]; metric: 'min' | 'days'; goal: number; color: string; name: string; picked?: number | null } = $props();

  const W = 320;
  const H = 150;
  const L = 32;
  const R = 10;
  const TOP = 12;
  const B = 22;
  const n = $derived(weeks.length);
  const vals = $derived(weeks.map((w) => valueOf(w, metric)));
  const max = $derived(Math.max(1, ...vals, goal) * 1.15);
  const x = (i: number): number => L + (n < 2 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1));
  const y = (v: number): number => TOP + (H - TOP - B) * (1 - v / max);
  const mid = $derived(metric === 'min' ? Math.max(10, Math.round(max / 2 / 10) * 10) : Math.max(1, Math.round(max / 2)));
  const line = $derived(vals.slice(0, -1).map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' '));
  const area = $derived(`${x(0)},${y(0)} ${vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')} ${x(n - 1)},${y(0)}`);
  /* Up to eight weeks every other date is named; longer ranges name the first week of each month instead. */
  const labels = $derived(
    weeks.map((w, i) => {
      if (i === n - 1) return 'now';
      if (n <= 8) return i % 2 === 0 ? shortDate(w.start) : '';
      const prev = weeks[i - 1];
      return (!prev || prev.start.getMonth() !== w.start.getMonth()) && i < n - 2 ? monthName(w.start) : '';
    })
  );
  const unit = (v: number): string => (metric === 'min' ? v + ' min' : plural(v, 'day'));
  const step = $derived(n < 2 ? 100 : ((W - L - R) / (n - 1) / W) * 100);
  /** A week's tap target as [left, width] in percent: centred on its point, kept inside the chart. */
  const hit = (i: number): [number, number] => {
    const c = (x(i) / W) * 100;
    const a = Math.max(0, c - step / 2);
    return [a, Math.min(100, c + step / 2) - a];
  };
</script>

<div class="chart">
  <svg viewBox="0 0 {W} {H}" role="img" aria-label="{name}: {metric === 'min' ? 'minutes' : 'days'} each week for the last {n} weeks. {weeks.map((w, i) => (i === n - 1 ? 'This week so far ' : 'Week of ' + shortDate(w.start) + ' ') + unit(vals[i])).join(', ')}">
    <line class="grid" x1={L} x2={W - R} y1={y(0)} y2={y(0)} />
    <text class="axis" x={L - 6} y={y(0) + 4}>0</text>
    {#if mid < max && (goal <= 0 || Math.abs(mid - goal) > max * 0.15)}
      <line class="grid" x1={L} x2={W - R} y1={y(mid)} y2={y(mid)} />
      <text class="axis" x={L - 6} y={y(mid) + 4}>{mid}</text>
    {/if}
    {#if goal > 0}
      <line class="goal" x1={L} x2={W - R} y1={y(goal)} y2={y(goal)} />
      <text class="goalText" x={W - R} y={y(goal) - 5}>goal {unit(goal)}</text>
    {/if}
    <polygon points={area} fill={color} fill-opacity="0.14" />
    {#if n > 1}
      <polyline points={line} fill="none" stroke={color} stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />
      <line x1={x(n - 2)} y1={y(vals[n - 2])} x2={x(n - 1)} y2={y(vals[n - 1])} stroke={color} stroke-width="2.5" stroke-dasharray="3 4" />
    {/if}
    {#if picked !== null && picked < n}
      <line class="pick" x1={x(picked)} x2={x(picked)} y1={TOP - 4} y2={y(0)} />
    {/if}
    {#each vals as v, i (i)}
      {#if n <= 26 || i === picked || i === n - 1}
        <circle cx={x(i)} cy={y(v)} r={i === picked ? 6 : n > 8 ? 2.5 : 4} fill={i === n - 1 ? 'var(--card-solid)' : color} stroke={color} stroke-width="2" />
      {/if}
    {/each}
    {#each labels as t, i (i)}
      {#if t}<text class="date" class:on={i === picked} x={x(i)} y={H - 5}>{t}</text>{/if}
    {/each}
  </svg>
  <div class="hits">
    {#each weeks as w, i (i)}
      <button
        type="button"
        style="left:{hit(i)[0]}%;width:{hit(i)[1]}%"
        aria-pressed={picked === i}
        aria-label="{i === n - 1 ? 'This week so far' : 'Week of ' + shortDate(w.start)}: {unit(vals[i])}"
        onclick={() => (picked = picked === i ? null : i)}
      ></button>
    {/each}
  </div>
</div>

<style>
  .chart{position:relative}
  svg{display:block;width:100%;height:auto;overflow:visible}
  .grid{stroke:var(--rule);stroke-width:1}
  .axis{fill:var(--ink-soft);font-size:10px;text-anchor:end}
  .goal{stroke:var(--accent);stroke-dasharray:4 4}
  .goalText{fill:var(--accent);font-size:10px;text-anchor:end}
  .pick{stroke:var(--ink);stroke-opacity:.25}
  .date{fill:var(--ink-soft);font-size:10px;text-anchor:middle}
  .date.on{fill:var(--ink);font-weight:700}
  .hits{position:absolute;inset:0}
  .hits button{position:absolute;top:0;bottom:0;background:none;border:0;padding:0;border-radius:8px}
  .hits button:focus-visible{outline:2px solid var(--mark);outline-offset:-2px}
</style>
