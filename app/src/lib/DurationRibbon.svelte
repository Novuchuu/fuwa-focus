<script lang="ts">
  /*
   * The Simple timer's length picker: a slider with a tick ribbon, the usual lengths marked, and a pencil to type
   * an exact number. The slider covers 5 minutes to 3 hours (180) in steps of 5; anything else (1 to 4) is typed. A saved length
   * outside the slider's range still shows correctly in the readout and parks the thumb at the nearest end.
   */
  let { value, disabled = false, onpick }: { value: number; disabled?: boolean; onpick: (minutes: number) => void } = $props();

  const MIN = 5;
  const MAX = 180;
  const STEP = 5;
  const MARKS = [25, 45, 60, 90, 120, 180];
  const TICKS = Array.from({ length: (MAX - MIN) / STEP + 1 }, (_, i) => MIN + i * STEP);
  const LAST = TICKS.length - 1;

  let typing = $state(false);
  /* The length while the thumb is being dragged (the clock follows it as it moves). */
  let drag = $state<number | null>(null);

  const shown = $derived(drag ?? value);
  const snapped = $derived(Math.min(MAX, Math.max(MIN, Math.round(shown / STEP) * STEP)));
  const pos = $derived((snapped - MIN) / (MAX - MIN));

  let now = $state(Date.now());
  $effect(() => {
    const id = setInterval(() => (now = Date.now()), 30000);
    return () => clearInterval(id);
  });
  const endsAt = $derived(new Date(now + shown * 60000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
  const at = (m: number): number => (m - MIN) / STEP;
  /* Focus the box as soon as it appears (and again after the tap that opened it settles), so the number pad comes up. */
  function focusNow(node: HTMLInputElement) {
    node.focus();
    requestAnimationFrame(() => node.focus());
  }
  /* Typing an exact length: tap the pencil and the big number becomes a box with the number pad up. */
  function commit(raw: string) {
    if (!typing) return;
    typing = false;
    const n = parseInt(raw.replace(/\D/g, ''), 10);
    if (n >= 1) onpick(Math.min(180, n));
  }
</script>

<div class="ribbon" class:off={disabled}>
  <div class="top">
    <div class="big">
      {#if typing}
        <input class="bigIn" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="3" autocomplete="off" aria-label="Session length in minutes (1 to 180)"
          value={value} use:focusNow onfocus={(e) => e.currentTarget.select()}
          onkeydown={(e) => { if (e.key === 'Enter') commit(e.currentTarget.value); else if (e.key === 'Escape') typing = false; }}
          onblur={(e) => commit(e.currentTarget.value)} />
        <span>min</span>
      {:else}
        <b>{shown}</b><span>min</span>
      {/if}
      <button class="pen" type="button" aria-label="Type an exact length" aria-pressed={typing} {disabled} onmousedown={(e) => typing && e.preventDefault()} onclick={() => (typing = !typing)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z" /></svg>
      </button>
    </div>
    {#if !disabled}<span class="ends">Ends at {endsAt}</span>{/if}
  </div>


  <div class="slider" style="--p:{pos}">
    <input
      type="range"
      min={MIN}
      max={MAX}
      step={STEP}
      value={snapped}
      {disabled}
      aria-label="Session length in minutes"
      aria-valuetext="{shown} minutes"
      oninput={(e) => {
        drag = +e.currentTarget.value;
        /* The clock above follows the thumb while it moves. */
        onpick(drag);
      }}
      onchange={(e) => {
        onpick(+e.currentTarget.value);
        drag = null;
      }}
    />
    <div class="scale" aria-hidden="true" style="--n:{LAST}">
      {#each TICKS as m (m)}<i class="t" class:big={MARKS.includes(m)} style="--i:{at(m)}"></i>{/each}
      {#each MARKS as m (m)}<span class="l" class:on={m === snapped} style="--i:{at(m)}">{m}</span>{/each}
    </div>
  </div>
</div>

<style>
  .ribbon{display:flex;flex-direction:column;gap:6px}
  .ribbon.off{opacity:.55}
  .top{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
  .big{display:flex;align-items:baseline;gap:6px}
  .big b{font-family:var(--display);font-size:3.2rem;line-height:1;font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:-.02em}
  .big span{color:var(--ink-soft);font-size:1.05rem}
  .pen{align-self:center;margin-left:4px;width:44px;height:44px;border-radius:50%;border:1px solid var(--rule);background:var(--card);display:grid;place-items:center;color:var(--ink-soft)}
  .pen svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
  .bigIn{width:3.2ch;font-family:var(--display);font-size:3.2rem;line-height:1;font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:-.02em;padding:0 4px;border:0;border-bottom:3px solid var(--accent);border-radius:0;background:transparent;color:var(--ink);outline:none}
  .pen[aria-pressed="true"]{background:var(--accent-soft);border-color:var(--accent);color:var(--ink)}
  .ends{background:var(--accent-soft);color:var(--ink);border-radius:999px;padding:5px 12px;font-size:.82rem}

  .slider{position:relative;height:88px;--thumb:30px;--cut:calc(var(--thumb) / 2 + (100% - var(--thumb)) * var(--p))}
  input[type="range"]{-webkit-appearance:none;appearance:none;position:absolute;left:0;top:0;width:100%;height:44px;margin:0;background:transparent;cursor:pointer;touch-action:pan-y}
  input[type="range"]:disabled{cursor:default}
  input[type="range"]::-webkit-slider-runnable-track{height:10px;border-radius:999px;background:linear-gradient(to right,var(--accent) var(--cut),var(--rule) var(--cut))}
  input[type="range"]::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:var(--thumb);height:var(--thumb);margin-top:-10px;box-sizing:border-box;border-radius:50%;background:var(--card-solid);border:4px solid var(--accent);box-shadow:0 3px 8px rgba(0,0,0,.22)}
  input[type="range"]::-moz-range-track{height:10px;border-radius:999px;background:var(--rule)}
  input[type="range"]::-moz-range-progress{height:10px;border-radius:999px;background:var(--accent)}
  input[type="range"]::-moz-range-thumb{width:var(--thumb);height:var(--thumb);box-sizing:border-box;border-radius:50%;background:var(--card-solid);border:4px solid var(--accent);box-shadow:0 3px 8px rgba(0,0,0,.22)}

  .scale{position:absolute;left:calc(var(--thumb) / 2);right:calc(var(--thumb) / 2);top:46px;height:40px;pointer-events:none}
  .t{position:absolute;left:calc(var(--i) * 100% / var(--n));top:0;width:1.5px;height:7px;margin-left:-.75px;border-radius:1px;background:var(--rule)}
  .t.big{height:13px;background:var(--line)}
  .l{position:absolute;left:calc(var(--i) * 100% / var(--n));top:20px;transform:translateX(-50%);font-size:.78rem;color:var(--ink-soft);font-variant-numeric:tabular-nums}
  .l.on{color:var(--ink);font-weight:700}
</style>
