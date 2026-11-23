/*
 * Holding things. Press and hold a habit, a notebook or a note: it lifts, the phone gives a small buzz, and a menu
 * of what you can do with it opens next to it (HoldMenu.svelte). On a computer, right-click opens the same menu.
 *
 * Things that can be put in order (habits, notebooks) have "Rearrange" in that menu. It turns on rearranging for
 * that list: each item gets a ≡ handle to drag it by, and a bar at the bottom says Done. Only the handle drags, so
 * the page still scrolls normally, and a hold never turns into a drag by accident.
 *
 * Every choice in a hold menu is also on screen somewhere (a ⋯ or × button), so nothing depends on holding:
 * screen readers and keyboards use those. The ≡ handles also move with the arrow keys.
 *
 *   <div use:hold={{ items: () => [...], drag: { group: 'habits', id: h.id, move: (id, to) => …, done: save } }}>
 */
import { selectionFeedback } from '@tauri-apps/plugin-haptics';
import { inApp, onPhone } from './native';

export interface HoldItem {
  icon: string;
  label: string;
  danger?: boolean;
  run: () => void;
}
export interface DragSpec {
  group: string;
  id: string;
  /** Put item `id` where `to` is. */
  move: (id: string, to: string) => void;
  /** Called when a drag ends (save). */
  done: () => void;
  /** Its name, for the handle's label. */
  name?: string;
}
export interface HoldOpts {
  items: () => HoldItem[];
  /** Name shown to screen readers for the menu. */
  label?: string;
  drag?: DragSpec;
}

/**
 * The open menu (its items, where the held thing is on screen, a copy of it to show lifted), and which list is
 * being rearranged ('' = none).
 */
export const held = $state<{ menu: { items: HoldItem[]; label: string; rect: DOMRect; ghost: HTMLElement } | null; arranging: string; done: (() => void) | null }>({
  menu: null,
  arranging: '',
  done: null
});

/* A little shorter than Android's own long-press (about 400 ms), so the app's menu opens before the system's. */
const HOLD_MS = 380;
const SLOP = 10;

export function tick(): void {
  if (inApp() && onPhone()) {
    selectionFeedback().catch(() => {});
    return;
  }
  try {
    navigator.vibrate?.(12);
  } catch {
    /* no vibration here */
  }
}

export function stopArranging(): void {
  const d = held.done;
  held.arranging = '';
  held.done = null;
  d?.();
}

function openMenu(node: HTMLElement, o: HoldOpts) {
  const items = o.items();
  const d = o.drag;
  if (d) {
    /* "Rearrange" goes before anything that deletes. */
    const at = items.findIndex((x) => x.danger);
    const it: HoldItem = { icon: '↕', label: 'Rearrange', run: () => { held.arranging = d.group; held.done = d.done; } };
    items.splice(at < 0 ? items.length : at, 0, it);
  }
  if (!items.length) return;
  const rect = node.getBoundingClientRect();
  const ghost = node.cloneNode(true) as HTMLElement;
  ghost.removeAttribute('id');
  for (const x of ghost.querySelectorAll('[id]')) x.removeAttribute('id');
  held.menu = { items, label: o.label ?? 'Options', rect, ghost };
}

/* After a hold the finger lifts over the thing; that would count as a tap, so the next click is swallowed. */
function swallowClick() {
  const stop = (e: Event) => {
    e.stopPropagation();
    e.preventDefault();
  };
  addEventListener('click', stop, { capture: true, once: true });
  setTimeout(() => removeEventListener('click', stop, { capture: true }), 600);
}

function scroller(el: HTMLElement): HTMLElement {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return (document.scrollingElement as HTMLElement) ?? document.documentElement;
}

