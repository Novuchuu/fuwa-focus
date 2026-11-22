<script lang="ts">
  import { media as files, ensureMedia, clipLength } from './mine.svelte';
  import type { NoteMedia } from './types';

  /* One photo or video, small: a video shows its still with ▶ and its length. ✕ when it can be taken off. */
  let { m, size = 76, wide = false, onremove, onopen }: { m: NoteMedia; size?: number; wide?: boolean; onremove?: () => void; onopen?: () => void } = $props();
  const key = $derived(m.k === 'v' ? m.id + '.p' : m.id);
  $effect(() => {
    ensureMedia(key);
  });
  const src = $derived(files.urls[key]);
</script>

<span class="thumb" class:wide style={wide ? '' : `--s:${size}px`}>
  <button type="button" class="open" aria-label={m.k === 'v' ? 'Video, ' + clipLength(m.s) : 'Photo'} disabled={!onopen} onclick={() => onopen?.()}>
    {#if src}<img {src} alt="" loading="lazy" decoding="async" />{:else}<span class="wait"></span>{/if}
    {#if m.k === 'v'}<span class="play" aria-hidden="true">▶</span><span class="len">{clipLength(m.s)}</span>{/if}
  </button>
  {#if onremove}<button type="button" class="x" aria-label="Take this off the note" onclick={onremove}>✕</button>{/if}
</span>

<style>
  .thumb{position:relative;display:inline-block;width:var(--s);height:var(--s);flex:none}
  .thumb.wide{width:100%;height:auto;aspect-ratio:4/3}
  .open{display:block;width:100%;height:100%;padding:0;border:0;border-radius:12px;overflow:hidden;background:var(--accent-soft);position:relative}
  .open:disabled{cursor:default;opacity:1}
  img{width:100%;height:100%;object-fit:cover;display:block}
  .wait{display:block;width:100%;height:100%}
  .play{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:34px;height:34px;border-radius:50%;background:rgba(255,255,255,.9);color:#2c2b36;display:flex;align-items:center;justify-content:center;font-size:.8rem;padding-left:2px;box-sizing:border-box}
  .len{position:absolute;right:5px;bottom:5px;padding:0 5px;border-radius:6px;background:rgba(0,0,0,.55);color:#fff;font-size:.68rem;line-height:1.5}
  .x{position:absolute;top:4px;right:4px;width:24px;height:24px;border:0;border-radius:50%;background:rgba(0,0,0,.55);color:#fff;font-size:.75rem;line-height:1;padding:0}
</style>
