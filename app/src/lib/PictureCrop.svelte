<script lang="ts">
  /*
   * Fit a picture in the circle: drag to move, pinch or use the slider to zoom. The square around the circle is
   * what gets saved, redrawn at 512 px as WebP, so nothing of the original file is kept.
   * "Remove white background" makes plain white around the drawing see-through (cutout.ts), so it sits on the
   * theme's colour like the built-in companions.
   */
  import { onDestroy, onMount } from 'svelte';
  import { PICTURE_ACCEPT, checkPicture } from './mine.svelte';
  import { cutPicture } from './cutout';

  let { source, title = 'Fit the picture', onuse, oncancel }: { source: Blob; title?: string; onuse: (b: Blob) => void; oncancel: () => void } = $props();

  let url = $state('');
  let w = $state(0);
  let h = $state(0);
  let err = $state('');
  let box = $state<HTMLDivElement>();
  let size = $state(300);

  /* zoom 1 = the picture just covers the square; x and y are the picture's top-left corner inside the square. */
  let zoom = $state(1);
  let x = $state(0);
  let y = $state(0);
  const base = $derived(w && h ? size / Math.min(w, h) : 1);
  const scale = $derived(base * zoom);

  function clamp() {
    x = Math.min(0, Math.max(size - w * scale, x));
    y = Math.min(0, Math.max(size - h * scale, y));
  }
  /* The picture as chosen, and the cut-out made from it (made once, the first time the switch is turned on). */
  let original: Blob | null = null;
  let cutCopy: Blob | null = null;
  let cut = $state(false);
  let cutting = $state(false);
  let cutNote = $state('');

  /** Show a picture. keep: leave the position and zoom as they are (switching to or from the cut-out). */
  function load(b: Blob, keep = false) {
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(b);
    const img = new Image();
    img.onload = () => {
      const same = keep && w && Math.abs(img.naturalWidth / img.naturalHeight - w / h) < 0.01;
      w = img.naturalWidth;
      h = img.naturalHeight;
      err = '';
      if (same) return;
      zoom = 1;
      x = (size - w * (size / Math.min(w, h))) / 2;
      y = (size - h * (size / Math.min(w, h))) / 2;
    };
    img.onerror = () => (err = "That picture couldn't be opened.");
    img.src = url;
  }
  onMount(() => {
    size = Math.min(340, box?.clientWidth ?? 300);
    original = source;
    load(source);
  });

  async function setCut(on: boolean) {
    cut = on;
    cutNote = '';
    if (!original) return;
    if (!on) return load(original, true);
    cutting = true;
    try {
      if (!cutCopy) {
        const r = await cutPicture(original, 2048);
        cutCopy = r.blob;
        if (r.removed < 0.01) cutNote = 'No plain white background was found around the edges.';
        else if (r.removed > 0.85) cutNote = 'Most of the picture was removed. If that looks wrong, turn this off.';
      }
      if (cut) load(cutCopy, true);
    } catch {
      cut = false;
      err = "The background couldn't be removed from this picture.";
    } finally {
      cutting = false;
    }
  }
  onDestroy(() => url && URL.revokeObjectURL(url));

  /* Zoom around the middle of the circle, so the face stays put. */
  function setZoom(z: number) {
    const next = Math.max(1, Math.min(4, z));
    const cx = (size / 2 - x) / scale;
    const cy = (size / 2 - y) / scale;
    zoom = next;
    x = size / 2 - cx * base * next;
    y = size / 2 - cy * base * next;
    clamp();
  }

  /* Dragging with one finger or the mouse; pinching with two fingers. */
  const pts = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  function down(e: PointerEvent) {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = Math.hypot(a.x - b.x, a.y - b.y) / zoom;
    }
  }
  function move(e: PointerEvent) {
    const p = pts.get(e.pointerId);
    if (!p) return;
    if (pts.size === 1) {
      x += e.clientX - p.x;
      y += e.clientY - p.y;
      clamp();
    }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && pinch) {
      const [a, b] = [...pts.values()];
      setZoom(Math.hypot(a.x - b.x, a.y - b.y) / pinch);
    }
  }
  function up(e: PointerEvent) {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = 0;
  }
  /* Arrow keys move it too, for anyone not using a mouse or touch. */
  function key(e: KeyboardEvent) {
    const step = e.shiftKey ? 20 : 5;
    if (e.key === 'ArrowLeft') x += step;
    else if (e.key === 'ArrowRight') x -= step;
    else if (e.key === 'ArrowUp') y += step;
    else if (e.key === 'ArrowDown') y -= step;
    else return;
    e.preventDefault();
    clamp();
  }

  let fileIn = $state<HTMLInputElement>();
  function another(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    try {
      original = checkPicture(f);
      cutCopy = null;
      if (cut) void setCut(true);
      else load(original);
    } catch (x) {
      err = x instanceof Error ? x.message : "That picture couldn't be used.";
    }
  }

  async function use() {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => {});
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    c.getContext('2d')?.drawImage(img, -x / scale, -y / scale, size / scale, size / scale, 0, 0, 512, 512);
    c.toBlob((b) => (b ? onuse(b) : (err = "That picture couldn't be saved.")), 'image/webp', 0.9);
  }
  const imgStyle = $derived(`width:${w * scale}px;height:${h * scale}px;transform:translate(${x}px,${y}px)`);
