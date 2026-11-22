<script lang="ts">
  import { S } from './store.svelte';
  import { clock } from './clock.svelte';
  import { totals, weeklyMinutes, weekdayAverages, lastDays, WEEKDAYS } from './insights';
  import { topApps, prettyApp, spanText } from './apps';

  /*
   * "Looking back", opened from the last row of All together: what the habit list and habit pages don't show.
   * All-time totals, all habits' last twelve weeks, which weekdays carry the most, and (desktop, if switched on)
   * apps. Each habit's own numbers are in its row on All together, so they are not repeated here.
   */
  const all = $derived(totals(S.log));
  const weeks = $derived.by(() => (void clock.day, weeklyMinutes(S.log)));
  const weekMax = $derived(Math.max(1, ...weeks.map((w) => w.min)));
  const byDay = $derived.by(() => (void clock.day, weekdayAverages(S.log)));
  const dayMax = $derived(Math.max(1, ...byDay));
  const best = $derived(byDay.indexOf(Math.max(...byDay)));
  const apps = $derived.by(() => (void clock.day, S.track ? topApps(S.apps, lastDays(30)) : []));
  const appMax = $derived(Math.max(1, ...apps.map((a) => a.secs)));
  const bar = (v: number, max: number) => (v ? Math.max(6, Math.round((v / max) * 54)) : 3);
</script>

{#if all.sessions > 0}
  <h2>Looking back</h2>
  <div class="tiles">
    <div class="tile"><b>{spanText(all.min * 60)}</b><span>focused in all</span></div>
    <div class="tile"><b>{all.sessions}</b><span>{all.sessions === 1 ? 'session' : 'sessions'}</span></div>
    <div class="tile"><b>{all.days}</b><span>{all.days === 1 ? 'day you showed up' : 'days you showed up'}</span></div>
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
