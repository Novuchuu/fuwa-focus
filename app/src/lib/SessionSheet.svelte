<script lang="ts">
  import { backStep } from './back.svelte';
  import { S, save } from './store.svelte';
  import { addSession, editSession } from './sessions';
  import { activeHabits } from './habits';
  import { colorHex } from './colors';
  import { day } from './dates';
  import { addDays, keyOf } from './together';
  import { dayDate, timeOf } from './fmt';
  import { clock } from './clock.svelte';

  /*
   * Add a session afterwards, or edit one: which habit, which day, how long. Everything the session counts
   * toward (the habit's minutes and day ticks, the day's total, Misc) moves with it (sessions.ts). Deleting
   * asks first and moves it to Recently deleted; the page offers Undo.
   */
  let { id = '', habit = '', onclose, ondelete }: { id?: string; habit?: string; onclose: (msg?: string) => void; ondelete?: (id: string) => void } = $props();
  /* The phone's back gesture closes it (back.svelte.ts). */
  backStep(() => true, () => onclose());

  const old = S.sessions.find((s) => s.id === id) ?? null;
  const td = clock.day;
  const yesterday = day(addDays(keyOf(td), -1));
  const now = new Date();

  /* The sheet starts from the session (or the page's habit) and is edited from there. */
  const startHabit = (() => habit)();
  let h = $state(old ? old.h : startHabit);
  let k = $state(old ? day(new Date(old.at)) : td);
  let time = $state(old ? '' : `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`);
  let m = $state(old ? old.m : 25);
  let asking = $state(false);

  /* Archived habits can still be picked when the session already belongs to one. */
  const options = $derived([...activeHabits(S.habits), ...S.habits.filter((x) => x.arch && x.id === old?.h)]);
  const target = $derived(S.habits.find((x) => x.id === h));
  const after = $derived.by(() => {
    if (!target) return '';
    const already = (target.min?.[k] ?? 0) - (old && old.h === h && day(new Date(old.at)) === k ? old.m : 0);
    const total = already + m;
    if (target.mins > 0) return `${k === td ? 'Today' : k === yesterday ? 'Yesterday' : dayDate(keyOf(k))}'s ${target.name} goes to ${total} of ${target.mins} min${total >= target.mins ? ', so the day is ticked' : ''}.`;
    return `${k === td ? 'Today' : k === yesterday ? 'Yesterday' : dayDate(keyOf(k))} is ticked for ${target.name}.`;
  });

  function step(n: number) {
    m = Math.max(1, Math.min(600, m + n));
  }
  function done() {
    if (old) {
      editSession(S, old.id, { h, m, day: k });
      save();
      onclose('Session changed.');
      return;
    }
    const [hh, mm] = (time || '12:00').split(':').map(Number);
    const at = new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10), hh || 0, mm || 0).getTime();
    addSession(S, h, Math.min(at, Date.now()), m);
    save();
    onclose('Session added.');
  }
</script>

<div class="eSheetBack" role="presentation" onclick={(e) => e.target === e.currentTarget && onclose()}>
  <div class="eSheet" role="dialog" aria-modal="true" aria-labelledby="sesTitle">
    <span class="grab" aria-hidden="true"></span>
    <div class="sheetTop"><b id="sesTitle">{old ? 'Edit session' : 'Add a session'}</b><button class="close" type="button" aria-label="Close" onclick={() => onclose()}>×</button></div>
    {#if old}<p class="sub">{old.added ? 'Added afterwards' : 'Timed'} · {dayDate(new Date(old.at))}, {timeOf(new Date(old.at - old.m * 60_000))}</p>{/if}

    <div>
      <span class="lab" id="sesHabit">Habit</span>
      <div class="pickChips" role="radiogroup" aria-labelledby="sesHabit">
        {#each options as x (x.id)}
          <button type="button" role="radio" aria-checked={h === x.id} onclick={() => (h = x.id)}><i style="background:{colorHex(x.color)}"></i>{x.name}</button>
        {/each}
        <button type="button" role="radio" aria-checked={h === ''} onclick={() => (h = '')}><i style="background:#9a98a8"></i>No habit</button>
      </div>
    </div>

    <div>
      <span class="lab" id="sesDay">Day</span>
      <div class="pickChips" role="radiogroup" aria-labelledby="sesDay">
        <button type="button" role="radio" aria-checked={k === td} onclick={() => (k = td)}>Today</button>
        <button type="button" role="radio" aria-checked={k === yesterday} onclick={() => (k = yesterday)}>Yesterday</button>
        <label class="dayIn">Other day <input type="date" max={td} value={k} onchange={(e) => e.currentTarget.value && (k = e.currentTarget.value)} /></label>
      </div>
      {#if !old}
        <label class="timeIn">Ended around <input type="time" bind:value={time} /></label>
      {/if}
    </div>

    <div>
      <span class="lab">How long</span>
      <div class="lenRow">
        <div class="stepper">
          <button type="button" aria-label="5 minutes less" onclick={() => step(-5)}>−</button>
          <output aria-live="polite">{m}<small> min</small></output>
          <button type="button" aria-label="5 minutes more" onclick={() => step(5)}>+</button>
        </div>
        <div class="pickChips quick">
          {#each [15, 25, 40, 60] as q (q)}<button type="button" aria-pressed={m === q} onclick={() => (m = q)}>{q}</button>{/each}
        </div>
      </div>
    </div>

    {#if after}<p class="note">{after}{old ? '' : ' Added sessions count toward your days but don’t give petals.'}</p>{/if}

    {#if asking}
      <div class="undo ask">
        <span>Delete this session? You can restore it from Recently deleted.</span>
        <button class="btn sm danger fill" type="button" onclick={() => old && ondelete?.(old.id)}>Delete</button>
        <button class="btn sm" type="button" onclick={() => (asking = false)}>Keep</button>
      </div>
    {:else}
      <div class="row acts">
        <button class="btn go" type="button" onclick={done}>{old ? 'Save' : 'Add session'}</button>
        {#if old}<button class="btn danger" type="button" onclick={() => (asking = true)}>Delete…</button>{/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .lab{display:block;margin-bottom:6px}
  .dayIn,.timeIn{display:inline-flex;align-items:center;gap:6px;font-size:.86rem;color:var(--ink-soft)}
  .timeIn{margin-top:8px}
  .dayIn input,.timeIn input{background:var(--card);border:1px solid var(--rule);border-radius:10px;padding:6px 8px;font:inherit;color:var(--ink)}
  .lenRow{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
  .quick button{min-width:44px;justify-content:center}
  .note{margin:0;padding:10px 12px;border-radius:14px;background:var(--accent-soft);font-size:.86rem}
  .acts .btn.go{flex:1}
</style>
