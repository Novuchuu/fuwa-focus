<script lang="ts">
  import { backStep } from './back.svelte';
  import { onMount } from 'svelte';
  import { media as files, ensureMedia } from './mine.svelte';
  import type { NoteMedia } from './types';

  /* A note's photos and videos, full screen. Swipe (or the arrow keys) between them; ✕ or Escape closes. */
  let { items, start = 0, onclose }: { items: NoteMedia[]; start?: number; onclose: () => void } = $props();
  /* The phone's back gesture closes it (back.svelte.ts). */
  backStep(() => true, () => onclose());
  let strip = $state<HTMLDivElement>();
  let at = $state(0);

  $effect(() => {
    for (const m of items) ensureMedia(m.id);
  });
  onMount(() => {
    at = start;
    requestAnimationFrame(() => strip?.scrollTo({ left: start * strip.clientWidth }));
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onclose();
      else if (e.key === 'ArrowRight') go(at + 1);
      else if (e.key === 'ArrowLeft') go(at - 1);
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });
  function go(i: number) {
    if (!strip || i < 0 || i >= items.length) return;
    strip.scrollTo({ left: i * strip.clientWidth, behavior: 'smooth' });
  }
  function scrolled() {
    if (!strip) return;
    const i = Math.round(strip.scrollLeft / strip.clientWidth);
    if (i !== at) {
      /* Leaving a video pauses it. */
      strip.querySelectorAll('video').forEach((v) => v.pause());
      at = i;
    }
  }
</script>

<div class="viewer" role="dialog" aria-modal="true" aria-label="Photos and videos">
  <div class="top">
    <button type="button" class="close" aria-label="Close" onclick={onclose}>✕</button>
    {#if items.length > 1}<span class="vCount">{at + 1} of {items.length}</span>{/if}
    <span class="sp"></span>
  </div>
  <div class="strip" bind:this={strip} onscroll={scrolled}>
    {#each items as m (m.id)}
      <div class="slide">
        {#if m.k === 'v'}
          <!-- svelte-ignore a11y_media_has_caption -->
          <video src={files.urls[m.id]} poster={files.urls[m.id + '.p']} controls playsinline preload="metadata"></video>
        {:else if files.urls[m.id]}
          <img src={files.urls[m.id]} alt="" />
        {/if}
      </div>
    {/each}
  </div>
  {#if items.length > 1}
    <div class="dots" aria-hidden="true">{#each items as m, i (m.id)}<i class:on={i === at}></i>{/each}</div>
  {/if}
</div>

<style>
  .viewer{position:fixed;inset:0;z-index:60;display:flex;flex-direction:column;background:#0e0f11;color:#fff;padding-top:env(safe-area-inset-top)}
  .top{display:flex;align-items:center;gap:12px;padding:8px 12px}
  .close{width:44px;height:44px;border:0;border-radius:12px;background:none;color:#fff;font-size:1.3rem}
  .vCount{font-size:.85rem;opacity:.8}
  .sp{flex:1}
  .strip{flex:1;display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none}
  .strip::-webkit-scrollbar{display:none}
  .slide{flex:none;width:100%;height:100%;scroll-snap-align:center;display:flex;align-items:center;justify-content:center}
  img,video{max-width:100%;max-height:100%;object-fit:contain}
  video{width:100%}
  .dots{display:flex;justify-content:center;gap:6px;padding:14px 0 calc(18px + env(safe-area-inset-bottom))}
  .dots i{width:7px;height:7px;border-radius:50%;background:rgba(255,255,255,.35)}
  .dots i.on{background:#fff}
</style>
