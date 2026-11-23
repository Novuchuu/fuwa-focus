<script lang="ts">
  import { S, save } from './store.svelte';
  import { clock } from './clock.svelte';
  import { day } from './dates';
  import { currentWeek, monthWeeks, gridCells, goalText, toggleDay, editHabit, minutesOn, type Week } from './habits';
  import GoalFields from './GoalFields.svelte';
  import ColorPick from './ColorPick.svelte';
  import { OTHER_COLOR, colorHex } from './colors';
  import type { Habit } from './types';
  import { LOOKS } from './looks';
  import { nameOf } from './mine.svelte';
  import { hold as holdable, type HoldOpts } from './hold.svelte';
  import { hx } from './habitUi.svelte';
  import { sameName, pairKey } from './habitMerge';

  /* builtin = the Misc card: same calendars, but no weekly goal, no rename and no delete. */
  let { h, year, month, open, ontoggle, ondelete, onarchive, builtin = false, hold = { items: () => [] } }: { h: Habit; year: number; month: number; open: boolean; ontoggle: () => void; ondelete?: () => void; onarchive?: () => void; builtin?: boolean; hold?: HoldOpts } = $props();

  let editing = $state(false);
  let asking = $state(false);
  let name = $state('');
  let goal = $state(3);
  let mins = $state<number | null>(null);
  let color = $state('sage');
  let look = $state('');

  /* Reading clock.day makes these redraw at midnight, so a window left open overnight shows the right day. */
  const td = $derived(clock.day);
  const target = $derived(builtin ? 0 : h.goal || 7);
  const weeks: Week[] = $derived.by(() => {
    void clock.day;
    return open ? monthWeeks(h, year, month) : [currentWeek(h)];
  });
  const thisWeek = $derived.by(() => {
    void clock.day;
    return currentWeek(h).count;
  });
  const cells = $derived.by(() => {
    void clock.day;
    return gridCells(h);
  });

  const tally = (w: Week): string => {
    if (!w.started) return '';
    if (builtin) return w.count ? String(w.count) : '';
    return w.count >= target ? '✓' : w.count + '/' + target;
  };

  function tap(k: string) {
    toggleDay(h, k);
    /* Clearing a day drops its minutes, so its sessions go too (Misc's are the ones with no habit). */
    if (!h.days[k]) {
      const id = builtin ? '' : h.id;
      S.sessions = S.sessions.filter((s) => s.h !== id || day(new Date(s.at)) !== k);
    }
    save();
  }
  function startEdit() {
    editing = !editing;
    asking = false;
    name = h.name;
    goal = h.goal || 7;
    mins = h.mins || null;
    color = h.color;
    look = h.look ?? '';
  }
  /* Renaming it to the name of another habit: offer to merge them instead. */
  let twin = $state<Habit | null>(null);
  function submit(e: SubmitEvent) {
    e.preventDefault();
    const v = name.trim();
    if (!v) return;
    const other = S.habits.find((x) => x.id !== h.id && sameName(x.name, v) && !sameName(h.name, v) && !S.apart[pairKey(x.id, h.id)]);
    if (other && !twin) {
      twin = other;
      return;
    }
    keepEdit(v);
  }
  function keepEdit(v = name.trim()) {
    if (twin) S.apart[pairKey(twin.id, h.id)] = Date.now();
    twin = null;
    editHabit(h, v, +goal, mins ?? 0, color);
    h.look = look;
    editing = false;
    save();
  }
  function mergeInstead() {
    if (!twin) return;
    hx.merge = { from: h.id, to: twin.id };
    twin = null;
    editing = false;
  }
  /* A hold menu's Edit opens this card's form. */
  $effect(() => {
    if (hx.edit && hx.edit === h.id) {
      hx.edit = '';
      editing = false;
      startEdit();
      requestAnimationFrame(() => document.getElementById('hc-' + h.id)?.scrollIntoView({ block: 'center' }));
    }
  });
  function scrollEnd(node: HTMLElement) {
    node.scrollLeft = node.scrollWidth;
  }
</script>

