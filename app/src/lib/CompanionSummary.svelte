<script lang="ts">
  /*
   * Everything a companion has, as a list: pictures, every line by moment, voice clips and their notes.
   * Used when opening a shared companion ("See all"), and meant for the companion maker's overview too.
   * It only shows what it is given; the caller decides where pictures and clips come from.
   */
  import { fullScriptOf } from './looks';
  import { SLOTS, type Slot } from './mine.svelte';
  import { SLOT_LABELS, MOMENT_LABELS, VOICE_LABELS, KIND_LABELS, pitchLabel } from './labels';
  import type { MyCompanion } from './types';
  import type { Phrase, Timbre } from './audio';

  let {
    name,
    pics,
    lines,
    clips,
    timbre,
    play
  }: {
    name: string;
    /** Picture address per slot; a missing one is shown as "uses the main picture". */
    pics: Partial<Record<Slot, string>>;
    lines: MyCompanion['lines'];
    clips: Partial<Record<Phrase, string>>;
    timbre: Timbre;
    /** Play a moment's clip, or their notes when it has none. */
    play: (p?: Phrase) => void;
  } = $props();

  const hana = fullScriptOf('default');
  const shown = SLOTS.filter((s) => s !== 'full');
</script>

<div class="summary">
  <section>
    <h3>Pictures</h3>
    <div class="picGrid">
      {#each shown as slot (slot)}
        <figure>
          {#if pics[slot]}<img src={pics[slot]} alt="" width="72" height="72" />{:else}<div class="pic empty"></div>{/if}
          <figcaption>{SLOT_LABELS[slot]}{#if !pics[slot] && slot !== 'open'}<small>Uses the main one</small>{/if}</figcaption>
        </figure>
      {/each}
    </div>
  </section>

  <section>
    <h3>What {name} says</h3>
    {#each MOMENT_LABELS as [m, label] (m)}
      {@const own = lines[m] ?? []}
      <div class="said" class:borrowed={!own.length}>
        <span class="sub">{label}</span>
        {#if own.length}
          {#each own as l, i (i)}<p>{l}</p>{/each}
        {:else}
          <p class="sub">Not written. Uses Hana's words, like "{hana[m][0]}"</p>
        {/if}
      </div>
    {/each}
  </section>

  <section>
    <h3>Sounds</h3>
    <div class="clips">
      {#each VOICE_LABELS as [p, label] (p)}
        {#if clips[p]}
          <div class="clipRow">
            <span>{label}<small>Voice clip</small></span>
            <button class="btn sm" type="button" aria-label="Play the clip for {label}" onclick={() => play(p)}>Play</button>
          </div>
        {/if}
      {/each}
      <div class="clipRow">
        <span>Everything else<small>Their notes: {KIND_LABELS[timbre.kind] ?? timbre.kind}, {pitchLabel(timbre.base)}</small></span>
        <button class="btn sm" type="button" aria-label="Play their notes" onclick={() => play()}>Play</button>
      </div>
    </div>
  </section>
</div>
