<script lang="ts">
  import { backStep } from './back.svelte';
  /*
   * Share one of your companions or sounds as a single .fuwa file. On a phone: Send (the share menu) or
   * Save to files. In the desktop app: save to Downloads, then show it. In a browser: a download.
   */
  import { onMount } from 'svelte';
  import { S } from './store.svelte';
  import { face, linesOf } from './mine.svelte';
  import { fileWays, saveFile, sendFile, showSaved, onDesktopApp } from './native';
  import { packCompanion, packSound, sizeText, type Outgoing } from './share';

  let { kind, id, onclose }: { kind: 'companion' | 'sound'; id: string; onclose: () => void } = $props();
  /* The phone's back gesture closes it (back.svelte.ts). */
  backStep(() => true, () => onclose());

  const ways = fileWays();
  // svelte-ignore state_referenced_locally
  const name = kind === 'companion' ? (S.mine.companions.find((c) => c.id === id)?.name ?? '') : (S.mine.sounds.find((x) => x.id === id)?.name ?? '');
  let out = $state<Outgoing | null>(null);
  let msg = $state('');
  let saved = $state(false);
  let first = $state<HTMLButtonElement>();

  onMount(() => {
    (kind === 'companion' ? packCompanion(id) : packSound(id))
      .then((o) => (out = o))
      .catch((e) => (msg = e instanceof Error ? e.message : "Couldn't get the file ready."));
    first?.focus();
  });

  function send() {
    if (!out) return;
    msg = sendFile(out.file, out.text) ? '' : "Couldn't open the share menu. Try Save to files.";
  }
  async function keep() {
    if (!out) return;
    msg = 'Saving…';
    const where = await saveFile(out.file, out.text);
    saved = !!where;
    msg = where ? 'Saved ' + out.file + ' to ' + where + '.' : "Couldn't save the file.";
  }
</script>

<div class="sheetBack" role="presentation" onclick={onclose}></div>
<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="shareTitle" tabindex="-1" onkeydown={(e) => e.key === 'Escape' && onclose()}>
  <div class="grip" aria-hidden="true"></div>
  <h2 id="shareTitle">Share {name}</h2>
  {#if kind === 'companion'}
    <div class="shareWho">
      <img src={face(id, 'open')} alt="" width="64" height="64" />
      <div><b>{name}</b><span class="sub">"{linesOf(id).ready[0]}"</span></div>
    </div>
  {/if}
  {#if out}
    <dl class="inFile">
      {#if kind === 'companion'}
        <div><dt>Pictures</dt><dd>{out.counts.pictures}</dd></div>
        <div><dt>Lines</dt><dd>{out.counts.lines}</dd></div>
        <div><dt>Voice clips</dt><dd>{out.counts.clips}</dd></div>
      {/if}
      <div><dt>Size</dt><dd>{sizeText(out.bytes)}</dd></div>
    </dl>
    <p class="sub">Your friend opens <b>{out.file}</b> in Fuwa Focus: Settings, Personalize, Open a shared file.</p>
    {#if kind === 'companion'}<p class="sub">Only share pictures and recordings you're allowed to share.</p>{/if}
  {:else if !msg}
    <p class="sub">Getting the file ready…</p>
  {/if}
  {#if msg}<p class="sub msg" aria-live="polite">{msg}</p>{/if}
  <div class="row">
    {#if ways.send}
      <button class="btn go" type="button" bind:this={first} disabled={!out} onclick={send}>Send…</button>
      {#if ways.save}<button class="btn" type="button" disabled={!out} onclick={keep}>Save to files</button>{/if}
    {:else}
      <button class="btn go" type="button" bind:this={first} disabled={!out} onclick={keep}>{onDesktopApp() ? 'Save to Downloads' : 'Download'}</button>
      {#if saved && onDesktopApp()}<button class="btn" type="button" onclick={showSaved}>Show in folder</button>{/if}
    {/if}
  </div>
  <button class="lnk close" type="button" onclick={onclose}>{saved ? 'Done' : 'Cancel'}</button>
</div>
