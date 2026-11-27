<script lang="ts">
  import { backStep } from './back.svelte';
  import { S, save } from './store.svelte';
  import { colorHex } from './colors';
  import { openTasks, pickedTask, pickTask, pickHabit } from './tasks';

  /*
   * What the next session counts toward: one row on the Timer that opens one sheet, tasks on top and habits
   * (with Misc) as chips below. Picking closes it.
   */
  let open = $state(false);
  backStep(() => open, () => (open = false));

  const task = $derived(pickedTask(S));
  const habit = $derived(S.habits.find((h) => h.id === S.link));
  const tasks = $derived(openTasks(S));
  const habits = $derived(S.habits.filter((h) => !h.arch || h.id === S.link));

  function choose(f: () => void) {
    f();
    save();
    open = false;
  }
</script>

<button type="button" class="pickRow" aria-haspopup="dialog" aria-label="This session I'll be focusing on: {task ? task.name : (habit?.name ?? 'Misc')}. Change" onclick={() => (open = true)}>
  {#if task}
    <span class="ring" aria-hidden="true"></span><span class="pn">{task.name}</span>
    {#if habit}<span class="sub hb"><i style="background:{colorHex(habit.color)}"></i>{habit.name}</span>{/if}
  {:else if habit}
    <i class="dot" style="background:{colorHex(habit.color)}"></i><span class="pn">{habit.name}</span>
  {:else}
    <span class="pn">Misc (nothing in particular)</span>
  {/if}
  <span class="chev" aria-hidden="true">⌄</span>
</button>

{#if open}
  <div class="eSheetBack" role="presentation" onclick={(e) => e.target === e.currentTarget && (open = false)}>
    <div class="eSheet" role="dialog" aria-modal="true" aria-labelledby="pkTitle">
      <span class="grab" aria-hidden="true"></span>
      <div class="sheetTop"><b id="pkTitle">What are you working on?</b><button class="close" type="button" aria-label="Close" onclick={() => (open = false)}>×</button></div>
      {#if tasks.length}
        <span class="cap">Tasks</span>
        <div class="tl">
          {#each tasks as t (t.id)}
            {@const h = S.habits.find((x) => x.id === t.h)}
            <button type="button" class="tr" aria-pressed={task?.id === t.id} onclick={() => choose(() => pickTask(S, t.id))}>
              <span class="ring" aria-hidden="true"></span><span class="pn">{t.name}</span>
              {#if h}<span class="sub hb"><i style="background:{colorHex(h.color)}"></i>{h.name}</span>{/if}
            </button>
          {/each}
        </div>
      {/if}
      <span class="cap">Habits</span>
      <div class="pickChips">
        {#each habits as h (h.id)}
          <button type="button" aria-pressed={!task && S.link === h.id} onclick={() => choose(() => pickHabit(S, h.id))}><i style="background:{colorHex(h.color)}"></i>{h.name}</button>
        {/each}
        <button type="button" aria-pressed={!task && !S.link} onclick={() => choose(() => pickHabit(S, ''))}>Misc</button>
      </div>
    </div>
  </div>
{/if}

<style>
  .pickRow{display:flex;align-items:center;gap:10px;width:100%;min-height:46px;padding:0 14px;border:1px solid var(--rule);border-radius:10px;background:var(--card);font:inherit;color:var(--ink);text-align:left}
  .pickRow .chev{margin-left:auto;color:var(--ink-soft)}
  .pn{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .ring{flex:none;width:16px;height:16px;border-radius:50%;border:1.5px solid var(--line)}
  .dot{flex:none;width:9px;height:9px;border-radius:50%}
  .hb{display:inline-flex;align-items:center;gap:6px;font-size:.85rem;white-space:nowrap}
  .hb i{width:8px;height:8px;border-radius:50%}
  .cap{font-size:.72rem;letter-spacing:.2em;text-transform:uppercase;color:var(--ink-soft)}
  .tl{display:flex;flex-direction:column;border:1px solid var(--rule);border-radius:14px;overflow:hidden}
  .tr{display:flex;align-items:center;gap:12px;min-height:50px;padding:0 14px;border:0;border-top:1px solid var(--rule);background:var(--card);font:inherit;color:var(--ink);text-align:left}
  .tr:first-child{border-top:0}
  .tr .pn{flex:1}
  .tr[aria-pressed="true"]{background:var(--accent-soft);font-weight:700}
</style>
