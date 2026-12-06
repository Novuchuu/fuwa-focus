<script lang="ts">
  import { onMount } from 'svelte';
  import { S } from './store.svelte';
  import { mediaNow, mediaAct, mediaOpen, inApp, type Playing } from './native';
  import { playerLabel } from './apps';

  /*
   * A small strip that appears when something on this device is playing (YouTube Music, Spotify, a video...)
   * with previous / play-pause / next. On Windows it talks to the player the keyboard media keys control.
   * On Android it uses notification access, and only after that is turned on. No account or network.
   * The title comes from another program, so it is only ever shown as plain text.
   */
  let now = $state<Playing | null>(null);
  let timer: ReturnType<typeof setInterval> | undefined;
  const player = $derived(playerLabel(now?.source ?? ''));

  async function refresh() {
    now = S.music ? await mediaNow() : null;
  }
  async function act(what: 'toggle' | 'next' | 'prev') {
    if (what === 'toggle' && now) now.playing = !now.playing;
    await mediaAct(what);
    setTimeout(refresh, 500);
  }
  onMount(() => {
    if (!inApp()) return;
    refresh();
    timer = setInterval(() => !document.hidden && refresh(), 2500);
    return () => clearInterval(timer);
  });
  $effect(() => {
    if (!S.music) now = null;
  });
</script>

{#if now && S.music}
  <div class="np" role="group" aria-label="Music playing on this device">
    <button class="npText" type="button" title="Open {player || 'the player'}" aria-label="Open {player || 'the player'}: {now.title}" onclick={mediaOpen}>
      <b>{now.title || 'Something is playing'}</b><small>{[now.artist, player].filter(Boolean).join(' · ')}</small>
    </button>
    <button class="x" type="button" aria-label="Previous track" onclick={() => act('prev')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h2v14H6zM20 5v14L9 12z" /></svg></button>
    <button class="x" type="button" aria-label={now.playing ? 'Pause music' : 'Play music'} onclick={() => act('toggle')}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={now.playing ? 'M7 5h4v14H7zM13 5h4v14h-4z' : 'M8 5v14l11-7z'} /></svg>
    </button>
    <button class="x" type="button" aria-label="Next track" onclick={() => act('next')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 5h2v14h-2zM4 5v14l11-7z" /></svg></button>
  </div>
{/if}
