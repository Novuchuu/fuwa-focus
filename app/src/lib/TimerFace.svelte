<script lang="ts">
  import Bouquet from './Bouquet.svelte';
  import type { AppState } from './types';

  /*
   * The Timer's face, in any of its looks (Settings → Timer look). The Timer shows it live; Settings shows a small
   * still one of each to choose from (`live` off: no timer role for screen readers).
   * k: the mode in two kanji (集中...). share: how much of this stretch is done, 0 to 1, or null when counting up.
   */
  let { face, k, clock, label, share, live = true }: { face: AppState['face']; k: string; clock: string; label: string; share: number | null; live?: boolean } = $props();
</script>

{#if face === 'flowers'}
<div class="stage">
  <Bouquet />
  <div class="ticket">
    <span class="dots">•••</span>
    <span class="kanji">{k}</span>
    <span class="time" role={live ? 'timer' : undefined}>{clock}</span>
    <span class="modeLabel">{label}</span>
    <span class="dots">•••</span>
  </div>
</div>
{:else if face === 'calendar'}
<!-- A desk flip calendar: rings on top, the mode on the coloured band, the minutes as the big date. -->
<div class="slipStage">
  <div class="flipCal">
    <span class="fcRings" aria-hidden="true"><i></i><i></i></span>
    <span class="fcBand">{k}<small>{label}</small></span>
    <span class="fcPage" role={live ? 'timer' : undefined}><b>{clock.split(':')[0]}</b><span>:{clock.split(':')[1] ?? '00'}</span>{#if share !== null}<span class="slipBar" aria-hidden="true"><i style="width:{share * 100}%"></i></span>{/if}</span>
    <span class="fcUnder" aria-hidden="true"></span>
  </div>
</div>
{:else if face === 'ribbon'}
<!-- A bookmark ribbon: the mode down the ribbon, the time below it, filling from the top as it goes. -->
<div class="slipStage">
  <div class="fRib">
    {#if share !== null}<span class="fRibFill" aria-hidden="true" style="height:{share * 100}%"></span>{/if}
    <span class="fRibK">{k}</span>
    <span class="fRibTime" role={live ? 'timer' : undefined}>{clock}</span>
    <span class="modeLabel">{label}</span>
  </div>
</div>
{:else if face === 'window'}
<!-- A round window (marumado): the stamp and the time inside a double ring, with the outer ring filling round. -->
<div class="slipStage">
  <div class="fWin">
    {#if share !== null}
      <svg class="fWinRing" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="47" /><circle cx="50" cy="50" r="47" class="on" style="stroke-dashoffset:{295.3 * (1 - share)}" /></svg>
    {/if}
    <span class="stamp" aria-hidden="true">{k[0]}<br />{k[1]}</span>
    <span class="fWinTime" role={live ? 'timer' : undefined}>{clock}</span>
    <span class="modeLabel">{label}</span>
  </div>
</div>
{:else}
<!-- The paper slip: the mode as a little stamp, the time, and a strip along the bottom that fills as it goes. -->
<div class="slipStage">
  <div class="slip">
    <span class="stamp" aria-hidden="true">{k[0]}<br />{k[1]}</span>
    <span class="slipText">
      <span class="slipTime" role={live ? 'timer' : undefined}>{clock}</span>
      <span class="modeLabel">{label}</span>
    </span>
    {#if share !== null}<span class="slipBar" aria-hidden="true"><i style="width:{share * 100}%"></i></span>{/if}
  </div>
</div>
{/if}
