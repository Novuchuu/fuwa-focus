<script lang="ts">
  import { backStep } from './back.svelte';
  import { onMount } from 'svelte';
  import NoteComposer from './NoteComposer.svelte';
  import type { NoteMedia } from './types';

  /*
   * The full editor: the note over the whole screen with the format bar. ⤡ goes back to the small box, keeping
   * everything typed; Save saves.
   */
  let {
    text = $bindable(''),
    media = $bindable([]),
    title = 'Note',
    meta = '',
    canSave = true,
    onsave,
    onshrink
  }: { text?: string; media?: NoteMedia[]; title?: string; meta?: string; canSave?: boolean; onsave: () => void; onshrink: () => void } = $props();
  /* The phone's back gesture closes it (back.svelte.ts). */
  backStep(() => true, () => onshrink());

  onMount(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onshrink();
    addEventListener('keydown', key);
    /* The page behind doesn't scroll while this is open. */
    const was = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      removeEventListener('keydown', key);
      document.body.style.overflow = was;
    };
  });
</script>

<div class="full" role="dialog" aria-modal="true" aria-label={title}>
  <div class="head">
    <button type="button" class="shrink" aria-label="Back to the small box" title="Smaller" onclick={onshrink}>⤡</button>
    <b>{title}</b>
    <button type="button" class="save" disabled={!canSave} onclick={onsave}>Save</button>
  </div>
  <div class="body">
    {#if meta}<p class="sub meta">{meta}</p>{/if}
    <NoteComposer bind:text bind:media label={title} autofocus />
  </div>
</div>

<style>
  .full{position:fixed;inset:0;z-index:50;display:flex;flex-direction:column;background:var(--bg);padding-top:env(safe-area-inset-top)}
  .head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border-bottom:1px solid var(--rule);background:var(--card-solid,var(--card))}
  .head b{font-family:var(--display);font-weight:500;font-size:1.05rem}
  .shrink{width:44px;height:44px;border:0;border-radius:12px;background:none;color:var(--ink-soft);font-size:1.2rem}
  .save{min-width:64px;height:40px;border:0;border-radius:999px;background:none;color:var(--accent);font:inherit;font-weight:700}
  .save:disabled{color:var(--ink-soft);opacity:.6}
  .body{flex:1;display:flex;flex-direction:column;gap:10px;padding:12px 14px calc(12px + env(safe-area-inset-bottom));overflow-y:auto}
  .body :global(.composer){flex:1}
  .body :global(.paper){flex:1}
  .meta{margin:0;font-size:.82rem}
</style>
