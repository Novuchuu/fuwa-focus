<script lang="ts">
  import { HABIT_COLORS } from './colors';

  /* A row of colour dots; exactly one is chosen. The colour's name is read out and shown on hover. */
  let { value = $bindable('sage'), label = 'Colour' }: { value: string; label?: string } = $props();
</script>

<div class="colors" role="radiogroup" aria-label={label}>
  {#each HABIT_COLORS as c (c.id)}
    <button type="button" role="radio" aria-checked={value === c.id} aria-label={c.name} title={c.name} style="--c:{c.hex}" onclick={() => (value = c.id)}></button>
  {/each}
</div>
