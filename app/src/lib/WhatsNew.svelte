<script lang="ts">
  import { backStep } from './back.svelte';
  import { fade, scale } from 'svelte/transition';
  import { S, save } from './store.svelte';
  import { face } from './mine.svelte';
  import { NEWS } from './whatsNew';

  /*
   * "What's new" (W2 on the design canvas): one change per card with the companion, dots, Skip / Next. Shown once
   * per device after an update (+page.svelte decides when); closing it in any way marks it seen.
   */
  let { onclose }: { onclose: () => void } = $props();
  /* The phone's back gesture closes it (back.svelte.ts). */
  backStep(() => true, () => onclose());
  const items = NEWS[0].items;
  let i = $state(0);
  const item = $derived(items[i]);
  const last = $derived(i === items.length - 1);
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function close() {
    S.news = NEWS[0].v;
    save();
    onclose();
  }
  function next() {
    if (last) close();
    else i++;
  }
  function onkey(e: KeyboardEvent) {
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowRight') next();
    else if (e.key === 'ArrowLeft' && i > 0) i--;
  }
</script>

<svelte:window onkeydown={onkey} />

<div class="dim" transition:fade={{ duration: reduce ? 0 : 160 }}></div>
<div class="wn" role="dialog" aria-modal="true" aria-labelledby="wnTitle" transition:scale={{ duration: reduce ? 0 : 180, start: 0.96 }}>
  <span class="kicker">New in {NEWS[0].v} · {i + 1} of {items.length}</span>
  <div class="pic">
    <img src={face(S.look, 'joy')} alt="" width="110" height="110" />
    <span class="badge" aria-hidden="true">{item.icon}</span>
  </div>
  {#key i}
    <div class="body" in:fade={{ duration: reduce ? 0 : 140 }}>
      <h2 id="wnTitle">{item.title}</h2>
      <p>{item.text}</p>
    </div>
  {/key}
  <div class="dots" aria-hidden="true">
    {#each items as _, k (k)}<i class:on={k === i}></i>{/each}
  </div>
  <div class="row">
    {#if last}
      <button type="button" class="btn primary grow" onclick={close}>Lovely!</button>
    {:else}
      <button type="button" class="btn grow" onclick={close}>Skip</button>
      <button type="button" class="btn primary grow" onclick={next}>Next</button>
    {/if}
  </div>
</div>

<style>
  .dim{position:fixed;inset:0;z-index:60;background:rgba(30,30,40,.32)}
  .wn{position:fixed;left:50%;top:50%;z-index:61;transform:translate(-50%,-50%);width:min(342px,calc(100vw - 48px));display:grid;justify-items:center;gap:12px;padding:22px;border-radius:26px;background:var(--card-solid);color:var(--ink);text-align:center;box-shadow:0 12px 40px rgba(0,0,0,.22)}
  .kicker{font-size:.78rem;letter-spacing:.08em;text-transform:uppercase;color:var(--ink-soft)}
  .pic{position:relative}
  .pic img{width:110px;height:110px;border-radius:50%;object-fit:cover;background:var(--accent-soft)}
  .badge{position:absolute;right:-6px;bottom:-2px;width:44px;height:44px;border-radius:14px;background:var(--card-solid);box-shadow:0 2px 8px rgba(0,0,0,.15);display:flex;align-items:center;justify-content:center;font-size:1.35rem;color:var(--accent);font-weight:700}
  .body{display:grid;gap:6px;min-height:6.5em;align-content:start}
  h2{margin:0;font-size:1.35rem}
  p{margin:0;font-size:.92rem;color:var(--ink-soft)}
  .dots{display:flex;gap:6px}
  .dots i{width:8px;height:8px;border-radius:9px;background:var(--rule);transition:width .2s,background .2s}
  .dots i.on{width:18px;background:var(--accent)}
  .row{display:flex;gap:10px;width:100%}
  .grow{flex:1}
</style>
