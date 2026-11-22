<script lang="ts">
  /* The small line icons in the top bar. Drawn here so they take the colour of the text around them. */
  let { name }: { name: 'timer' | 'habits' | 'notebook' | 'shop' | 'settings' | 'petal' } = $props();
  const petals = [0, 72, 144, 216, 288];
</script>

<svg class="navIcon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  {#if name === 'timer'}
    <circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2.5M9.5 2.5h5" />
  {:else if name === 'habits'}
    <rect x="3.5" y="4.5" width="17" height="16" rx="3" /><path d="M3.5 9.5h17M8 2.5v4M16 2.5v4M8.5 14.5l2.3 2.3 4.7-4.7" />
  {:else if name === 'notebook'}
    <path d="M6 3.5h11a1.5 1.5 0 0 1 1.5 1.5v15a1.5 1.5 0 0 1-1.5 1.5H6z" /><path d="M6 3.5v18M3.5 7.5H6M3.5 12H6M3.5 16.5H6M10 8h5.5M10 11.5h5.5" />
  {:else if name === 'shop'}
    {#each petals as a (a)}<circle cx={12 + 3.6 * Math.cos(((a - 90) * Math.PI) / 180)} cy={9 + 3.6 * Math.sin(((a - 90) * Math.PI) / 180)} r="2.4" />{/each}
    <circle cx="12" cy="9" r="1.2" /><path d="M12 13.5v8M12 18c-1.8-.2-3.2-1.2-3.8-2.8M12 19.5c1.6-.2 2.8-1 3.4-2.4" />
  {:else if name === 'settings'}
    <circle cx="12" cy="12" r="3" /><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" />
  {:else}
    <g class="petalFill" stroke-width="1.3">{#each petals as a (a)}<ellipse cx="12" cy="7" rx="3" ry="5" transform="rotate({a} 12 12)" />{/each}</g>
    <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
  {/if}
</svg>
