<script lang="ts">
  import { backStep } from './back.svelte';
  import { S, save } from './store.svelte';
  import { mergeNotebook, type MergeUndo } from './chapters';
  import { bookOf } from './notes';
  import { colorHex } from './colors';
  import { clock } from './clock.svelte';

  /*
   * Move all of one notebook's notes into another (experimental). Step 1: where to, and (with chapters on) as
   * their own chapter or mixed in by date. Step 2: "Are you sure?", saying what moves and what stays, with the
   * option to archive the old habit. The page offers Undo afterwards.
   */
  let { from, onclose }: { from: string; onclose: (r?: { undo: MergeUndo; text: string; to: string }) => void } = $props();
  /* The phone's back gesture closes it (back.svelte.ts). */
  backStep(() => true, () => onclose());

  const fromHabit = $derived(S.habits.find((h) => h.id === from) ?? null);
  const fromName = $derived(fromHabit?.name ?? 'Loose notes');
  const count = $derived(S.notes.filter((n) => bookOf(n, S.habits) === from).length);
  const targets = $derived(S.habits.filter((h) => h.id !== from && !h.arch));
  let to = $state('');
  let asChapter = $state(true);
  let archive = $state(true);
  let step = $state<1 | 2>(1);
  const target = $derived(S.habits.find((h) => h.id === to) ?? null);
  const targetCount = $derived(S.notes.filter((n) => bookOf(n, S.habits) === to).length);
  const chaptersOn = $derived(S.labs.chapters);

  function go() {
    if (!target) return;
    const undo = mergeNotebook(S, from, to, { asChapter: chaptersOn && asChapter, archive: archive && !!fromHabit, today: clock.day, fromName });
    if (!undo) return onclose();
    save();
    onclose({ undo, to, text: `${count} note${count === 1 ? '' : 's'} moved to ${target.name}.${undo.archived ? ` ${fromName} archived.` : ''}` });
  }
</script>

<div class="eSheetBack" role="presentation" onclick={(e) => e.target === e.currentTarget && onclose()}>
  <div class="eSheet" role="dialog" aria-modal="true" aria-labelledby="mgTitle">
    <span class="grab" aria-hidden="true"></span>
    {#if step === 1}
      <div class="sheetTop"><b id="mgTitle">Move {fromName} notes to…</b><button class="close" type="button" aria-label="Close" onclick={() => onclose()}>×</button></div>
      {#if targets.length}
        <div class="tg" role="radiogroup" aria-labelledby="mgTitle">
          {#each targets as h (h.id)}
            <button type="button" role="radio" aria-checked={to === h.id} onclick={() => (to = h.id)}>
              <span class="spine" style="background:{colorHex(h.color)}"></span>
              <span class="tw"><b>{h.name}</b><small class="sub">{S.notes.filter((n) => bookOf(n, S.habits) === h.id).length} notes</small></span>
              {#if to === h.id}<span class="ck" aria-hidden="true">✓</span>{/if}
            </button>
          {/each}
        </div>
      {:else}
        <p class="sub">There's no other notebook to move them to yet. Add a habit first.</p>
      {/if}
      {#if chaptersOn && target}
        <div>
          <span class="lab" id="mgHow">How should they sit in {target.name}?</span>
          <div class="seg" role="group" aria-labelledby="mgHow">
            <button type="button" aria-pressed={asChapter} onclick={() => (asChapter = true)}>As their own chapter</button>
            <button type="button" aria-pressed={!asChapter} onclick={() => (asChapter = false)}>Mixed in by date</button>
          </div>
          <p class="sub hint">{asChapter ? `${target.name} gets a chapter called "${fromName}", so the notes stay together but live in one notebook.` : `They join ${target.name}'s timeline on their own dates.`}</p>
        </div>
      {/if}
      <div class="row"><button class="btn go" type="button" disabled={!target} onclick={() => (step = 2)}>Next</button></div>
    {:else if target}
      <div class="sheetTop"><b id="mgTitle">Move {count} note{count === 1 ? '' : 's'} into {target.name}?</b><button class="close" type="button" aria-label="Close" onclick={() => onclose()}>×</button></div>
      <div class="books" aria-hidden="true">
        <span class="bk" style="--c:{fromHabit ? colorHex(fromHabit.color) : '#9a98a8'}"><b>{fromName}</b></span>
        <span class="arrow">→</span>
        <span class="bk" style="--c:{colorHex(target.color)}"><b>{target.name}</b></span>
      </div>
      <p class="sub center">{count} notes · {targetCount} → {targetCount + count}</p>
      <p class="say">Each note gets a small <span class="fromTag">from {fromName}</span> tag. Sessions stay with {fromName}.</p>
      {#if fromHabit}
        <label class="c top archive"><input type="checkbox" bind:checked={archive} /> <span><b>Also archive {fromName}</b><small class="sub">Hides it. You can bring it back.</small></span></label>
      {/if}
      <div class="row">
        <button class="btn go" type="button" onclick={go}>Move {count} note{count === 1 ? '' : 's'}</button>
        <button class="btn" type="button" onclick={() => (step = 1)}>Back</button>
      </div>
      <p class="sub center">You can undo this right after.</p>
    {/if}
  </div>
</div>

<style>
  .tg{display:flex;flex-direction:column;gap:8px}
  .tg button{display:flex;align-items:center;gap:12px;padding:12px;border-radius:14px;border:1px solid var(--rule);background:var(--card);text-align:left}
  .tg button[aria-checked="true"]{border:2px solid var(--accent);background:var(--accent-soft)}
  .spine{width:22px;height:30px;border-radius:3px 6px 6px 3px;flex:none}
  .tw{flex:1;display:flex;flex-direction:column}
  .ck{color:var(--accent);font-weight:700}
  .lab{display:block;font-size:.85rem;font-weight:700;margin-bottom:6px}
  .hint{margin-top:6px}
  .books{display:flex;align-items:center;justify-content:center;gap:16px;padding:6px 0}
  .bk{width:84px;height:110px;border-radius:4px 12px 12px 4px;background:var(--c);color:#fff;display:flex;align-items:flex-end;padding:10px 8px 10px 16px;box-sizing:border-box;box-shadow:inset 6px 0 0 #0002,0 3px 8px #0002;font-size:.8rem}
  .arrow{font-size:1.5rem;color:var(--ink-soft)}
  .center{text-align:center}
  .say{margin:0;font-size:.9rem;line-height:1.55}
  .fromTag{font-size:.72rem;padding:1px 8px;border-radius:999px;background:color-mix(in srgb,var(--mark) 14%,transparent);color:var(--mark);font-weight:700;white-space:nowrap}
  .archive{padding:12px;border-radius:14px;border:1px solid var(--rule);align-items:flex-start}
  .archive small{display:block}
  .row .btn.go{flex:1}
</style>
