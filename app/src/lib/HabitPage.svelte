<script lang="ts">
  import { tick } from 'svelte';
  import { S } from './store.svelte';
  import { clock } from './clock.svelte';
  import { day } from './dates';
  import { goalText } from './habits';
  import { weeksOf, metricOf, goalLine, pastStats, daysOf, sundayOf, keyOf, addDays, type Track } from './together';
  import { shortDate, dayDate, timeOf, plural } from './fmt';
  import WeekChart from './WeekChart.svelte';
  import SessionSheet from './SessionSheet.svelte';
  import ChapterSheet from './ChapterSheet.svelte';
  import { spans, chapterOn, removeChapter, renameChapter } from './chapters';
  import { save } from './store.svelte';
  import { editSession } from './sessions';
  import { trashSession, restore as restoreTrashed } from './trash';
  import { activeHabits } from './habits';
  import { colorHex } from './colors';

  /*
   * One habit on its own page, from the week recap. The session list below the chart covers exactly the weeks
   * the chart shows, so every point on the line can be traced to the sessions behind it.
   */
  let { t, onback, onstart }: { t: Track; onback: () => void; onstart: (id: string) => void } = $props();

  const RANGES = [
    [8, '8 weeks'],
    [26, '6 months'],
    [52, 'Year']
  ] as const;
  let span = $state<number>(8);
  let picked = $state<number | null>(null);
  let top: HTMLElement;

  const td = $derived(clock.day);
  const weeks = $derived.by(() => {
    void clock.day;
    return weeksOf(t, span, td);
  });
  const metric = $derived(metricOf(weeks));
  const stats = $derived(pastStats(weeks, metric));
  const now = $derived(weeks[weeks.length - 1]);
  const shown = (v: number): string => (metric === 'min' ? v + ' min' : plural(v, 'day'));
  const habit = $derived(S.habits.find((h) => h.id === t.id));

  /* The list, newest week first. Weeks with nothing in them stay, so the list lines up with the chart. */
  const groups = $derived.by(() => {
    void S.sessions.length;
    const entries = daysOf(t, S.sessions, day(weeks[0].start), td);
    return weeks
      .map((w) => {
        const from = day(w.start);
        const to = day(addDays(w.start, 6));
        return { w, entries: entries.filter((e) => e.k >= from && e.k <= to) };
      })
      .reverse();
  });
  const early = $derived(groups.some((g) => g.entries.some((e) => e.items.some((i) => i.kind === 'earlier'))));
  const count = $derived(groups.reduce((a, g) => a + g.entries.reduce((b, e) => b + e.items.filter((i) => i.kind === 'timer').length, 0), 0));

  /* This week next to last week, day by day (minutes only). */
  const sunday = $derived(sundayOf(keyOf(td)));
  const pairs = $derived(
    Array.from({ length: 7 }, (_, i) => {
      const k = day(addDays(sunday, i));
      return { k, label: 'SMTWTFS'[i], now: k > td ? 0 : t.minOn(k), last: t.minOn(day(addDays(sunday, i - 7))), future: k > td };
    })
  );
  const pairMax = $derived(Math.max(1, ...pairs.map((p) => Math.max(p.now, p.last))));

  function label(k: string): string {
    if (k === td) return 'Today';
    if (k === day(addDays(keyOf(td), -1))) return 'Yesterday';
    return dayDate(keyOf(k));
  }
  function setSpan(n: number) {
    span = n;
    picked = null;
  }
  /* Picking a week on the chart brings its part of the list into view. */
  $effect(() => {
    if (picked === null) return;
    const id = 'wk-' + day(weeks[picked].start);
    tick().then(() => document.getElementById(id)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }));
  });
  $effect(() => {
    top?.scrollIntoView({ block: 'start' });
  });

  /* Chapters (experimental): shown when switched on and the habit has some, or to start the first. */
  let chapterSheet = $state(false);
  let chEdit = $state('');
  let chName = $state('');
  const chOn = $derived(S.labs.chapters && !!habit);
  const chList = $derived(habit && chOn ? spans(habit, S.notes, td) : []);
  const chNow = $derived(habit && chOn ? chapterOn(habit, td) : null);
  const span2 = (from: string, to: string) => `${shortDate(keyOf(from))} – ${to ? shortDate(keyOf(to)) : 'now'}`;

  /* Editing sessions: the sheet, and Undo for the last change made from this page. */
  let sheet = $state<{ id: string } | null>(null);
  let undo = $state<{ text: string; back: () => void } | null>(null);
  let note = $state('');
  /* Misc: the session whose "Which habit was it?" chips are open. */
  let sorting = $state('');
  const sortable = $derived(activeHabits(S.habits));

  function closeSheet(msg?: string) {
    sheet = null;
    undo = null;
    note = msg ?? '';
  }
  function del(id: string) {
    const tid = trashSession(S, id);
    sheet = null;
    save();
    note = '';
    if (tid) undo = { text: 'Session deleted.', back: () => restoreTrashed(S, tid) };
  }
  function sortInto(id: string, h: string) {
    const name = S.habits.find((x) => x.id === h)?.name ?? '';
    editSession(S, id, { h });
    sorting = '';
    save();
    note = '';
    undo = { text: `Moved to ${name}.`, back: () => editSession(S, id, { h: '' }) };
  }
  function doUndo() {
    if (!undo) return;
    undo.back();
    undo = null;
    save();
  }
