/*
 * On a computer the menu is always there (hold, or right-click); on a phone it's experimental (Settings →
 * Experimental → "Hold for a menu on the phone"). Holding and sliding to move a habit or
 * notebook always works: with the menu off, a hold just lifts the thing (and buzzes) until the finger slides. Notes (`text: true`) keep their words selectable: on a computer a mouse hold selects
 * text, and right-click on selected words gives the usual menu; on a phone with "Select words in notes" on, a
 * press selects words instead of opening the menu.
 *
 * Holding things. Press and hold a habit, a notebook or a note: it lifts, the phone gives a small buzz, and a menu
 * of what you can do with it opens next to it (HoldMenu.svelte). On a computer, right-click opens the same menu.
 *
 * Things that can be put in order (habits, notebooks) can be moved two ways: keep holding after the menu opens and
 * slide the finger (past DRAG_START, so a shaky thumb doesn't start a drag), and the thing follows it; or pick
 * "Rearrange" in the menu, which gives each item in the list a ≡ handle to drag, and a Done bar at the bottom.
 *
 * Every choice in a hold menu is also on screen somewhere (a ⋯ or × button), so nothing depends on holding:
 * screen readers and keyboards use those. The ≡ handles also move with the arrow keys.
 *
 *   <div use:hold={{ items: () => [...], drag: { group: 'habits', id: h.id, move: (id, to) => …, done: save } }}>
 */
import { selectionFeedback } from '@tauri-apps/plugin-haptics';
import { inApp, onPhone } from './native';
import { S } from './store.svelte';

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
  /** The list's order (ids) and a way to put it back, so a cancelled drag (Esc, or leaving the window) undoes itself. */
  order?: () => string[];
  setOrder?: (ids: string[]) => void;
}
export interface HoldOpts {
  items: () => HoldItem[];
  /** Name shown to screen readers for the menu. */
  label?: string;
  drag?: DragSpec;
  /** It holds words someone may want to select (a note). */
  text?: boolean;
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
/* How far the finger must slide, after the menu has opened, before the held thing starts moving instead. */
const DRAG_START = 28;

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
  /* A copy: adding Rearrange must not change the list the thing gave us (it may hand back the same one each time). */
  const items = [...o.items()];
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
  let sx = 0, sy = 0, lastX = 0, lastY = 0;

  const clear = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  const arranging = () => !!o.drag && held.arranging === o.drag.group;
  /* The menu: always on a computer; on a phone only when switched on in Experimental. */
  const enabled = () => S.labs.hold || !onPhone();
  /* Words that should stay selectable here: always with a mouse, and on a phone when that's switched on. */
  const selectable = (mouse: boolean) => !!o.text && (mouse || !onPhone() || S.labs.select);

  /* The held thing, lifted (when no menu opens, this is the only sign the hold worked). */
  const lift = (on: boolean) => node.classList.toggle('lifted', on);
  /* The hold went through: the menu if it's switched on, else just the lift (sliding then moves it). */
  function fire() {
    timer = null;
    fired = true;
    tick();
    if (enabled()) openMenu(node, o);
    else lift(true);
  }

  function down(e: PointerEvent) {
    if ((!enabled() && !o.drag) || !e.isPrimary || e.button !== 0 || held.arranging) return;
    if (selectable(e.pointerType === 'mouse')) return;
    fired = false;
    sx = lastX = e.clientX;
    sy = lastY = e.clientY;
    const pid = e.pointerId;
    clear();
    timer = setTimeout(() => {
      sx = lastX;
      sy = lastY;
      try {
        node.setPointerCapture(pid);
      } catch {
        /* the finger already lifted */
      }
      fire();
    }, HOLD_MS);
  }
  /*
   * The same hold from touch events, in case a phone's web view doesn't send pointer events for a held finger.
   * Only starts when the pointer events haven't already.
   */
  function tStart(e: TouchEvent) {
    if ((!enabled() && !o.drag) || held.arranging || timer || fired || e.touches.length !== 1 || selectable(false)) return;
    const t = e.touches[0];
    sx = lastX = t.clientX;
    sy = lastY = t.clientY;
    timer = setTimeout(fire, HOLD_MS);
  }
  function tMove(e: TouchEvent) {
    const t = e.touches[0];
    if (t && !fired && timer && Math.hypot(t.clientX - sx, t.clientY - sy) > SLOP) clear();
  }
  function tEnd() {
    if (dragging) return;
    lift(false);
    clear();
    if (fired) swallowClick();
    fired = false;
  }

