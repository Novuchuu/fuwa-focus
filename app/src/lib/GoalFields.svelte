<script lang="ts">
  import { goalText } from './habits';

  /* How often, and optionally how many minutes: the two fields every habit form shares. */
  let { goal = $bindable(3), mins = $bindable<number | null>(null) }: { goal: number; mins: number | null } = $props();
</script>

<select aria-label="How many times a week" bind:value={goal}>
  {#each [1, 2, 3, 4, 5, 6, 7] as n}<option value={n}>{goalText(n)}</option>{/each}
</select>
<input type="number" class="minsIn" min="0" max="600" inputmode="numeric" placeholder="min (optional)" aria-label="Minutes each time (optional)" title="Minutes each time (optional)" bind:value={mins} />
