<script lang="ts">
  import { S } from './store.svelte';
  import { clock } from './clock.svelte';
  import { totals, weeklyMinutes, weekdayAverages, lastDays, WEEKDAYS, habitByDay, programByDay, BY_DAY } from './insights';
  import { topApps, prettyApp, spanText } from './apps';
  import { dayDate } from './fmt';
  import { colorHex } from './colors';

  /*
   * "Looking back", opened from the last row of All together: what the habit list and habit pages don't show.
   * All-time totals, all habits' last twelve weeks, which weekdays carry the most, each habit and each
   * program day by day, and (desktop, if switched on) apps.
   */
  const all = $derived(totals(S.log));
  const weeks = $derived.by(() => (void clock.day, weeklyMinutes(S.log)));
  const weekMax = $derived(Math.max(1, ...weeks.map((w) => w.min)));
  const byDay = $derived.by(() => (void clock.day, weekdayAverages(S.log)));
  const dayMax = $derived(Math.max(1, ...byDay));
  const best = $derived(byDay.indexOf(Math.max(...byDay)));
  const apps = $derived.by(() => (void clock.day, S.track ? topApps(S.apps, lastDays(30)) : []));
  const appMax = $derived(Math.max(1, ...apps.map((a) => a.secs)));
  const days = $derived.by(() => (void clock.day, lastDays(BY_DAY)));
  const habits = $derived(habitByDay(S.habits, days));
  const programs = $derived(S.track ? programByDay(S.apps, days) : []);
  const bar = (v: number, max: number) => (v ? Math.max(6, Math.round((v / max) * 54)) : 3);
  const when = (k: string): string => {
    const [y, m, d] = k.split('-').map(Number);
    return dayDate(new Date(y, (m || 1) - 1, d || 1));
  };
  const width = (v: number, max: number) => Math.max(4, Math.round((v / Math.max(1, max)) * 100));
</script>

{#if all.sessions > 0}
  <h2>Looking back</h2>
  <div class="tiles">
    <div class="tile"><b>{spanText(all.min * 60)}</b><span>focused in all</span></div>
    <div class="tile"><b>{all.sessions}</b><span>{all.sessions === 1 ? 'session' : 'sessions'}</span></div>
    <div class="tile"><b>{all.days}</b><span>{all.days === 1 ? 'day focused' : 'days focused'}</span></div>
  </div>

  <div class="week">
    <h3>The last twelve weeks</h3>
    <div class="bars wide" role="img" aria-label="Minutes focused per week, oldest first: {weeks.map((w) => w.min).join(', ')}">
      {#each weeks as w, i (w.start)}
        <div class="bar" data-t={w.current ? '' : undefined} title="Week of {w.label}: {w.min} min">
          <span>{w.min || ''}</span>
          <i style="height:{bar(w.min, weekMax)}px"></i>
          <b>{i % 3 === 0 || w.current ? w.label : ''}</b>
        </div>
      {/each}
    </div>
  </div>

  <div class="week">
    <h3>Your usual week</h3>
    <div class="bars" role="img" aria-label="Average minutes by weekday, Sunday first: {byDay.join(', ')}">
      {#each byDay as m, i}
        <div class="bar" data-t={i === best && m ? '' : undefined}>
          <span>{m || ''}</span>
          <i style="height:{bar(m, dayMax)}px"></i>
          <b>{'SMTWTFS'[i]}</b>
        </div>
      {/each}
    </div>
    <p class="sub">Average minutes a day over the last 8 weeks.{#if byDay[best]}{' '}{WEEKDAYS[best]} carry the most.{/if}</p>
  </div>

  {#if habits.length}
    <div class="week">
      <h3>Each habit, by day</h3>
      <p class="sub">Minutes over the last {BY_DAY} days.</p>
      {#each habits as h (h.id)}
        {@const max = Math.max(...h.days.map((d) => d.min))}
        <p class="insName"><i style="background:{colorHex(h.color)}"></i><span>{h.name}</span></p>
        {#each h.days as d (d.day)}
          <div class="appRow">
            <span class="appName">{when(d.day)}</span>
            <span class="appBar"><i style="width:{width(d.min, max)}%"></i></span>
            <span class="appTime">{spanText(d.min * 60)}</span>
          </div>
        {/each}
      {/each}
    </div>
  {/if}

  {#if programs.length}
    <div class="week apps">
      <h3>Each program, by day</h3>
      <p class="sub">Time in front during focus, over the last {BY_DAY} days.</p>
      {#each programs as p (p.name)}
        {@const max = Math.max(...p.days.map((d) => d.secs))}
        <p class="insName"><span>{prettyApp(p.name)}</span></p>
        {#each p.days as d (d.day)}
          <div class="appRow">
            <span class="appName">{when(d.day)}</span>
            <span class="appBar"><i style="width:{width(d.secs, max)}%"></i></span>
            <span class="appTime">{spanText(d.secs)}</span>
          </div>
        {/each}
      {/each}
    </div>
  {/if}

  {#if apps.length}
    <div class="week apps">
      <h3>Apps during focus, last 30 days</h3>
      {#each apps as a (a.name)}
        <div class="appRow">
          <span class="appName">{prettyApp(a.name)}</span>
          <span class="appBar"><i style="width:{Math.max(3, Math.round((a.secs / appMax) * 100))}%"></i></span>
          <span class="appTime">{spanText(a.secs)}</span>
        </div>
      {/each}
    </div>
  {/if}
{/if}

<style>
  .insName{display:flex;align-items:center;gap:8px;margin:8px 0 0;font-size:.9rem;font-weight:700;color:var(--ink);min-width:0}
  .insName i{width:8px;height:8px;border-radius:50%;flex:none}
  .insName span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
</style>
