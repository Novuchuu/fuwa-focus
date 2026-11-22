<script lang="ts">
  /*
   * After opening a shared file: what is in it, before anything is added. A companion shows two previews
   * (a moment each, with its picture, line and sound) and "See all" for everything; a sound can be heard.
   * Everything shown here has already been checked by share.ts.
   */
  import { onDestroy } from 'svelte';
  import { S, save } from './store.svelte';
  import { scriptOf } from './looks';
  import { playClip, playPhrase, wake, type Phrase } from './audio';
  import { addIncoming, dropIncoming, sizeText, type Incoming } from './share';
  import CompanionSummary from './CompanionSummary.svelte';
  import type { Slot } from './mine.svelte';

  let { inc, ondone }: { inc: Incoming; ondone: (said: string) => void } = $props();

  let all = $state(false);
  let choose = $state(true);
  let busy = $state(false);
  let err = $state('');
  let added = false;
  /* The previews' files are freed when this screen closes, whether or not they were added. */
  onDestroy(() => {
    if (!added) dropIncoming(inc);
  });

  const hana = scriptOf('default');
  const c = $derived(inc.kind === 'companion' ? inc : null);
  const pic = (slot: Slot): string => (c ? (c.urls['img:' + slot] ?? c.urls['img:open'] ?? '') : '');
  const said = (m: 'focus' | 'done'): string => c?.draft.lines[m]?.[0] ?? hana[m][0];
  const pics = $derived(c ? (Object.fromEntries(Object.entries(c.urls).filter(([k]) => k.startsWith('img:')).map(([k, v]) => [k.slice(4), v])) as Partial<Record<Slot, string>>) : {});
  const clips = $derived(c ? (Object.fromEntries(Object.entries(c.urls).filter(([k]) => k.startsWith('voc:')).map(([k, v]) => [k.slice(4), v])) as Partial<Record<Phrase, string>>) : {});
  const counts = $derived(
    c
      ? {
          pictures: Object.keys(pics).length,
          lines: Object.values(c.draft.lines).reduce((n, l) => n + (l?.length ?? 0), 0),
          clips: Object.keys(clips).length
        }
      : null
  );

  function play(p?: Phrase) {
    if (!c) return;
    wake();
    const clip = p ? clips[p] : undefined;
    if (clip) playClip(clip);
    else playPhrase(c.draft.sound, p ?? 'hello');
  }

  /* A sound: Listen plays it, again stops it. */
  let el: HTMLAudioElement | null = null;
  let playing = $state(false);
  function listen() {
    if (inc.kind !== 'sound') return;
    if (el && playing) {
      el.pause();
      playing = false;
      return;
    }
    el ??= new Audio(inc.url);
    el.loop = true;
    el.play().then(() => (playing = true)).catch(() => {});
  }
  onDestroy(() => el?.pause());

  async function add() {
    busy = true;
    err = '';
    try {
      el?.pause();
      const id = await addIncoming(inc);
      added = true;
      if (inc.kind === 'companion' && choose) S.look = id;
      if (inc.kind === 'sound' && choose) S.sound.ambient = id;
      save();
      ondone(inc.name + ' added.' + (choose ? (inc.kind === 'companion' ? ' They are with you now.' : ' It plays while you focus.') : ''));
    } catch {
      err = "Couldn't save on this device. Storage may be full or turned off.";
    } finally {
      busy = false;
    }
  }
</script>

<div class="importer">
  {#if c && all}
    <div class="makerHead">
      <button class="btn sm" type="button" onclick={() => (all = false)}>Back</button>
      <h2>Everything in {c.name}</h2>
    </div>
    <CompanionSummary name={c.name} {pics} lines={c.draft.lines} {clips} timbre={c.draft.sound} {play} />
    <div class="row">
      <button class="btn go" type="button" disabled={busy} onclick={add}>{busy ? 'Adding…' : 'Add ' + c.name}</button>
      <button class="btn" type="button" onclick={() => (all = false)}>Back</button>
    </div>
  {:else if c && counts}
    <div class="makerHead">
      <button class="btn sm" type="button" onclick={() => ondone('')}>Back</button>
      <h2>Add this companion?</h2>
    </div>

    <div class="hero">
      <img src={pic('open')} alt="" width="92" height="92" />
      <div>
        <h3>{c.draft.name}</h3>
        {#if c.draft.desc}<p class="sub">{c.draft.desc}</p>{/if}
        <div class="chips">
          <span>{counts.pictures} {counts.pictures === 1 ? 'picture' : 'pictures'}</span>
          {#if counts.lines}<span>{counts.lines} {counts.lines === 1 ? 'line' : 'lines'}</span>{/if}
          {#if counts.clips}<span>{counts.clips} voice {counts.clips === 1 ? 'clip' : 'clips'}</span>{/if}
        </div>
      </div>
    </div>

    <div class="previews">
      <span class="sub">Previews</span>
      <div class="preview">
        <img src={pic('calm')} alt="" width="56" height="56" />
        <p><small>While you focus</small>"{said('focus')}"</p>
        <button class="btn round" type="button" aria-label="Hear {c.draft.name} when a session starts" onclick={() => play('start')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
        </button>
      </div>
      <div class="preview">
        <img src={pic('joy')} alt="" width="56" height="56" />
        <p><small>Session done</small>"{said('done')}"</p>
        <button class="btn round" type="button" aria-label="Hear {c.draft.name} when a session is done" onclick={() => play('done')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
        </button>
      </div>
      <button class="seeAll" type="button" onclick={() => (all = true)}>
        <span>See all pictures, lines and sounds</span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
      </button>
    </div>

    {#if c.name !== c.draft.name}
      <p class="clash">You already have a {c.draft.name}. This one will be added as <b>{c.name}</b>.</p>
    {/if}
    <label class="c" for="chooseNew"><input type="checkbox" id="chooseNew" bind:checked={choose} /> Make {c.name} my companion now</label>
    {#if err}<p class="sub msg" role="alert">{err}</p>{/if}
    <div class="row">
      <button class="btn go" type="button" disabled={busy} onclick={add}>{busy ? 'Adding…' : 'Add ' + c.name}</button>
      <button class="btn" type="button" onclick={() => ondone('')}>Cancel</button>
    </div>
  {:else if inc.kind === 'sound'}
    <div class="makerHead">
      <button class="btn sm" type="button" onclick={() => ondone('')}>Back</button>
      <h2>Add this sound?</h2>
    </div>
    <div class="hero">
      <div>
        <h3>{inc.name}</h3>
        <p class="sub">A shared sound · {sizeText(inc.bytes)}</p>
      </div>
      <button class="btn" type="button" onclick={listen}>{playing ? 'Stop' : 'Listen'}</button>
    </div>
    <label class="c" for="useNew"><input type="checkbox" id="useNew" bind:checked={choose} /> Play it while I focus</label>
    {#if err}<p class="sub msg" role="alert">{err}</p>{/if}
    <div class="row">
      <button class="btn go" type="button" disabled={busy} onclick={add}>{busy ? 'Adding…' : 'Add sound'}</button>
      <button class="btn" type="button" onclick={() => ondone('')}>Cancel</button>
    </div>
  {/if}
</div>
