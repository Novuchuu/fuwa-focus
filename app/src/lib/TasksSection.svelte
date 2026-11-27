<script lang="ts">
  import { S, save } from './store.svelte';
  import { T } from './timer.svelte';
  import { colorHex } from './colors';
  import { openTasks, doneTasks, taskMinutes, setDone, removeTask, restoreTask } from './tasks';
  import { mins } from './fmt';
  import TaskSheet from './TaskSheet.svelte';
  import type { Task } from './types';

  /* Tasks in All together, above the habits: tick one off, Start it, or tap its name to change it. */
  let { onstart }: { onstart: (id: string) => void } = $props();

  let sheet = $state<{ id: string } | null>(null);
  let showDone = $state(false);
  /* The last tick or delete, so it can be taken back. */
  let undo = $state<{ text: string; back: () => void } | null>(null);
  const busy = $derived(T.running || T.began);

  const open = $derived(openTasks(S));
  const finished = $derived(doneTasks(S));

  function habitOf(t: Task) {
    return S.habits.find((h) => h.id === t.h);
  }
  function tick(t: Task) {
    const was = t.done;
    setDone(S, t.id, !was);
    undo = was ? null : { text: `"${t.name}" done.`, back: () => setDone(S, t.id, false) };
    save();
  }
  function del(id: string) {
    sheet = null;
    const u = removeTask(S, id);
    if (u) undo = { text: `Deleted "${u.t.name}".`, back: () => restoreTask(S, u) };
    save();
  }
  function takeBack() {
    undo?.back();
    undo = null;
    save();
  }
</script>

<div class="tHead">
  <h2>Tasks</h2>
  {#if finished.length}<button class="lnk" type="button" aria-expanded={showDone} onclick={() => (showDone = !showDone)}>{showDone ? 'Hide done' : `Done (${finished.length})`}</button>{/if}
</div>

<div class="tasks">
  {#each open as t (t.id)}
    {@const h = habitOf(t)}
    {@const m = taskMinutes(S.sessions, t.id)}
    <div class="task">
      <button class="tick" type="button" aria-label="Mark {t.name} done" onclick={() => tick(t)}></button>
      <button class="what" type="button" aria-label="Change {t.name}" onclick={() => (sheet = { id: t.id })}>
        <span class="tn">{t.name}</span>
        {#if h || m}<small class="sub">{#if h}<i style="background:{colorHex(h.color)}"></i>{h.name}{/if}{h && m ? ' · ' : ''}{m ? mins(m) + ' so far' : ''}</small>{/if}
      </button>
      <button type="button" class="btn sm" class:primary={!busy} onclick={() => onstart(t.id)}>{busy ? 'Go to timer' : 'Start'}</button>
    </div>
  {/each}
  {#if showDone}
    {#each finished as t (t.id)}
      <div class="task isDone">
        <button class="tick" type="button" aria-pressed="true" aria-label="Mark {t.name} not done" onclick={() => tick(t)}>✓</button>
        <button class="what" type="button" aria-label="Change {t.name}" onclick={() => (sheet = { id: t.id })}><span class="tn">{t.name}</span></button>
      </div>
    {/each}
  {/if}
  <button type="button" class="addT" onclick={() => (sheet = { id: '' })}>＋ Add a task</button>
</div>

{#if undo}
  <div class="undo" aria-live="polite"><span>{undo.text}</span><button class="btn sm" type="button" onclick={takeBack}>Undo</button></div>
{/if}

{#if sheet}
  {#key sheet.id}<TaskSheet id={sheet.id} onclose={() => (sheet = null)} ondelete={del} />{/key}
{/if}

<style>
  .tHead{display:flex;align-items:baseline;justify-content:space-between;gap:10px}
  .tasks{display:flex;flex-direction:column;padding:2px 14px;border:1px solid var(--rule);border-radius:16px;background:var(--card)}
  .task{display:flex;align-items:center;gap:12px;min-height:58px;border-bottom:1px solid var(--rule)}
  .tick{flex:none;width:26px;height:26px;border-radius:50%;border:1.5px solid var(--line);background:none;padding:0;color:var(--accent-ink);font-size:.8rem;font-weight:700}
  .tick[aria-pressed="true"]{background:var(--accent);border-color:var(--accent)}
  .what{flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:1px;min-height:48px;justify-content:center;padding:0;border:0;background:none;font:inherit;color:var(--ink);text-align:left}
  .tn{font-weight:500;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .what small{display:flex;align-items:center;gap:6px;font-size:.8rem}
  .what i{width:8px;height:8px;border-radius:50%}
  .isDone .tn{color:var(--ink-soft);text-decoration:line-through}
  .btn.sm{min-height:40px}
  .btn.primary{background:var(--accent);border-color:var(--accent);color:var(--accent-ink);font-weight:700}
  .addT{min-height:48px;border:0;background:none;color:var(--accent);font:inherit;text-align:left;padding:0}
</style>
