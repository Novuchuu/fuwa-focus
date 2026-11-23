<script lang="ts">
  import { backStep } from './back.svelte';
  import { save } from './store.svelte';
  import { startChapter, dated } from './chapters';
  import { clock } from './clock.svelte';
  import type { Habit } from './types';

  /* Start a new chapter of a habit: a name, the day it starts, and (the first time) a name for the time before. */
  let { h, onclose }: { h: Habit; onclose: (msg?: string) => void } = $props();
  /* The phone's back gesture closes it (back.svelte.ts). */
  backStep(() => true, () => onclose());

  const first = $derived(!dated(h).length);
  const n = $derived(dated(h).length || 1);
  let name = $state('');
  let before = $state('');
  let from = $state(clock.day);
  const IDEAS = ['Book 2', 'New teacher', 'Back after a break', 'Exam prep'];

  function done() {
    const c = startChapter(h, name || `Chapter ${n + 1}`, from, before);
    save();
    onclose(`Chapter "${c.name}" started.`);
  }
</script>

<div class="eSheetBack" role="presentation" onclick={(e) => e.target === e.currentTarget && onclose()}>
  <div class="eSheet" role="dialog" aria-modal="true" aria-labelledby="chTitle">
    <span class="grab" aria-hidden="true"></span>
    <div class="sheetTop"><b id="chTitle">Start a new chapter</b><button class="close" type="button" aria-label="Close" onclick={() => onclose()}>×</button></div>
    <p class="sub">{h.name} · chapter {n + 1}</p>
    <label class="f">Name it
      <input type="text" maxlength="40" placeholder="Chapter {n + 1}" bind:value={name} />
    </label>
    <div class="pickChips">
      {#each IDEAS as i (i)}<button type="button" aria-pressed={name === i} onclick={() => (name = i)}>{i}</button>{/each}
    </div>
    {#if first}
      <label class="f">And the time before it? (optional)
        <input type="text" maxlength="40" placeholder="Chapter 1" bind:value={before} />
      </label>
    {/if}
    <label class="f">Starts
      <input type="date" max={clock.day} bind:value={from} />
    </label>
    <div class="row"><button class="btn go" type="button" onclick={done}>Start chapter {n + 1}</button></div>
  </div>
</div>

<style>
  input[type=date]{background:var(--card);border:1px solid var(--rule);border-radius:10px;padding:7px 10px;font:inherit;color:var(--ink)}
  .row .btn.go{flex:1}
</style>
