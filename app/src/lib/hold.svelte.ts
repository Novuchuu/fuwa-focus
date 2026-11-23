/*
 * Holding things. Press and hold a habit, a notebook or a note: it lifts, the phone gives a small buzz, and a menu
 * of what you can do with it opens next to it (HoldMenu.svelte). Keep holding and drag instead, and it moves to a
 * new place in its list. On a computer, right-click opens the same menu, and a held mouse button drags.
 *
 * Every choice in a hold menu is also on screen somewhere (a ⋯ or × button), so nothing depends on holding:
 * screen readers and keyboards use those.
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
export interface HoldOpts {
  items: () => HoldItem[];
  /** Name shown to screen readers for the menu. */
  label?: string;
  drag?: { group: string; id: string; move: (id: string, to: string) => void; done: () => void };
}

/** The open menu: its items, where the held thing is on screen, and a copy of it to show lifted. */
export const held = $state<{ menu: { items: HoldItem[]; label: string; rect: DOMRect; ghost: HTMLElement } | null }>({ menu: null });

const HOLD_MS = 450;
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

function openMenu(node: HTMLElement, o: HoldOpts) {
  const items = o.items();
  if (!items.length) return;
  const rect = node.getBoundingClientRect();
  const ghost = node.cloneNode(true) as HTMLElement;
  ghost.removeAttribute('id');
  for (const x of ghost.querySelectorAll('[id]')) x.removeAttribute('id');
  held.menu = { items, label: o.label ?? 'Options', rect, ghost };
}

/* After a hold or a drag the finger lifts over the thing; that would count as a tap, so the next click is swallowed. */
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
  let dragging = false;
  let sx = 0, sy = 0, px = 0, py = 0;
  /* Where the thing sat when the drag began, and the offset it's drawn at now. */
  let left0 = 0, top0 = 0, tx = 0, ty = 0;
  let lastMove = 0;
  let raf = 0;
  if (o.drag) node.dataset.holdGroup = o.drag.group;
  if (o.drag) node.dataset.holdId = o.drag.id;
  node.classList.add('holdable');

  const clear = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };

  function place() {
    const r = node.getBoundingClientRect();
    const layL = r.left - tx;
    const layT = r.top - ty;
    tx = px - sx - (layL - left0);
    ty = py - sy - (layT - top0);
    node.style.transform = `translate(${tx}px, ${ty}px) scale(1.03)`;
  }

  function autoScroll() {
    if (!dragging) return;
    const edge = 70;
    const s = scroller(node);
    const v = py < edge ? -(edge - py) / 4 : py > innerHeight - edge ? (py - (innerHeight - edge)) / 4 : 0;
    if (v) {
      s.scrollTop += v;
      place();
    }
    raf = requestAnimationFrame(autoScroll);
  }

  function startDrag() {
    if (!o.drag) return;
    dragging = true;
    held.menu = null;
    const r = node.getBoundingClientRect();
    left0 = r.left;
    top0 = r.top;
    tx = ty = 0;
    sx = px;
    sy = py;
    node.classList.add('dragging');
    raf = requestAnimationFrame(autoScroll);
  }

  function dragMove() {
    place();
    const d = o.drag!;
    if (Date.now() - lastMove < 120) return;
    const under = document
      .elementsFromPoint(px, py)
      .map((x) => x.closest<HTMLElement>(`[data-hold-group="${d.group}"]`))
      .find((x) => x && x !== node);
    if (under && under.dataset.holdId) {
      lastMove = Date.now();
      d.move(d.id, under.dataset.holdId);
      /* The list re-renders with it in its new place; redraw it under the finger once it has. */
      requestAnimationFrame(place);
    }
  }

  function endDrag() {
    dragging = false;
    cancelAnimationFrame(raf);
    node.classList.remove('dragging');
    node.style.transform = '';
    tx = ty = 0;
    o.drag?.done();
  }

  function down(e: PointerEvent) {
    if (!e.isPrimary || e.button !== 0) return;
    fired = false;
    sx = px = e.clientX;
    sy = py = e.clientY;
    clear();
    const pid = e.pointerId;
    timer = setTimeout(() => {
      timer = null;
      fired = true;
      try {
        node.setPointerCapture(pid);
      } catch {
        /* the pointer is already gone */
      }
      tick();
      openMenu(node, o);
      sx = px;
      sy = py;
    }, HOLD_MS);
  }
  function move(e: PointerEvent) {
    if (!e.isPrimary) return;
    px = e.clientX;
    py = e.clientY;
    if (dragging) return dragMove();
    const far = Math.hypot(px - sx, py - sy) > SLOP;
    if (!fired && far) clear();
    else if (fired && far && o.drag) startDrag();
  }
  function up() {
    clear();
    if (dragging) endDrag();
    if (fired) swallowClick();
    fired = false;
  }
  function cancel() {
    clear();
    if (dragging) endDrag();
    fired = false;
  }
  /* Once held, the finger moving must drag the thing, not scroll the page. */
  function touchMove(e: TouchEvent) {
    if (fired || dragging) e.preventDefault();
  }
  /* Right-click on a computer; on a phone the long-press menu of the browser itself is kept away. */
  function context(e: MouseEvent) {
    e.preventDefault();
    if (fired || dragging) return;
    clear();
    tick();
    openMenu(node, o);
  }

  node.addEventListener('pointerdown', down);
  node.addEventListener('pointermove', move);
  node.addEventListener('pointerup', up);
  node.addEventListener('pointercancel', cancel);
  node.addEventListener('touchmove', touchMove, { passive: false });
  node.addEventListener('contextmenu', context);
  return {
    update(n: HoldOpts) {
      o = n;
      if (o.drag) {
        node.dataset.holdGroup = o.drag.group;
        node.dataset.holdId = o.drag.id;
      }
    },
    destroy() {
      clear();
      cancelAnimationFrame(raf);
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerup', up);
      node.removeEventListener('pointercancel', cancel);
      node.removeEventListener('touchmove', touchMove);
      node.removeEventListener('contextmenu', context);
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
