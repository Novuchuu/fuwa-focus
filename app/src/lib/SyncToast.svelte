<script lang="ts">
  import { sync, undoSync } from './syncRun.svelte';

  /*
   * The line that drops down from the top when a sync brings something ("Synced with Pixel 8 · 3 notes ·
   * 2 sessions"): design A on the "Sync popup and phone-to-phone pairing" canvas. It stays about four seconds;
   * a tap or a flick up sends it away sooner. Nothing shows when a sync brings nothing (syncRun.svelte.ts noteCame).
   */
  const STAY = 4200;
  let shown = $state<{ from: string; text: string; at: number } | null>(null);
  let leaving = $state(false);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastAt = 0;

  $effect(() => {
    const c = sync.came;
    if (!c || c.at === lastAt) return;
    lastAt = c.at;
    shown = { ...c };
    leaving = false;
    if (timer) clearTimeout(timer);
    timer = setTimeout(hide, STAY);
  });
  $effect(() => () => {
    if (timer) clearTimeout(timer);
  });

  function hide() {
    if (timer) clearTimeout(timer);
    timer = null;
    leaving = true;
    setTimeout(() => {
      if (leaving) shown = null;
    }, 260);
  }

  /* A flick up sends it away. */
  let startY: number | null = null;
  function down(e: PointerEvent) {
    startY = e.clientY;
  }
  function move(e: PointerEvent) {
    if (startY !== null && e.clientY - startY < -18) {
      startY = null;
      hide();
    }
  }
</script>

{#if shown}
  <div class="syncToast" class:leaving role="status" aria-live="polite">
    <button type="button" class="box" onclick={hide} onpointerdown={down} onpointermove={move} onpointerup={() => (startY = null)} aria-label="Synced with {shown.from}: {shown.text}. Tap to close.">
      <span class="ic" aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3" /><path d="M18 3v4h-4M6 21v-4h4" /></svg>
      </span>
      <span class="words">
        <b>Synced with {shown.from}</b>
        <span>{shown.text}</span>
      </span>
    </button>
    {#if sync.undo}
      <button type="button" class="undo" onclick={() => undoSync()}>Undo</button>
    {/if}
  </div>
{/if}

<style>
  .syncToast {
    position: fixed;
    top: calc(8px + env(safe-area-inset-top, 0px));
    left: 0;
    right: 0;
    z-index: 60;
    display: flex;
    justify-content: center;
    padding: 0 14px;
    pointer-events: none;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    animation: drop 0.32s cubic-bezier(0.2, 0.9, 0.3, 1.15) both;
  }
  .syncToast.leaving {
    animation: lift 0.24s ease-in both;
  }
  .box {
    pointer-events: auto;
    touch-action: none;
    width: 100%;
    max-width: 420px;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 14px;
    border: 1px solid var(--rule);
    border-radius: 16px;
    background: var(--card-solid, var(--card));
    color: var(--ink);
    box-shadow: 0 10px 28px rgba(44, 43, 54, 0.16);
    font: inherit;
    text-align: left;
  }
  .ic {
    flex: none;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--accent-soft);
    color: var(--accent);
  }
  .words {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .undo {
    pointer-events: auto;
    min-height: 44px;
    padding: 0 16px;
    border-radius: 999px;
    border: 1px solid var(--rule);
    background: var(--card-solid, var(--card));
    color: var(--ink);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  .words b {
    font-weight: 700;
    font-size: 0.98rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .words span {
    font-size: 0.85rem;
    color: var(--ink-soft);
  }
  @keyframes drop {
    from {
      transform: translateY(calc(-100% - 20px));
      opacity: 0;
    }
  }
  @keyframes lift {
    to {
      transform: translateY(calc(-100% - 20px));
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .syncToast,
    .syncToast.leaving {
      animation-duration: 0.01s;
    }
  }
</style>