</script>

<div class="crop">
  <div class="makerHead">
    <button class="btn sm" type="button" onclick={oncancel}>Cancel</button>
    <h2>{title}</h2>
  </div>
  <p class="sub">Drag to move, pinch to zoom.</p>
  <!-- The picture is moved by dragging, pinching or the arrow keys, so this area takes focus and pointer events. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    class="cropBox"
    bind:this={box}
    style="width:{size}px;height:{size}px"
    role="application"
    aria-label="Picture position. Arrow keys move it."
    tabindex="0"
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    onkeydown={key}
  >
    {#if url && w}<img src={url} alt="" style={imgStyle} draggable="false" />{/if}
    <div class="cropRing" aria-hidden="true"></div>
  </div>
  <div class="row zoom">
    <button class="btn round" type="button" aria-label="Zoom out" onclick={() => setZoom(zoom - 0.2)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg></button>
    <input type="range" min="1" max="4" step="0.01" aria-label="Zoom" value={zoom} oninput={(e) => setZoom(+e.currentTarget.value)} />
    <button class="btn round" type="button" aria-label="Zoom in" onclick={() => setZoom(zoom + 0.2)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M12 5v14" /></svg></button>
  </div>
  <label class="switchRow cutRow">
    <span class="what"><b>Remove white background</b><small class="sub" aria-live="polite">{cutting ? 'Removing…' : cutNote || 'For drawings on plain white. The theme colour shows behind instead.'}</small></span>
    <input class="switch" type="checkbox" role="switch" checked={cut} disabled={cutting || !w} onchange={(e) => setCut(e.currentTarget.checked)} />
  </label>
  {#if url && w}
    <div class="cropPreview">
      <span class="sub">How it looks in the app</span>
      {#each [64, 40] as d (d)}
        <span class="mini" style="width:{d}px;height:{d}px">
          <img src={url} alt="" style="width:{w * scale * (d / size)}px;height:{h * scale * (d / size)}px;transform:translate({x * (d / size)}px,{y * (d / size)}px)" />
        </span>
      {/each}
    </div>
  {/if}
  {#if err}<p class="sub msg" role="alert">{err}</p>{/if}
  <input bind:this={fileIn} type="file" accept={PICTURE_ACCEPT} hidden onchange={another} />
  <div class="row">
    <button class="btn go" type="button" disabled={!w || cutting} onclick={use}>Use this</button>
    <button class="btn" type="button" onclick={() => fileIn?.click()}>Another picture</button>
  </div>
</div>
