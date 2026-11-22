<script lang="ts">
  import { addSound, nameFromFile } from './mine.svelte';
  import { probeSound, downloadSound, cancelSoundDownload, type SoundProbe } from './native';
  import { sizeText } from './fmt';
  import { S } from './store.svelte';

  /*
   * Add a background sound from a link. First the link is checked and its size shown, then (once the person
   * says the sound is theirs to use) it downloads with a progress bar and Cancel, is checked by actually
   * playing it, and is added like a file would be. There's no size cap: the size is shown, the person decides.
   */
  let { ondone }: { ondone: (msg: string) => void } = $props();

  let url = $state('');
  let step = $state<'enter' | 'checking' | 'ready' | 'loading' | 'adding'>('enter');
  let probe = $state<SoundProbe | null>(null);
  let name = $state('');
  let allowed = $state(false);
  let got = $state(0);
  let total = $state<number | null>(null);
  let err = $state('');

  async function check() {
    err = '';
    const link = url.trim();
    if (!link) return;
    step = 'checking';
    try {
      probe = await probeSound(link);
      name = nameFromFile(probe.name);
      step = 'ready';
    } catch (e) {
      err = e instanceof Error ? e.message : "Couldn't check that link.";
      step = 'enter';
    }
  }
  async function download() {
    if (!probe || !allowed) return;
    err = '';
    step = 'loading';
    got = 0;
    total = probe.size;
    try {
      const bytes = await downloadSound(url.trim(), (g, t) => {
        got = g;
        if (t) total = t;
      });
      step = 'adding';
      const type = probe.kind.startsWith('audio/') ? probe.kind : '';
      const id = await addSound(new File([bytes], probe.name, { type }), name);
      ondone(`"${S.mine.sounds.find((x) => x.id === id)?.name ?? name}" added (${sizeText(bytes.byteLength)}). It plays offline from now on.`);
    } catch (e) {
      const m = e instanceof Error ? e.message : '';
      err = m === 'cancelled' ? 'Download cancelled. Nothing was added.' : m || "That sound couldn't be added.";
      step = 'ready';
    }
  }
  const pct = $derived(total ? Math.min(100, Math.round((got / total) * 100)) : null);
</script>

<div class="sfl">
  <label class="f" for="sflUrl">Link to a sound file
    <input id="sflUrl" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://…/rain.mp3" bind:value={url} disabled={step === 'loading' || step === 'adding'} oninput={() => { if (step === 'ready') { step = 'enter'; probe = null; } }} />
  </label>
  <p class="sub">A link to a sound file (.mp3, .m4a, .ogg, .wav). Not YouTube or Spotify pages.</p>

  {#if step === 'enter' || step === 'checking'}
    <div class="row">
      <button class="btn sm go2" type="button" disabled={!url.trim() || step === 'checking'} onclick={check}>{step === 'checking' ? 'Checking…' : 'Check the link'}</button>
      <button class="btn sm" type="button" onclick={() => ondone('')}>Cancel</button>
    </div>
  {:else if probe}
    <div class="found pageCard">
      <div class="fTop"><b>{probe.name}</b><span class="sub">{probe.host}</span></div>
      <p class="size">{probe.size ? `It's ${sizeText(probe.size)}.` : "The site doesn't say how big it is."} {probe.size && probe.size > 50_000_000 ? 'That’s a big one; Settings → Storage shows what your sounds take.' : ''}</p>
      {#if step === 'ready'}
        <label class="f" for="sflName">Name
          <input id="sflName" type="text" maxlength="40" bind:value={name} />
        </label>
        <label class="c top"><input type="checkbox" bind:checked={allowed} /> <span>I'm allowed to use this sound.<small class="sub">Sounds you download stay on this device and aren't shared unless you share them.</small></span></label>
        <div class="row">
          <button class="btn sm go2" type="button" disabled={!allowed} onclick={download}>Download{probe.size ? ` (${sizeText(probe.size)})` : ''}</button>
          <button class="btn sm" type="button" onclick={() => ondone('')}>Cancel</button>
        </div>
      {:else}
        <div class="prog" role="progressbar" aria-label="Downloading" aria-valuemin="0" aria-valuemax="100" aria-valuenow={pct ?? undefined}>
          <i style="width:{pct ?? 30}%" class:unknown={pct === null}></i>
        </div>
        <div class="row between">
          <span class="sub">{step === 'adding' ? 'Checking it plays…' : `${sizeText(got) || '0 KB'}${total ? ' of ' + sizeText(total) : ''}`}</span>
          {#if step === 'loading'}<button class="btn sm" type="button" onclick={cancelSoundDownload}>Cancel</button>{/if}
        </div>
      {/if}
    </div>
  {/if}
  {#if err}<p class="err" role="alert">{err}</p>{/if}
</div>

<style>
  .sfl{display:flex;flex-direction:column;gap:10px;text-align:left}
  .sfl input[type=url]{background:var(--card);border:1px solid var(--rule);border-radius:10px;padding:9px 10px;font:inherit;color:inherit}
  .go2{border-color:var(--accent);background:var(--accent);color:var(--accent-ink);font-weight:700}
  .found{padding:12px 14px;display:flex;flex-direction:column;gap:10px}
  .fTop{display:flex;flex-direction:column}
  .fTop b{overflow-wrap:anywhere}
  .size{margin:0;font-size:.9rem}
  .prog{height:8px;border-radius:999px;background:var(--accent-soft);overflow:hidden}
  .prog i{display:block;height:100%;background:var(--accent);border-radius:999px;transition:width .2s}
  .prog i.unknown{animation:slide 1.2s ease-in-out infinite alternate}
  @keyframes slide{from{margin-left:0}to{margin-left:70%}}
  @media (prefers-reduced-motion: reduce){.prog i{transition:none}.prog i.unknown{animation:none}}
  .between{justify-content:space-between}
  .err{margin:0;padding:10px 12px;border-radius:12px;background:color-mix(in srgb,#d0603a 14%,var(--card-solid));font-size:.88rem}
  label.c.top{align-items:flex-start}
  label.c.top small{display:block}
</style>
