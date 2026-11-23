<script lang="ts">
  import { S, save } from './store.svelte';
  import { MONTHS } from './dates';
  import { clock } from './clock.svelte';
  import { newHabit, archiveHabit, unarchiveHabit } from './habits';
  import { colorHex } from './colors';
  import { dayDate } from './fmt';
  import { trashHabit, restore as restoreTrashed } from './trash';
  import { nextColor } from './colors';
  import GoalFields from './GoalFields.svelte';
  import HabitCard from './HabitCard.svelte';
  import { pose } from './mine.svelte';
  import AllHabits from './AllHabits.svelte';
  import type { Habit } from './types';
  import HabitMergeSheet from './HabitMergeSheet.svelte';
  import { hx } from './habitUi.svelte';
  import { moveTo, type HoldItem, type HoldOpts } from './hold.svelte';
  import { sameNamedPair, keeper, pairKey } from './habitMerge';

  /** ontimer: show the Timer screen (a habit was started from the All habits view). */
  let { ontimer }: { ontimer: () => void } = $props();
  /*
   * All together is what Habits opens on each time the app starts; Edit habits is for adding, editing and
   * filling in days. The choice is kept while the app is open (this panel stays mounted), not saved.
   */
  let editing = $state(false);

  /** Months back from the current one; shared by every open calendar. */
  let calOff = $state(0);
  let open = $state<Record<string, boolean>>({});
  let undo = $state<{ id: string; name: string } | null>(null);
  let newName = $state('');
  let newGoal = $state(3);
  let newMins = $state<number | null>(null);

  const base = $derived.by(() => {
    void clock.day;
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() + calOff);
    return d;
  });
  /* Misc is not a real habit: it wraps the per-day count of sessions that had no habit picked. */
  const misc: Habit = $derived({ id: 'misc', name: 'Misc', color: '', goal: 0, mins: 0, days: S.misc, min: {}, look: '', arch: 0, hide: 0, ch: [] });
  const hasMisc = $derived(Object.keys(S.misc).length > 0);
  const anyOpen = $derived(S.habits.some((h) => open[h.id]) || (hasMisc && !!open.misc));

  function add(e: SubmitEvent) {
    e.preventDefault();
    const v = newName.trim();
    if (!v) return;
    const h = newHabit(v, +newGoal, newMins, nextColor(S.habits));
    S.habits.push(h);
    if (!S.link) S.link = h.id;
    newName = '';
    newMins = null;
    undo = null;
    save();
  }
  /* Deleting moves the habit to Recently deleted (trash.ts); Undo brings it straight back from there. */
  function del(h: Habit) {
    const id = trashHabit(S, h.id);
    if (!id) return;
    undo = { id, name: h.name };
    archUndo = null;
    save();
  }
  let archUndo = $state<{ id: string; name: string } | null>(null);
  const archived = $derived(S.habits.filter((x) => x.arch));
  function archive(h: Habit) {
    archiveHabit(h);
    if (S.link === h.id) S.link = '';
    undo = null;
    archUndo = { id: h.id, name: h.name };
    save();
  }
  /* What holding a habit offers (the same things as its Edit link and × button). */
  function itemsFor(h: Habit): HoldItem[] {
    return [
      { icon: '✎', label: 'Edit', run: () => { editing = true; hx.edit = h.id; } },
      { icon: '⇄', label: 'Merge into another habit…', run: () => (hx.merge = { from: h.id }) },
      { icon: '▣', label: 'Archive', run: () => archive(h) },
      { icon: '🗑', label: 'Delete', danger: true, run: () => del(h) }
    ];
  }
  /* Holding and dragging a habit moves it in the list (and on the Notebook shelf, which follows this order). */
  const holdFor = (h: Habit): HoldOpts => ({ label: h.name, items: () => itemsFor(h), drag: { group: 'habits', id: h.id, move: (id, to) => moveTo(S.habits, id, to), done: save } });
  $effect(() => {
    if (hx.editView) editing = true;
  });

  /* Two habits with the same name (often from syncing): ask once whether they're the same. */
  const twin = $derived(sameNamedPair(S));
  function mergeTwins() {
    if (!twin) return;
    const [keep, other] = keeper(twin[0], twin[1]);
    hx.merge = { from: other.id, to: keep.id };
  }
  function keepApart() {
    if (!twin) return;
    S.apart[pairKey(twin[0].id, twin[1].id)] = Date.now();
    save();
  }
  function undoMerge() {
    if (!hx.merged) return;
    restoreTrashed(S, hx.merged.trash);
    hx.merged = null;
    save();
  }

  function restore() {
    if (!undo) return;
    restoreTrashed(S, undo.id);
    undo = null;
    save();
  }
</script>

