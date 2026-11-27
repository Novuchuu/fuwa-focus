<script lang="ts">
  import { backStep } from './back.svelte';
  import { S, save } from './store.svelte';
  import { activeHabits } from './habits';
  import { colorHex } from './colors';
  import { newTask } from './tasks';
  import { cleanName, NAME } from './names';

  /*
   * Adding a task, or changing one (`id`): its name and, if it likes, the habit it belongs to. "None" is first and
   * picked to start with. Deleting asks first; the Tasks list then offers Undo.
   */
  let { id = '', onclose, ondelete }: { id?: string; onclose: () => void; ondelete?: (id: string) => void } = $props();
  backStep(() => true, () => onclose());

  const editing = $derived(S.tasks.find((t) => t.id === id));
  /* Seeded once from the task being changed; the sheet is made fresh for each one. */
  // svelte-ignore state_referenced_locally
  const start = S.tasks.find((t) => t.id === id);
  let name = $state(start?.name ?? '');
  let h = $state(start?.h ?? '');
  let asking = $state(false);
  /* Its habit stays offered even if archived since. */
  const habits = $derived(activeHabits(S.habits).concat(S.habits.filter((x) => x.arch && x.id === h)));
  const clean = $derived(cleanName(name, NAME.habit));

  function done(e: SubmitEvent) {
    e.preventDefault();
    if (!clean) return;
    if (editing) {
      editing.name = clean;
      editing.h = h;
      /* A task picked on the timer keeps the timer on its (new) habit. */
      if (S.task === editing.id) S.link = h;
    } else S.tasks.push(newTask(clean, h));
    save();
    onclose();
  }
</script>

<div class="eSheetBack" role="presentation" onclick={(e) => e.target === e.currentTarget && onclose()}>
  <div class="eSheet" role="dialog" aria-modal="true" aria-labelledby="tkTitle"><form class="tkForm" onsubmit={done}>
    <span class="grab" aria-hidden="true"></span>
    <div class="sheetTop"><b id="tkTitle">{editing ? 'Task' : 'New task'}</b><button class="close" type="button" aria-label="Close" onclick={() => onclose()}>×</button></div>
    <label class="f">What
      <!-- svelte-ignore a11y_autofocus -->
      <input type="text" maxlength={NAME.habit} placeholder="e.g. Lab 4" bind:value={name} autofocus={!editing} />
    </label>
    {#if habits.length}
      <div class="part" role="group" aria-labelledby="tkPart">
        <span class="sub" id="tkPart">Part of a habit</span>
        <div class="pickChips">
          <button type="button" aria-pressed={h === ''} onclick={() => (h = '')}>None</button>
          {#each habits as x (x.id)}
            <button type="button" aria-pressed={h === x.id} onclick={() => (h = x.id)}><i style="background:{colorHex(x.color)}"></i>{x.name}</button>
          {/each}
        </div>
        {#if h}<p class="sub">Notes go in {habits.find((x) => x.id === h)?.name}'s notebook, and the time counts for it too.</p>{/if}
      </div>
    {/if}
    {#if asking && editing}
      <div class="undo ask">
        <span>Delete "{editing.name}"?</span>
        <button class="btn sm del" type="button" onclick={() => ondelete?.(editing.id)}>Delete</button>
        <button class="btn sm" type="button" onclick={() => (asking = false)}>Keep</button>
      </div>
    {:else}
      <div class="row">
        <button class="btn go" type="submit" disabled={!clean}>{editing ? 'Save' : 'Add task'}</button>
        {#if editing && ondelete}<button class="btn" type="button" onclick={() => (asking = true)}>Delete</button>{/if}
      </div>
    {/if}
  </form></div>
</div>

<style>
  .tkForm{display:flex;flex-direction:column;gap:14px}
  .part{display:flex;flex-direction:column;gap:8px}
  .part p{margin:0}
  .row .btn.go{flex:1}
</style>
