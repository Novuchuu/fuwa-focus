<script lang="ts">
  import { backStep } from './back.svelte';
  import { S, save } from './store.svelte';
  import { T, toggle } from './timer.svelte';
  import { pose } from './mine.svelte';
  import Overview from './Overview.svelte';
  import HabitPage from './HabitPage.svelte';
  import Insights from './Insights.svelte';
  import TasksSection from './TasksSection.svelte';
  import { pickTask, pickHabit } from './tasks';
  import type { Track } from './together';
  import type { Snippet } from 'svelte';
  import type { HoldOpts } from './hold.svelte';

  /* All together: the overview, or one of the pages it opens (a habit's own page, or Looking back). */
  /* holdFor: what holding a habit's row offers; before: shown above the list (the same-name question, Undo). */
  let { ontimer, holdFor, before }: { ontimer: () => void; holdFor?: (id: string) => HoldOpts | null; before?: Snippet } = $props();
  let page = $state<{ habit: Track } | { back: true } | null>(null);
  backStep(() => page !== null, () => close());
  let open = $state<string | null>(null);
  let from: string | null = null;
  let top = $state<HTMLElement>();

  /*
   * Start a habit: it becomes the one the timer counts toward, and the timer starts. If a session is already
   * under way it is left alone (its minutes already belong to the habit it was started for); the button
   * just goes to the timer.
   */
  function start(id: string) {
    const idle = !T.running && !T.began;
    if (idle) {
      pickHabit(S, id);
      save();
    }
    ontimer();
    if (idle && T.mode === 'focus') toggle();
  }
  /* The same for a task: the timer counts toward it (and its habit, if it has one). */
  function startTask(id: string) {
    const idle = !T.running && !T.began;
    if (idle) {
      pickTask(S, id);
      save();
    }
    ontimer();
    if (idle && T.mode === 'focus') toggle();
  }
  function openHabit(t: Track) {
    from = `[data-track="${t.id || 'misc'}"]`;
    page = { habit: t };
  }
  function openBack() {
    from = '.backRow';
    page = { back: true };
    requestAnimationFrame(() => top?.scrollIntoView({ block: 'start' }));
  }
  function close() {
    page = null;
    /* Land back where the page was opened from. */
    const sel = from;
    requestAnimationFrame(() => sel && document.querySelector(sel)?.scrollIntoView({ block: 'center' }));
  }
</script>

{#if page && 'habit' in page}
  <HabitPage t={page.habit} onback={close} onstart={start} />
{:else if page}
  <div class="backPage" bind:this={top}>
    <button type="button" class="backLink" onclick={close}>‹ All together</button>
    <Insights />
  </div>
{:else if !S.habits.length && !Object.keys(S.misc).length}
  <div class="empty">
    <img src={pose(S.look, 'reading')} alt="" width="140" height="140" />
    <p class="sub">No habits yet. Add one under "Edit habits".</p>
  </div>
  <TasksSection onstart={startTask} />
{:else}
  <Overview onstart={start} ontask={startTask} onopen={openHabit} onback={openBack} bind:open {holdFor} {before} />
{/if}

<style>
  .backPage{display:flex;flex-direction:column;gap:14px;scroll-margin-top:72px}
  .backLink{align-self:flex-start;min-height:44px;margin:-6px 0 -8px -8px;padding:0 8px;border:0;background:none;color:var(--accent);font:inherit;font-size:.92rem}
</style>