<HabitMergeSheet />
<section class="panel" id="p-habits" aria-label="Habits">
  <div class="seg" role="group" aria-label="Habits screen">
    <button type="button" aria-pressed={!editing} onclick={() => (editing = false)}>All together</button>
    <button type="button" aria-pressed={editing} onclick={() => (editing = true)}>Edit habits</button>
  </div>
  {#if !editing}
  <AllHabits {ontimer} holdFor={(id) => { const h = S.habits.find((x) => x.id === id); return h ? holdFor(h) : null; }}>
    {#snippet before()}
      {#if twin}
        <div class="twins" role="status">
          <b>Two habits called “{twin[0].name}”</b>
          <span class="sub">Are they the same habit? Merging keeps all the days, minutes and notes of both.</span>
          <div class="row"><button class="btn go" type="button" onclick={mergeTwins}>Merge them</button><button class="btn" type="button" onclick={keepApart}>Keep separate</button></div>
        </div>
      {/if}
      {#if hx.merged}
        <div class="undo" aria-live="polite"><span>{hx.merged.text}</span><button class="btn sm" type="button" onclick={undoMerge}>Undo</button></div>
      {/if}
    {/snippet}
  </AllHabits>
  {:else}
  <div>
    <h2>Habits</h2>
    <details class="how">
      <summary>How this works</summary>
      <p class="sub">
        {#if S.view === 'cal'}
          Tap a day to tick it. A ring means partway to the day's minutes.
        {:else}
          The last 17 weeks. Darker means more sessions.
        {/if}
      </p>
    </details>
  </div>

  <div class="row">
    <div class="seg" role="group" aria-label="Habit view" style="flex:0 1 240px">
      <button aria-pressed={S.view === 'cal'} onclick={() => { S.view = 'cal'; save(); }}>Calendars</button>
      <button aria-pressed={S.view === 'grid'} onclick={() => { S.view = 'grid'; save(); }}>Grid</button>
    </div>
    {#if S.view === 'cal' && anyOpen}
      <div class="monthNav">
        <button class="x" aria-label="Previous month" onclick={() => calOff--}>‹</button>
        <span>{MONTHS[base.getMonth()]} {base.getFullYear()}</span>
        <button class="x" aria-label="Next month" disabled={calOff >= 0} onclick={() => calOff++}>›</button>
      </div>
    {/if}
  </div>

  <div id="habits" data-view={S.view}>
    {#each S.habits.filter((x) => !x.arch) as h (h.id)}
      <HabitCard {h} hold={holdFor(h)} year={base.getFullYear()} month={base.getMonth()} open={!!open[h.id]} ontoggle={() => (open[h.id] = !open[h.id])} ondelete={() => del(h)} onarchive={() => archive(h)} />
    {:else}
      <div class="empty">
        <img src={pose(S.look, 'reading')} alt="" width="140" height="140" />
        <p class="sub">No habits yet. Add one below.</p>
      </div>
    {/each}
    {#if hasMisc}
      <HabitCard h={misc} builtin year={base.getFullYear()} month={base.getMonth()} open={!!open.misc} ontoggle={() => (open.misc = !open.misc)} />
    {/if}
  </div>

  <div class="undo" aria-live="polite">
    {#if hx.merged}
      <span>{hx.merged.text}</span>
      <button class="btn sm" type="button" onclick={undoMerge}>Undo</button>
    {:else if undo}
      <span>Deleted "{undo.name}".</span>
      <button class="btn sm" type="button" onclick={restore}>Undo</button>
    {:else if archUndo}
      <span>Archived "{archUndo.name}". It's under Archived below.</span>
      <button class="btn sm" type="button" onclick={() => { const h = S.habits.find((x) => x.id === archUndo?.id); if (h) unarchiveHabit(h); archUndo = null; save(); }}>Undo</button>
    {/if}
  </div>

  {#if archived.length}
    <details class="archived">
      <summary>Archived ({archived.length})</summary>
      <ul>
        {#each archived as h (h.id)}
          <li>
            <i class="adot" style="background:{colorHex(h.color)}"></i>
            <span class="an">{h.name}<small class="sub">Archived {dayDate(new Date(h.arch))} · history and notes kept</small></span>
            <button class="btn sm" type="button" onclick={() => { unarchiveHabit(h); save(); }}>Bring back</button>
          </li>
        {/each}
      </ul>
    </details>
  {/if}

  <form class="row" onsubmit={add}>
    <input type="text" placeholder="What? e.g. Read 10 pages" maxlength="40" aria-label="Habit name" style="flex:1 1 180px" bind:value={newName} />
    <GoalFields bind:goal={newGoal} bind:mins={newMins} />
    <button class="btn" type="submit">Add habit</button>
  </form>
  {/if}


</section>
