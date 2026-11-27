<script lang="ts">
  import { hold, held, type HoldOpts } from './hold.svelte';
  import type { Snippet } from 'svelte';
  import { S, save } from './store.svelte';
  import { clock } from './clock.svelte';
  import { face, nameOf } from './mine.svelte';
  import { T } from './timer.svelte';
  import { tracks, weeksOf, lastWeekSoFar, metricOf, valueOf, goalLine, pastStats, sundayOf, keyOf, addDays, recapLine, startedBefore, type Track } from './together';
  import { totals } from './insights';
  import { spanText } from './apps';
  import { day } from './dates';
  import { shortDate, plural } from './fmt';
  import WeekChart from './WeekChart.svelte';
  import TasksSection from './TasksSection.svelte';

  /*
   * All together (layout A): the companion and three numbers on top, then each habit once. A row shows today
   * (progress and Start) and this week (its days, minutes and the change from last week). Tapping the row opens
   * its eight-week chart in place; "See all" goes to the habit's own page. Looking back is one row at the end.
   */
  let {
    onstart,
    ontask,
    onopen,
    onback,
    open = $bindable(null),
    holdFor,
    before: top
  }: { onstart: (id: string) => void; ontask: (id: string) => void; onopen: (t: Track) => void; onback: () => void; open?: string | null; holdFor?: (id: string) => HoldOpts | null; before?: Snippet } = $props();
  /* Rows without a hold menu (Misc) still take the action, with nothing to offer. */
  const none: HoldOpts = { items: () => [] };

  /** Which week is picked on the open row's chart. */
  let picked = $state<number | null>(null);

  const td = $derived(clock.day);
  const sunday = $derived(sundayOf(keyOf(td)));
  const rows = $derived.by(() => {
    void clock.day;
    return tracks(S).map((t) => {
      const weeks = weeksOf(t, 8, td);
      const metric = metricOf(weeks);
      const now = weeks[7];
      const before = lastWeekSoFar(t, td);
      const week = Array.from({ length: 7 }, (_, i) => day(addDays(sunday, i))).map((k) => ({ k, state: k > td ? 'future' : t.doneOn(k) ? 'done' : 'missed' }));
      return {
        t,
        weeks,
        metric,
        now,
        before,
        week,
        today: t.minOn(td),
        doneToday: t.doneOn(td),
        weekMet: t.goal > 0 && now.days >= t.goal,
        goal: goalLine(t, metric),
        stats: pastStats(weeks, metric),
        change: valueOf(now, metric) - (metric === 'min' ? before.min : before.days),
        /* Nothing in the weeks before this one: no change to show yet, and the chart is just starting. */
        isNew: !weeks.slice(0, -1).some((w) => w.min > 0 || w.days > 0)
      };
    });
  });
  type Row = (typeof rows)[number];
  const total = $derived(rows.reduce((a, r) => a + r.now.min, 0));
  const before = $derived(rows.reduce((a, r) => a + r.before.min, 0));
  const today = $derived(S.log[td]?.min ?? 0);
  /* The first week ever: nothing at all was logged before this Sunday, so there is no last week to compare with. */
  const first = $derived(!startedBefore(S, day(sunday)));
  const checkins = $derived(rows.reduce((a, r) => a + r.now.days, 0));
  const line = $derived(
    recapLine({
      rows: rows.filter((r) => r.t.id).map((r) => ({ name: r.t.name, goal: r.t.goal, now: r.now.min, before: r.before.min, days: r.now.days, beforeDays: r.before.days })),
      today,
      you: S.you,
      first
    })
  );
  const all = $derived(totals(S.log));
  const busy = $derived(T.running || T.began);
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  const shown = (r: Row, v: number): string => (r.metric === 'min' ? v + ' min' : plural(v, 'day'));
  function status(r: Row): string {
    if (r.t.mins > 0) return `${r.today} / ${r.t.mins} min`;
    if (r.today > 0) return `${r.today} min today`;
    return r.doneToday ? 'Done today' : '';
  }
  /** What the row says, for screen readers (the row itself is drawn for the eye only). */
  function label(r: Row): string {
    const today = r.t.mins > 0 ? `${r.today} of ${r.t.mins} minutes today` : r.doneToday ? 'done today' : r.today ? `${r.today} minutes today` : 'nothing yet today';
    const days = r.week.map((d, i) => DAYS[i] + ' ' + (d.state === 'done' ? 'done' : d.state === 'missed' ? 'not done' : 'to come')).join(', ');
    const goal = r.t.goal ? `${r.now.days} of ${r.t.goal} days this week` : `${r.now.days} days this week`;
    const chg = r.isNew ? 'its first week' : r.change === 0 ? 'same as last week so far' : `${Math.abs(r.change)} ${r.change > 0 ? 'more' : 'less'} than last week so far`;
    return `${r.t.name}: ${today}. ${goal} (${days}). ${shown(r, valueOf(r.now, r.metric))} this week, ${chg}. Show the last 8 weeks`;
  }
  function toggle(id: string) {
    open = open === id ? null : id;
    picked = null;
  }