  function move(e: PointerEvent) {
    if (!e.isPrimary) return;
    lastX = e.clientX;
    lastY = e.clientY;
    if (dragging) return;
    const far = Math.hypot(e.clientX - sx, e.clientY - sy);
    if (!fired && far > SLOP) clear();
    else if (fired && o.drag && far > DRAG_START) {
      held.menu = null;
      beginDrag(e.clientX, e.clientY);
    }
  }
  function up() {
    lift(false);
    clear();
    if (dragging) endDrag();
    if (fired) swallowClick();
    fired = false;
  }
  function cancel() {
    lift(false);
    clear();
    if (dragging) cancelDrag();
    fired = false;
  }
  /* Once the menu is open (or the thing is moving), the finger shouldn't scroll the page underneath. */
  function touchMove(e: TouchEvent) {
    if (fired || dragging) e.preventDefault();
  }
  /* Right-click on a computer; on a phone the browser's own long-press menu is kept away. */
  function context(e: MouseEvent) {
    if (!enabled()) return;
    /* Right-click on selected words: the usual menu (Copy...). */
    const sel = getSelection();
    if (o.text && sel && !sel.isCollapsed && sel.anchorNode && node.contains(sel.anchorNode)) return;
    if (o.text && onPhone() && S.labs.select) return;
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
  /* While dragging: the order it started from, and the listeners that end or cancel it from anywhere. */
  let startOrder: string[] | null = null;
  const onWinUp = () => dragging && endDrag();
  const onWinBlur = () => dragging && cancelDrag();
  const onWinKey = (e: KeyboardEvent) => {
    if (dragging && e.key === 'Escape') {
      e.preventDefault();
      cancelDrag();
    }
  };
  const onLeave = () => dragging && cancelDrag();
  /*
   * Moves are followed on the whole window, not just the thing: when it moves to its new place in the list the
   * browser drops its hold on the pointer, and the thing would stop hearing about the finger.
   */
  const onWinMove = (e: PointerEvent) => {
    if (!dragging || !e.isPrimary) return;
    /* No button down any more: it was let go outside the window. Put it back. */
    if (e.pointerType === 'mouse' && e.buttons === 0) return cancelDrag();
    dragTo(e.clientX, e.clientY);
  };
  function watch(on: boolean) {
    const f = on ? addEventListener : removeEventListener;
    f('pointermove', onWinMove as EventListener, true);
    f('pointerup', onWinUp, true);
    f('pointercancel', onWinBlur, true);
    f('blur', onWinBlur);
    f('keydown', onWinKey, true);
    const d = on ? document.documentElement.addEventListener.bind(document.documentElement) : document.documentElement.removeEventListener.bind(document.documentElement);
    d('mouseleave', onLeave);
  }

  function beginDrag(x: number, y: number) {
    lift(false);
    /* Only one thing moves at a time: anything left mid-drag is put down first. */
    for (const el of document.querySelectorAll<HTMLElement>('.holdable.dragging')) {
      el.classList.remove('dragging');
      el.style.transform = '';
    }
    dragging = true;
    startOrder = o.drag?.order?.() ?? null;
    const r = node.getBoundingClientRect();
    left0 = r.left;
    top0 = r.top;
    tx = ty = 0;
    hx = px = x;
    hy = py = y;
    node.classList.add('dragging');
    watch(true);
    tick();
    raf = requestAnimationFrame(autoScroll);
  }
  function dragTo(x: number, y: number) {
    /* Gone past the edge of the window: cancel, rather than guess where it was meant to go. */
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return cancelDrag();
    px = x;
    py = y;
    place();
    if (Date.now() - lastMove < 120) return;
    const under = overOther();
    if (under?.dataset.holdId) {
      lastMove = Date.now();
      o.drag!.move(o.drag!.id, under.dataset.holdId);
      requestAnimationFrame(place);
    }
  }
  function settle() {
    dragging = false;
    watch(false);
    cancelAnimationFrame(raf);
    node.classList.remove('dragging');
    node.style.transform = '';
    tx = ty = 0;
  }
  function endDrag() {
    if (!dragging) return;
    settle();
    startOrder = null;
    o.drag?.done();
  }
  /* Put everything back where it was before this drag. */
  function cancelDrag() {
    if (!dragging) return;
    settle();
    if (startOrder && o.drag?.setOrder) o.drag.setOrder(startOrder);
    startOrder = null;
    o.drag?.done();
  }
  function hDown(e: PointerEvent) {
    if (!e.isPrimary || !o.drag) return;
    e.preventDefault();
    e.stopPropagation();
    handle!.setPointerCapture(e.pointerId);
    beginDrag(e.clientX, e.clientY);
  }
  function hUp() {
    if (dragging) endDrag();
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
      handle.addEventListener('pointerup', hUp);
      handle.addEventListener('pointercancel', () => cancelDrag());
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
      /* No text selection or browser long-press menu on held things, only while holding is switched on. */
      node.classList.toggle('holdable', (enabled() || !!o.drag) && !o.text);
    });
  });

  node.addEventListener('pointerdown', down);
  node.addEventListener('pointermove', move);
  node.addEventListener('pointerup', up);
  node.addEventListener('pointercancel', cancel);
  node.addEventListener('touchmove', touchMove, { passive: false });
  node.addEventListener('touchstart', tStart, { passive: true });
  node.addEventListener('touchmove', tMove, { passive: true });
  node.addEventListener('touchend', tEnd);
  node.addEventListener('touchcancel', tEnd);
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
      node.removeEventListener('touchstart', tStart);
      node.removeEventListener('touchmove', tMove);
      node.removeEventListener('touchend', tEnd);
      node.removeEventListener('touchcancel', tEnd);
      node.removeEventListener('contextmenu', context);
      node.removeEventListener('click', blockTap, true);
      if (dragging) settle();
    }
  };
}

/** Move item `id` to where `to` is in a list of things with ids (for drag to reorder). */
/** For DragSpec.order / setOrder: a list's ids, and putting a list back into a saved order. */
export const idsOf = (list: { id: string }[]): string[] => list.map((x) => x.id);
export function putInOrder<T extends { id: string }>(list: T[], ids: string[]): void {
  const at = new Map(ids.map((id, i) => [id, i]));
  list.sort((a, b) => (at.get(a.id) ?? 1e9) - (at.get(b.id) ?? 1e9));
}

export function moveTo<T extends { id: string }>(list: T[], id: string, to: string): void {
  const from = list.findIndex((x) => x.id === id);
  const at = list.findIndex((x) => x.id === to);
  if (from < 0 || at < 0 || from === at) return;
  const [x] = list.splice(from, 1);
  list.splice(at, 0, x);
}