<div class="habit" id="hc-{h.id}" use:holdable={hold}>
  <div class="top">
    {#if !builtin}
      <button class="tick" aria-pressed={!!h.days[td]} aria-label="Mark {h.name} done today" onclick={() => tap(td)}>✓</button>
    {/if}
    <span class="name"><span><i class="dot" style="background:{builtin ? OTHER_COLOR : colorHex(h.color)}"></i>{h.name}</span>
      <small>
        {#if builtin}Sessions with no habit picked{:else}{goalText(target, h.mins)}{' · '}<button class="lnk" type="button" onclick={startEdit}>Edit</button>{/if}
      </small>
      {#if !builtin && h.mins > 0 && !h.days[td]}<small class="prog">{minutesOn(h, td)} of {h.mins} min today</small>{/if}
    </span>
    {#if S.view === 'cal'}
      <button class="btn sm more" type="button" aria-expanded={open} onclick={ontoggle}>{open ? 'Hide month' : 'Month'}</button>
    {:else}
      <span class="streak">{builtin ? thisWeek + ' this week' : thisWeek >= target ? 'Week goal met ✓' : thisWeek + ' of ' + target + ' this week'}</span>
    {/if}
    {#if !builtin}
      <button class="x" aria-label="Archive or delete {h.name}" onclick={() => { asking = !asking; editing = false; }}>×</button>
    {/if}
  </div>

  {#if S.view === 'cal'}
    <div class="cal">
      {#each ['S', 'M', 'T', 'W', 'T', 'F', 'S', ''] as c}<b>{c}</b>{/each}
      {#each weeks as w}
        {#each w.cells as c (c.k)}
          {#if c.blank}<i></i>{:else}
            <button type="button" class="cd" aria-pressed={c.done} data-t={c.today ? '' : undefined} data-p={c.part ? '' : undefined} disabled={c.future} aria-label="{c.k}, {c.done ? 'done' : c.part ? minutesOn(h, c.k) + ' of ' + h.mins + ' minutes' : 'not done'}" onclick={() => tap(c.k)}>{c.n}</button>
          {/if}
        {/each}
        <span class="wk" data-met={!builtin && w.count >= target ? '' : undefined}>{tally(w)}</span>
      {/each}
    </div>
  {:else}
    <div class="gridScroll" use:scrollEnd>
      <div class="hgrid">
        {#each cells as c (c.k)}<i data-l={c.level} data-t={c.today ? '' : undefined} title="{c.k}: {c.count}"></i>{/each}
      </div>
    </div>
  {/if}

  {#if editing}
    <form class="row editForm" onsubmit={submit}>
      <!-- svelte-ignore a11y_autofocus -->
      <input type="text" maxlength="40" aria-label="Habit name" style="flex:1 1 100%" bind:value={name} autofocus />
      <GoalFields bind:goal bind:mins />
      <ColorPick bind:value={color} label="Colour for {h.name}" />
      <label class="f habitLook" for="look-{h.id}">Companion for this habit
        <select id="look-{h.id}" bind:value={look}>
          <option value="">Your companion ({nameOf(S.look)})</option>
          {#each LOOKS as l (l.id)}<option value={l.id}>{l.name}</option>{/each}
          {#each S.mine.companions as c (c.id)}
            <option value={c.id}>{c.name}</option>
            {#each c.outfits as o (o.id)}<option value={o.id}>{o.name}</option>{/each}
          {/each}
        </select>
      </label>
      {#if look}<small class="sub habitLookNote">When you focus on {name || h.name}, {nameOf(look)} keeps you company.</small>{/if}
      <button class="btn sm" type="submit">Save</button>
      <button class="btn sm" type="button" onclick={() => { editing = false; twin = null; }}>Cancel</button>
      {#if twin}
        <div class="undo ask twinAsk" role="status">
          <span>You already have a habit called “{twin.name}”. Merge them instead?</span>
          <button class="btn sm" type="button" onclick={mergeInstead}>Merge</button>
          <button class="btn sm" type="button" onclick={() => keepEdit()}>Keep separate</button>
        </div>
      {:else if S.habits.length > 1}
        <button class="lnk mergeLink" type="button" onclick={() => { editing = false; hx.merge = { from: h.id }; }}>Merge into another habit…</button>
      {/if}
    </form>
  {/if}

  {#if asking}
    <div class="undo ask">
      <span>Done with "{h.name}"? Archive hides it and keeps its history. Delete moves it to Recently deleted.</span>
      {#if onarchive}<button class="btn sm" type="button" onclick={onarchive}>Archive</button>{/if}
      <button class="btn sm del" type="button" onclick={ondelete}>Delete</button>
      <button class="btn sm" type="button" onclick={() => (asking = false)}>Keep</button>
    </div>
  {/if}
</div>