</script>

<div class="say">
  <img src={face(S.look, 'joy')} alt="" width="56" height="56" />
  <p>{line}<small>{nameOf(S.look)}</small></p>
</div>

<div class="tiles">
  <div><b>{today}</b><span>min today</span></div>
  <div><b>{total}</b><span>min this week</span></div>
  {#if first}
    <div><b>{checkins}</b><span>{checkins === 1 ? 'check-in' : 'check-ins'} this week</span></div>
  {:else}
    <div><b>{total - before > 0 ? '+' : ''}{total - before}</b><span>vs last week so far</span></div>
  {/if}
</div>

<TasksSection onstart={ontask} />

<div class="ovHead">
  <h2>Your habits</h2>
  <span class="sub">today · this week ({shortDate(sunday)} – {shortDate(addDays(sunday, 6))})</span>
  {#if holdFor && S.habits.filter((h) => !h.arch).length > 1}
    <button class="lnk rearr" type="button" onclick={() => { held.arranging = 'habits'; held.done = save; }}>Rearrange</button>
  {/if}
</div>

{@render top?.()}
<div class="list">
  {#each rows as r (r.t.id || 'misc')}
    {@const isOpen = open === r.t.id}
    <div class="item" class:open={isOpen} data-track={r.t.id || 'misc'} use:hold={(r.t.id && holdFor?.(r.t.id)) || none}>
      <div class="top">
        <!-- The whole row toggles its chart: one real button stretched over it, with the row's words as its label. -->
        <button type="button" class="rowBtn" aria-expanded={isOpen} aria-label={label(r)} onclick={() => toggle(r.t.id)}></button>
        <div class="l1" aria-hidden="true">
          <i class="hdot" style="background:{r.t.color}"></i>
          <span class="name">{r.t.name}</span>
          <span class="stat">{status(r)}</span>
        </div>
        {#if r.t.id}
          <div class="act">
            {#if r.doneToday}
              <span class="ok">Done ✓</span>
            {:else}
              <button type="button" class="btn sm" class:primary={!r.weekMet} onclick={() => onstart(r.t.id)}>{busy ? 'Go to timer' : r.today > 0 ? 'Keep going' : 'Start'}</button>
            {/if}
          </div>
        {/if}
        <div class="rest" aria-hidden="true">
          {#if r.t.mins > 0}
            <span class="prog"><i style="width:{Math.min(100, (r.today / r.t.mins) * 100)}%;background:{r.t.color}"></i></span>
          {/if}
          <span class="l3">
            <span class="wdots">{#each r.week as d (d.k)}<i class={d.state} class:now={d.k === td} style="--c:{r.t.color}"></i>{/each}</span>
            <span class="wk">{r.t.goal ? (r.weekMet ? 'Goal met ✓' : `${r.now.days}/${r.t.goal} days`) : ''}</span>
            <span class="amt">{shown(r, valueOf(r.now, r.metric))}</span>
            {#if r.isNew}
              <span class="chg">new</span>
            {:else}
              <span class="chg" class:down={r.change < 0}>{r.change > 0 ? '▲' : r.change < 0 ? '▼' : '＝'} {Math.abs(r.change)}</span>
            {/if}
            <span class="chev">⌄</span>
          </span>
        </div>
      </div>
      {#if isOpen}
        {@const pw = picked === null ? null : r.weeks[picked]}
        <div class="more">
          {#if r.isNew}
            <!-- In a habit's first week there is no line yet, so this week is drawn day by day and fills in as it goes. -->
            {@const dm = Math.max(1, ...r.week.map((d) => r.t.minOn(d.k)))}
            <div class="daybars" role="img" aria-label="This week day by day: {r.week.map((d, i) => DAYS[i] + ' ' + (d.state === 'future' ? 'still to come' : r.metric === 'min' ? r.t.minOn(d.k) + ' minutes' : d.state === 'done' ? 'done' : 'not done')).join(', ')}">
              {#each r.week as d, i (d.k)}
                {@const m = r.t.minOn(d.k)}
                <span class:isToday={d.k === td}>
                  <small>{d.state !== 'future' && r.metric === 'min' && m ? m : ''}</small>
                  <i class={d.state} style="--c:{r.t.color};height:{d.state === 'future' ? 60 : r.metric === 'min' ? Math.max(m ? 6 : 3, (m / dm) * 60) : d.state === 'done' ? 60 : 3}px"></i>
                  <b>{'SMTWTFS'[i]}</b>
                </span>
              {/each}
            </div>
            <p class="sub hint">The first week of {r.t.name}, day by day.</p>
          {:else}
            <WeekChart weeks={r.weeks} metric={r.metric} goal={r.goal} color={r.t.color} name={r.t.name} bind:picked />
            {#if pw}
              <p class="note">
                <b>{pw.partial ? 'This week so far' : 'Week of ' + shortDate(pw.start)}</b> · {pw.min} min on {plural(pw.days, 'day')}
                {#if r.t.goal}<br /><span class="sub">{pw.days >= r.t.goal ? `Met your goal of ${r.t.goal} days` : pw.partial ? `${r.t.goal - pw.days} more for this week's goal` : `Below your goal of ${r.t.goal} days`}</span>{/if}
              </p>
            {:else}
              <p class="sub hint">Last 8 weeks. Tap a week on the line to see it.</p>
            {/if}
          {/if}
          <div class="rstats">
            <div><b>{r.now.days}{r.t.goal ? '/' + r.t.goal : ''}</b><span>days this week</span></div>
            {#if r.stats.soFar}
              <div><b>{r.now.min} min</b><span>this week so far</span></div>
              <div><b>{r.today} min</b><span>today</span></div>
            {:else}
              <div><b>{shown(r, r.stats.avg)}</b><span>avg a week</span></div>
              <div><b>{shown(r, r.stats.best)}</b><span>best week</span></div>
            {/if}
          </div>
          <button type="button" class="btn" onclick={() => onopen(r.t)}>See all of {r.t.name}</button>
        </div>
      {/if}
    </div>
  {/each}
</div>

{#if all.sessions > 0}
  <button type="button" class="backRow" onclick={onback}>
    <span>
      <b>Looking back</b>
      <span class="sub">{spanText(all.min * 60)} in all · your usual week{S.track ? ' · apps' : ''}</span>
    </span>
    <span class="go" aria-hidden="true">›</span>
  </button>
{/if}

<style>
  .say{display:flex;gap:12px;align-items:flex-end}
  .say img{width:56px;height:56px;flex:none;border-radius:50%;object-fit:cover;background:var(--accent-soft);border:1px solid var(--rule)}
  .say p{flex:1;margin:0;padding:11px 13px;border-radius:16px 16px 16px 4px;background:var(--card-solid);border:1px solid var(--rule);font-size:.9rem;line-height:1.55}
  .say small{display:block;margin-top:4px;color:var(--ink-soft);font-size:.74rem}
  .tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
  .tiles div,.rstats div{display:flex;flex-direction:column;padding:9px 11px;border-radius:12px}
  .tiles div{border:1px solid var(--rule);background:var(--card)}
  .tiles b,.rstats b{font-family:var(--display);font-weight:500;font-size:1.25rem}
  .rstats b{font-size:1.1rem}
  .tiles span,.rstats span{font-size:.74rem;color:var(--ink-soft)}
  .ovHead{display:flex;align-items:baseline;justify-content:space-between;gap:10px;flex-wrap:wrap}
  .ovHead .sub{font-size:.78rem}
  .list{display:flex;flex-direction:column;padding:2px 14px;border:1px solid var(--rule);border-radius:16px;background:var(--card)}
  .item + .item{border-top:1px solid var(--rule)}
  .top{position:relative;display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"l1 act" "rest rest";align-items:center;column-gap:10px;row-gap:7px;padding:12px 0}
  .rowBtn{position:absolute;inset:0;width:100%;padding:0;border:0;border-radius:12px;background:none;cursor:pointer}
  .rowBtn:focus-visible{outline:2px solid var(--mark);outline-offset:2px}
  .l1,.rest{pointer-events:none}
  .l1{grid-area:l1;display:flex;align-items:center;gap:10px;min-width:0;min-height:28px}
  .act{grid-area:act;position:relative;z-index:1}
  .rest{grid-area:rest;display:flex;flex-direction:column;gap:7px;padding-left:21px}
  .hdot{width:11px;height:11px;border-radius:50%;flex:none}
  .name{flex:1;min-width:0;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .open .name{font-weight:700}
  .stat{flex:none;font-size:.8rem;color:var(--ink-soft)}
  .prog{display:block;height:6px;border-radius:999px;background:var(--rule);overflow:hidden}
  .prog i{display:block;height:100%;border-radius:999px}
  .l3{display:flex;align-items:center;gap:8px}
  .wdots{display:inline-flex;gap:3px;flex:none}
  .wdots i{width:12px;height:12px;border-radius:50%;box-sizing:border-box}
  .wdots i.done{background:var(--c)}
  .wdots i.missed{border:1.5px solid var(--c);opacity:.45}
  .wdots i.future{border:1.5px dashed var(--rule)}
  .wdots i.now{outline:1.5px solid var(--ink);outline-offset:1px}
  .wk{flex:1;min-width:0;font-size:.74rem;color:var(--ink-soft);white-space:nowrap}
  .amt{flex:none;font-size:.8rem}
  .chg{flex:none;font-size:.72rem;color:var(--accent)}
  .chg.down{color:var(--mark)}
  .chev{flex:none;width:12px;color:var(--ink-soft);transition:transform .15s}
  .open .chev{transform:rotate(180deg)}
  .ok{display:block;font-size:.85rem;font-weight:700;color:var(--accent)}
  .btn.sm{min-height:40px}
  .btn.primary{background:var(--accent);border-color:var(--accent);color:var(--accent-ink);font-weight:700}
  .more{display:flex;flex-direction:column;gap:12px;padding:0 0 14px}
  .note{margin:0;padding:10px 12px;border-radius:12px;background:var(--accent-soft);font-size:.86rem;line-height:1.5}
  .hint{font-size:.78rem;margin:-6px 0 0}
  .rstats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
  .rstats div{background:var(--accent-soft)}
  .daybars{display:flex;align-items:flex-end;gap:6px;height:96px}
  .daybars span{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:4px;height:100%}
  .daybars small{font-size:.7rem;color:var(--ink-soft);min-height:1em}
  .daybars i{width:100%;max-width:28px;border-radius:6px 6px 3px 3px;background:var(--c)}
  .daybars i.missed{background:var(--rule)}
  .daybars i.future{background:none;border:1.5px dashed var(--rule);box-sizing:border-box}
  .daybars b{font-size:.72rem;font-weight:400;color:var(--ink-soft)}
  .daybars .isToday b{font-weight:700;color:var(--ink)}
  .hint2{font-size:.76rem;margin:-6px 0 0}
  .more .btn{min-height:44px}
  .backRow{display:flex;align-items:center;gap:12px;width:100%;padding:12px 14px;border:1px solid var(--rule);border-radius:16px;background:var(--card);color:inherit;font:inherit;text-align:left}
  .backRow > span:first-child{flex:1;display:flex;flex-direction:column;gap:2px}
  .backRow b{font-family:var(--display);font-weight:500;font-size:1.05rem}
  .backRow .sub{font-size:.8rem}
  .go{font-size:1.4rem;color:var(--ink-soft)}
  @media (prefers-reduced-motion:reduce){.chev{transition:none}}
</style>
