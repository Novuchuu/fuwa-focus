<script lang="ts">
  import { held, stopArranging, type HoldItem } from './hold.svelte';
  import { backStep } from './back.svelte';

  /* The menu a hold opens (hold.svelte.ts): the held thing lifted above a dimmed screen, the menu right by it. */
  const m = $derived(held.menu);
  const close = () => (held.menu = null);
  backStep(() => !!held.menu, close);
  /* Back also ends rearranging. */
  backStep(() => !!held.arranging, stopArranging);
  $effect(() => {
    document.body.classList.toggle('arrangingOn', !!held.arranging);
  });

  let menuEl = $state<HTMLElement>();
  const W = 260;
  const pos = $derived.by(() => {
    if (!m) return { top: 0, left: 0 };
    const r = m.rect;
    const h = m.items.length * 48 + 12;
    const below = r.bottom + 8 + h < innerHeight - 8;
    const top = below ? r.bottom + 8 : Math.max(8, r.top - 8 - h);
    const left = Math.max(8, Math.min(r.left + 12, innerWidth - W - 8));
    return { top, left };
  });

  function lift(el: HTMLElement, g: HTMLElement) {
    const r = m!.rect;
    g.setAttribute('aria-hidden', 'true');
    g.style.cssText += `;position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;margin:0;box-sizing:border-box;pointer-events:none;transform:scale(1.03);`;
    g.classList.add('heldGhost');
    el.appendChild(g);
    /* Rows without a colour of their own get the card colour, so they stand out from the dimmed screen. */
    if (getComputedStyle(g).backgroundColor === 'rgba(0, 0, 0, 0)') g.style.background = 'var(--card-solid)';
    return { destroy: () => g.remove() };
  }

  function pick(it: HoldItem) {
    close();
    it.run();
  }
  function key(e: KeyboardEvent) {
    if (!m) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const b = [...(menuEl?.querySelectorAll('button') ?? [])];
      const i = b.indexOf(document.activeElement as HTMLButtonElement);
      b[(i + (e.key === 'ArrowDown' ? 1 : b.length - 1)) % b.length]?.focus();
    }
  }
  $effect(() => {
    if (m) requestAnimationFrame(() => menuEl?.querySelector('button')?.focus({ preventScroll: true }));
  });
</script>

<svelte:window onkeydown={key} onresize={close} />

{#if held.arranging}
  <div class="arrangeBar" role="status">
    <span>Drag <b aria-hidden="true">≡</b> to change the order</span>
    <button class="btn primary" type="button" onclick={stopArranging}>Done</button>
  </div>
{/if}

{#if m}
  <div class="holdBack" role="presentation" onclick={close} oncontextmenu={(e) => { e.preventDefault(); close(); }}>
    <div class="ghostWrap" use:lift={m.ghost}></div>
  </div>
  <div class="holdMenu" role="menu" aria-label={m.label} bind:this={menuEl} style="top:{pos.top}px;left:{pos.left}px;width:{W}px">
    {#each m.items as it (it.label)}
      <button type="button" role="menuitem" class:danger={it.danger} onclick={() => pick(it)}><span class="hi" aria-hidden="true">{it.icon}</span>{it.label}</button>
    {/each}
  </div>
{/if}

<style>
  .holdBack{position:fixed;inset:0;z-index:60;background:rgba(30,25,40,.35);animation:fadeIn .15s ease-out}
  .ghostWrap :global(.heldGhost){border-radius:16px;box-shadow:0 10px 30px rgba(0,0,0,.25);transition:transform .15s}
  .holdMenu{position:fixed;z-index:61;display:flex;flex-direction:column;padding:6px;border:1px solid var(--rule);border-radius:14px;background:var(--card-solid);box-shadow:0 8px 24px rgba(0,0,0,.18);animation:pop .15s ease-out}
  .holdMenu button{display:flex;align-items:center;gap:12px;min-height:46px;padding:0 12px;border:0;border-radius:9px;background:none;text-align:left;font:inherit;color:var(--ink)}
  .holdMenu button:hover,.holdMenu button:focus-visible{background:var(--accent-soft);outline:none}
  .holdMenu button.danger{color:#c0392b}
  .hi{width:20px;text-align:center}
  .arrangeBar{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:45;display:flex;align-items:center;gap:14px;padding:10px 10px 10px 18px;border-radius:999px;background:var(--card-solid);border:1px solid var(--rule);box-shadow:0 8px 24px rgba(0,0,0,.18);white-space:nowrap;animation:pop .15s ease-out}
  @keyframes fadeIn{from{opacity:0}}
  @keyframes pop{from{opacity:0;transform:translateY(-4px) scale(.98)}}
  @media (prefers-reduced-motion:reduce){.holdBack,.holdMenu{animation:none}}
</style>