</script>

<div class="page" bind:this={top}>
  <button type="button" class="back" onclick={onback}>‹ All together</button>
  <div class="title">
    <i class="hdot" style="background:{t.color}"></i>
    <h2>{t.name}</h2>
    <span class="sub">{habit ? goalText(habit.goal, habit.mins) : 'Sessions with no habit picked'}</span>
    {#if chNow}<span class="chNow" style="color:{t.color}">❦ {chNow.name}</span>{/if}
  </div>
  {#if t.id}<button type="button" class="btn go" onclick={() => onstart(t.id)}>Start {t.name}</button>{/if}

  <div class="card">
    <div class="seg" role="group" aria-label="How far back">
      {#each RANGES as [n, name] (n)}
        <button type="button" aria-pressed={span === n} onclick={() => setSpan(n)}>{name}</button>
      {/each}
    </div>
    <p class="sub cap">{metric === 'min' ? 'Minutes' : 'Days'} each week{picked === null ? ' · tap a week to jump to it' : ''}</p>
    <WeekChart {weeks} {metric} goal={goalLine(t, metric)} color={t.color} name={t.name} bind:picked />
    <div class="rstats">
      <div><b>{now.days}{t.goal ? '/' + t.goal : ''}</b><span>days this week</span></div>
      {#if stats.soFar}
        <div><b>{now.min} min</b><span>this week so far</span></div>
        <div><b>{t.minOn(td)} min</b><span>today</span></div>
      {:else}
        <div><b>{shown(stats.avg)}</b><span>avg a week</span></div>
        <div><b>{shown(stats.best)}</b><span>best week</span></div>
      {/if}
    </div>
  </div>

  {#if chOn && habit}
    <div class="card chapters">
      <div class="cap2"><h3>Chapters</h3><span class="sub">Experimental</span></div>
      {#each chList as sp (sp.c.id)}
        <div class="chRow" class:now={chNow?.id === sp.c.id} style="--c:{t.color}">
          <span class="chIc" aria-hidden="true">{chNow?.id === sp.c.id ? '❦' : '❧'}</span>
          {#if chEdit === sp.c.id}
            <input type="text" maxlength="40" aria-label="Chapter name" bind:value={chName} />
            <button class="btn sm" type="button" onclick={() => { renameChapter(habit, sp.c.id, chName); chEdit = ''; save(); }}>Save</button>
            <button class="btn sm danger" type="button" onclick={() => { removeChapter(S, habit, sp.c.id); chEdit = ''; save(); }}>Remove</button>
          {:else}
            <span class="chWhat"><b>{sp.c.name}</b><small class="sub">{sp.c.merged ? `Notes moved in on ${shortDate(keyOf(sp.c.from))}` : span2(sp.from, sp.to)} · {sp.c.merged ? plural(sp.notes, 'note') : `${sp.min} min · ${plural(sp.days, 'day')}`}</small></span>
            <button class="more" type="button" aria-label="Rename or remove {sp.c.name}" onclick={() => { chEdit = sp.c.id; chName = sp.c.name; }}>⋯</button>
          {/if}
        </div>
      {:else}
        <p class="sub">Split {t.name} into chapters, like Book 1 and Book 2.</p>
      {/each}
      <button class="addCh" type="button" onclick={() => (chapterSheet = true)}>＋ Start a new chapter</button>
    </div>
  {/if}

  {#if metric === 'min'}
    <div class="card">
      <div class="cap2 sub"><span>This week next to last week</span><span class="key"><i class="last"></i>last <i style="background:{t.color}"></i>this</span></div>
      <div class="pairs" role="img" aria-label="Minutes each day. {pairs.map((p) => p.label + ': this week ' + (p.future ? 'still to come' : p.now) + ', last week ' + p.last).join('; ')}">
        {#each pairs as p (p.k)}
          <div class:isToday={p.k === td}>
            <span class="pbars">
              <i class="last" style="height:{(p.last / pairMax) * 72}px"></i>
              <i class:future={p.future} style="height:{p.future ? 72 : (p.now / pairMax) * 72}px;background:{p.future ? 'none' : t.color}"></i>
            </span>
            <b>{p.label}</b>
          </div>
        {/each}
      </div>
    </div>
  {/if}

  <div class="card list">
    <div class="cap2"><h3>Every session</h3><button type="button" class="addOne" onclick={() => (sheet = { id: '' })}>＋ Add one</button></div>
    <p class="sub cnt">{plural(count, 'session')} in {RANGES.find(([n]) => n === span)?.[1].toLowerCase()}</p>
    <div class="undo" aria-live="polite">
      {#if undo}<span>{undo.text}</span><button class="btn sm" type="button" onclick={doUndo}>Undo</button>
      {:else if note}<span>{note}</span>{/if}
    </div>
    {#each groups as g (g.w.start.getTime())}
      <section id="wk-{day(g.w.start)}" class:picked={picked !== null && weeks[picked] === g.w}>
        <h4>
          <span>{g.w.partial ? 'This week' : 'Week of ' + shortDate(g.w.start)}</span>
          <span class="sub">{g.w.min} min · {plural(g.w.days, 'day')}{t.goal ? ' of ' + t.goal : ''}</span>
        </h4>
        {#each g.entries as e (e.k)}
          <div class="dayRow">
            <span class="d">{label(e.k)}</span>
            <ul>
              {#each e.items as it, i (i)}
                <li class:sess={it.kind === 'timer'}>
                  {#if it.kind === 'timer' && it.start}
                    <span class="when">{timeOf(it.start)}{#if it.added}<small class="sub"> · added afterwards</small>{/if}</span><b>{it.min} min</b>
                    {#if it.id}<button type="button" class="more" aria-label="Edit the {timeOf(it.start)} session" onclick={() => (sheet = { id: it.id! })}>⋯</button>{/if}
                    {#if !t.id && it.id && sortable.length}
                      {#if sorting === it.id}
                        <span class="sortChips pickChips" role="group" aria-label="Which habit was it?">
                          {#each sortable as x (x.id)}<button type="button" onclick={() => sortInto(it.id!, x.id)}><i style="background:{colorHex(x.color)}"></i>{x.name}</button>{/each}
                        </span>
                      {:else}
                        <button type="button" class="which" onclick={() => (sorting = it.id!)}>Which habit was it? ›</button>
                      {/if}
                    {/if}
                  {:else if it.kind === 'earlier'}<span class="sub">time not kept</span><b>{it.min} min</b>
                  {:else}<span class="sub">ticked by hand</span><b>✓</b>{/if}
                </li>
              {/each}
            </ul>
          </div>
        {:else}
          <p class="sub none">Nothing this week</p>
        {/each}
      </section>
    {/each}
    {#if early}<p class="sub foot">Days from before the app kept each session show their total, without a time.</p>{/if}
  </div>
</div>
{#if chapterSheet && habit}
  <ChapterSheet h={habit} onclose={(m) => { chapterSheet = false; if (m) note = m; }} />
{/if}
{#if sheet}
  <SessionSheet id={sheet.id} habit={t.id} onclose={closeSheet} ondelete={del} />
{/if}

<style>
  .page{display:flex;flex-direction:column;gap:14px;scroll-margin-top:72px}
  .back{align-self:flex-start;min-height:44px;margin:-6px 0 -8px -8px;padding:0 8px;border:0;background:none;color:var(--accent);font:inherit;font-size:.92rem}
  .title{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
  .title h2{font-size:1.6rem;flex:1;min-width:0}
  .title .sub{flex-basis:100%;padding-left:26px}
  .hdot{width:16px;height:16px;border-radius:50%;flex:none}
  .btn.go{flex:none}
  .card{display:flex;flex-direction:column;gap:10px;padding:12px 14px;border:1px solid var(--rule);border-radius:16px;background:var(--card)}
  .cap{font-size:.78rem}
  .cap2{display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-size:.8rem}
  .cap2 h3{margin:0;font-family:var(--display);font-weight:500;font-size:1.05rem}
  .key{display:inline-flex;align-items:center;gap:5px}
  .key i{display:inline-block;width:9px;height:9px;border-radius:2px}
  .key i + i{margin-left:6px}
  .rstats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
  .rstats div{display:flex;flex-direction:column;padding:9px 11px;border-radius:12px;background:var(--accent-soft)}
  .rstats b{font-family:var(--display);font-weight:500;font-size:1.1rem}
  .rstats span{font-size:.74rem;color:var(--ink-soft)}
  .pairs{display:flex}
  .pairs > div{flex:1;display:flex;flex-direction:column;align-items:center;gap:4px}
  .pairs b{font-size:.72rem;font-weight:400;color:var(--ink-soft)}
  .pairs .isToday b{font-weight:700;color:var(--ink)}
  .pbars{height:72px;display:flex;align-items:flex-end;gap:3px}
  .pbars i{width:10px;border-radius:3px}
  i.last{background:var(--rule)}
  .pbars i.future{border:1px dashed var(--rule);box-sizing:border-box}
  .list{gap:0}
  .list .cap2{padding-bottom:6px}
  section{padding:8px 0;border-top:1px solid var(--rule);scroll-margin-top:72px}
  section.picked h4 span:first-child{color:var(--accent)}
  h4{display:flex;justify-content:space-between;gap:8px;margin:0 0 4px;font-size:.88rem;font-weight:700}
  h4 .sub{font-weight:400;font-size:.78rem}
  .dayRow{display:flex;gap:10px;padding:5px 0;font-size:.86rem}
  .d{width:96px;flex:none}
  ul{list-style:none;margin:0;padding:0;flex:1;display:flex;flex-direction:column;gap:3px}
  li{display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap}
  li .when{flex:1}
  .more{width:36px;height:36px;margin:-6px -8px -6px 0;border:0;background:none;color:var(--ink-soft);font-size:1.1rem;border-radius:50%}
  .which{flex-basis:100%;text-align:left;border:0;background:none;padding:2px 0 4px;color:var(--accent);font-size:.82rem}
  .sortChips{flex-basis:100%;padding-bottom:6px}
  .addOne{border:0;border-radius:999px;background:var(--accent-soft);padding:7px 12px;font-weight:700;font-size:.82rem}
  .cnt{font-size:.78rem;margin-top:-4px}
  .chNow{flex-basis:100%;padding-left:26px;font-weight:700;font-size:.88rem}
  .chRow{display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:14px;border:1px solid var(--rule);flex-wrap:wrap}
  .chRow.now{border:1.5px solid var(--c);background:color-mix(in srgb,var(--c) 10%,transparent)}
  .chRow input{flex:1;min-width:120px}
  .chIc{color:var(--c);font-family:var(--display);font-size:1.1rem;width:20px}
  .chWhat{flex:1;display:flex;flex-direction:column;min-width:0}
  .addCh{align-self:center;border:0;background:none;color:var(--accent);font-weight:700;padding:8px;font-size:.9rem}
  li b{font-weight:500}
  .none{font-size:.8rem;padding:2px 0 4px}
  .foot{font-size:.74rem;padding-top:8px;border-top:1px solid var(--rule)}
</style>
