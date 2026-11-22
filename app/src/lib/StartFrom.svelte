<script lang="ts">
  /*
   * The first step of a new companion: start blank, or from a copy of any companion: the ones that come with the
   * app, ones you made, and ones opened from a friend's file. The original is never changed.
   */
  import { S } from './store.svelte';
  import { COMPANIONS } from './looks';
  import { face } from './mine.svelte';
  import type { MyCompanion } from './types';

  let { onpick, onback }: { onpick: (from: string | null) => void; onback: () => void } = $props();

  const made = $derived(S.mine.companions.filter((c) => !c.shared));
  const shared = $derived(S.mine.companions.filter((c) => c.shared));
  const lineCount = (c: MyCompanion) => Object.values(c.lines).reduce((n, l) => n + (l?.length ?? 0), 0);
  const about = (c: MyCompanion) =>
    [c.pics.length + (c.pics.length === 1 ? ' picture' : ' pictures'), lineCount(c) + ' lines', c.voice.length ? c.voice.length + (c.voice.length === 1 ? ' voice clip' : ' voice clips') : '']
      .filter(Boolean)
      .join(' · ');
</script>

<div class="startFrom">
  <div class="makerHead">
    <button class="btn sm" type="button" onclick={onback}>Back</button>
    <h2>New companion</h2>
  </div>

  <button class="blank" type="button" onclick={() => onpick(null)}>
    <span class="pic empty plus" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg></span>
    <span><b>Start blank</b><small>Hana's words fill anything you leave empty.</small></span>
  </button>

  <p class="sub">Or start from a copy of</p>

  {#snippet group(title: string, rows: { id: string; name: string; about: string }[])}
    {#if rows.length}
      <div class="fromGroup">
        <span class="caps">{title}</span>
        <div class="fromList">
          {#each rows as r (r.id)}
            <button type="button" onclick={() => onpick(r.id)}>
              <img src={face(r.id, 'open')} alt="" width="44" height="44" />
              <span><b>{r.name}</b><small>{r.about}</small></span>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
            </button>
          {/each}
        </div>
      </div>
    {/if}
  {/snippet}
  {@render group('Comes with the app', COMPANIONS.map((c) => ({ id: c.id, name: c.name, about: '7 pictures · 24 lines' })))}
  {@render group('Made by you', made.map((c) => ({ id: c.id, name: c.name, about: about(c) })))}
  {@render group('From friends', shared.map((c) => ({ id: c.id, name: c.name, about: about(c) })))}

  <p class="sub">You get a copy; the original stays.</p>
</div>