export function hold(node: HTMLElement, opts: HoldOpts) {
  let o = opts;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let fired = false;
  let sx = 0, sy = 0;
  node.classList.add('holdable');

  const clear = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  const arranging = () => !!o.drag && held.arranging === o.drag.group;

  function down(e: PointerEvent) {
    if (!e.isPrimary || e.button !== 0 || held.arranging) return;
    fired = false;
    sx = e.clientX;
    sy = e.clientY;
    clear();
    timer = setTimeout(() => {
      timer = null;
      fired = true;
      tick();
      openMenu(node, o);
    }, HOLD_MS);
  }
  function move(e: PointerEvent) {
    if (e.isPrimary && !fired && Math.hypot(e.clientX - sx, e.clientY - sy) > SLOP) clear();
  }
  function up() {
    clear();
    if (fired) swallowClick();
    fired = false;
  }
  function cancel() {
    clear();
    fired = false;
  }
  /* Once the menu is open, the finger moving shouldn't scroll the page underneath it. */
  function touchMove(e: TouchEvent) {
    if (fired) e.preventDefault();
  }
  /* Right-click on a computer; on a phone the browser's own long-press menu is kept away. */
  function context(e: MouseEvent) {
    e.preventDefault();
    if (fired || held.arranging) return;
    clear();
    tick();
    openMenu(node, o);
  }
  /* While its list is being rearranged, taps on the thing itself do nothing (only the handle works). */
  function blockTap(e: MouseEvent) {
    if (arranging() && !(e.target as HTMLElement).closest('.dragHandle')) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  /* ---------- rearranging: the ≡ handle ---------- */
  let handle: HTMLButtonElement | null = null;
  let dragging = false;
  let px = 0, py = 0, hx = 0, hy = 0;
  let left0 = 0, top0 = 0, tx = 0, ty = 0;
  let lastMove = 0;
  let raf = 0;

  function place() {
    const r = node.getBoundingClientRect();
    tx = px - hx - (r.left - tx - left0);
    ty = py - hy - (r.top - ty - top0);
    node.style.transform = `translate(${tx}px, ${ty}px) scale(1.02)`;
  }
  function autoScroll() {
    if (!dragging) return;
    const edge = 80;
    const s = scroller(node);
    const v = py < edge ? -(edge - py) / 4 : py > innerHeight - edge ? (py - (innerHeight - edge)) / 4 : 0;
    if (v) {
      s.scrollTop += v;
      place();
    }
    raf = requestAnimationFrame(autoScroll);
  }
  function overOther(): HTMLElement | undefined {
    const g = o.drag!.group;
    return document
      .elementsFromPoint(px, py)
      .map((x) => x.closest<HTMLElement>(`[data-hold-group="${g}"]`))
      .find((x): x is HTMLElement => !!x && x !== node);
  }
  function hDown(e: PointerEvent) {
    if (!e.isPrimary || !o.drag) return;
    e.preventDefault();
    e.stopPropagation();
    handle!.setPointerCapture(e.pointerId);
    dragging = true;
    const r = node.getBoundingClientRect();
    left0 = r.left;
    top0 = r.top;
    tx = ty = 0;
    hx = px = e.clientX;
    hy = py = e.clientY;
    node.classList.add('dragging');
    tick();
    raf = requestAnimationFrame(autoScroll);
  }
  function hMove(e: PointerEvent) {
    if (!dragging) return;
    px = e.clientX;
    py = e.clientY;
    place();
    if (Date.now() - lastMove < 120) return;
    const under = overOther();
    if (under?.dataset.holdId) {
      lastMove = Date.now();
      o.drag!.move(o.drag!.id, under.dataset.holdId);
      requestAnimationFrame(place);
    }
  }
  function hUp() {
    if (!dragging) return;
    dragging = false;
    cancelAnimationFrame(raf);
    node.classList.remove('dragging');
    node.style.transform = '';
    tx = ty = 0;
    o.drag?.done();
  }
  /* Arrow keys on a focused handle move it one place. */
  function hKey(e: KeyboardEvent) {
    if (!o.drag || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const all = [...document.querySelectorAll<HTMLElement>(`[data-hold-group="${o.drag.group}"]`)];
    const i = all.indexOf(node);
    const to = all[i + (e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 1)];
    if (!to?.dataset.holdId) return;
    o.drag.move(o.drag.id, to.dataset.holdId);
    o.drag.done();
    requestAnimationFrame(() => handle?.focus());
  }
  function showHandle(on: boolean) {
    node.classList.toggle('arranging', on);
    if (on && !handle) {
      handle = document.createElement('button');
      handle.type = 'button';
      handle.className = 'dragHandle';
      handle.textContent = '≡';
      handle.setAttribute('aria-label', `Move ${o.drag?.name ?? o.label ?? 'this'} (drag, or use the arrow keys)`);
      handle.addEventListener('pointerdown', hDown);
      handle.addEventListener('pointermove', hMove);
      handle.addEventListener('pointerup', hUp);
      handle.addEventListener('pointercancel', hUp);
      handle.addEventListener('keydown', hKey);
      node.appendChild(handle);
    } else if (!on && handle) {
      handle.remove();
      handle = null;
    }
  }
  function sync() {
    if (o.drag) {
      node.dataset.holdGroup = o.drag.group;
      node.dataset.holdId = o.drag.id;
    }
  }
  sync();
  const stopWatch = $effect.root(() => {
    $effect(() => {
      showHandle(arranging());
    });
  });

  node.addEventListener('pointerdown', down);
  node.addEventListener('pointermove', move);
  node.addEventListener('pointerup', up);
  node.addEventListener('pointercancel', cancel);
  node.addEventListener('touchmove', touchMove, { passive: false });
  node.addEventListener('contextmenu', context);
  node.addEventListener('click', blockTap, true);
  return {
    update(n: HoldOpts) {
      o = n;
      sync();
      showHandle(arranging());
    },
    destroy() {
      clear();
      cancelAnimationFrame(raf);
      stopWatch();
      showHandle(false);
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerup', up);
      node.removeEventListener('pointercancel', cancel);
      node.removeEventListener('touchmove', touchMove);
      node.removeEventListener('contextmenu', context);
      node.removeEventListener('click', blockTap, true);
    }
  };
}

/** Move item `id` to where `to` is in a list of things with ids (for drag to reorder). */
export function moveTo<T extends { id: string }>(list: T[], id: string, to: string): void {
  const from = list.findIndex((x) => x.id === id);
  const at = list.findIndex((x) => x.id === to);
  if (from < 0 || at < 0 || from === at) return;
  const [x] = list.splice(from, 1);
  list.splice(at, 0, x);
}
