<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { onDesktopApp, syncForget, syncOffer, syncOfferCancel, syncPair, type PairOffer } from './native';
  import { sync, refreshPeers, syncWith, autoSync, setAutoSync } from './syncRun.svelte';

  /*
   * Settings → Sync. Paired devices with Sync now (phone) or when they last synced (PC). The PC makes the
   * pairing QR code; the phone scans it with its camera, or types the 6 digits here.
   */
  const pc = onDesktopApp();
  let msg = $state('');
  let forgetting = $state('');

  /* A ticking clock for the countdown and "Synced 2 min ago". */
  let nowMs = $state(Date.now());
  onMount(() => {
    refreshPeers();
    const t = setInterval(() => (nowMs = Date.now()), 1000);
    return () => clearInterval(t);
  });

  function ago(ms: number): string {
    if (!ms) return 'Not synced yet';
    const min = Math.floor((nowMs - ms) / 60_000);
    if (min < 1) return 'Synced just now';
    if (min < 60) return `Synced ${min} min ago`;
    const h = Math.floor(min / 60);
    if (h < 24) return `Synced ${h} h ago`;
    return 'Synced ' + new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' });
  }

  async function now(id: string) {
    msg = '';
    try {
      if ((await syncWith(id)) === 'done') msg = 'Synced.';
    } catch (e) {
      msg = (e as Error).message;
    }
  }

  async function forget(id: string) {
    forgetting = '';
    await syncForget(id).catch(() => {});
    await refreshPeers();
  }

  /* PC: the QR code, counting down. A new one replaces it once it runs out. */
  let offer = $state<PairOffer | null>(null);
  let until = $state(0);
  let offerMsg = $state('');
  const left = $derived(Math.max(0, Math.ceil((until - nowMs) / 1000)));
  const known = new Set<string>();
  async function startPairing() {
    offerMsg = '';
    sync.peers.forEach((p) => known.add(p.id));
    try {
      offer = await syncOffer();
      until = Date.now() + offer.seconds * 1000;
    } catch (e) {
      offerMsg = (e as Error).message;
    }
  }
  function stopPairing() {
    offer = null;
    syncOfferCancel();
  }
  /* Once the phone is saved as paired, the QR code has done its job. */
  const justPaired = $derived(offer ? sync.peers.find((p) => !known.has(p.id)) : undefined);
  $effect(() => {
    if (justPaired) offer = null;
  });
  onDestroy(() => offer && syncOfferCancel());

  /* Phone: the 6 digits typed in. */
  let code = $state('');
  let pairing = $state(false);
  async function pairCode() {
    msg = '';
    pairing = true;
    try {
      const p = await syncPair({ code });
      code = '';
      await refreshPeers();
      await now(p.id);
    } catch (e) {
      msg = (e as Error).message;
    } finally {
      pairing = false;
    }
  }
</script>

{#if offer}
  <div class="pageCard pair">
    <p class="sub">Both on the same Wi-Fi.</p>
    <!-- The picture comes from the app itself (qrcode crate): only squares, checked again here. -->
    {#if /^(<\?xml[^>]*>\s*)?<svg[\s>]/.test(offer.svg) && !/<script|\son\w+=|href/i.test(offer.svg)}<div class="qr" role="img" aria-label="Pairing QR code">{@html offer.svg}</div>{/if}
    <ol class="steps">
      <li>Open your phone's camera</li>
      <li>Point it at the code</li>
      <li>Tap <b>Open in Fuwa Focus</b></li>
    </ol>
    <p class="sub">Or type this in the app on your phone:</p>
    <p class="digits" aria-label="Code {offer.code.split('').join(' ')}">{#each offer.code.split('') as d}<span>{d}</span>{/each}</p>
    {#if left > 0}
      <p class="sub">Works once, for {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}. <span class="wait">Waiting for your phone…</span></p>
    {:else}
      <p class="sub">This code ran out. <button class="lnk" type="button" onclick={startPairing}>Make a new one</button></p>
    {/if}
    <button class="btn sm" type="button" onclick={stopPairing}>Cancel</button>
  </div>
{:else}
  <div class="set">
    <h3>Paired devices</h3>
    {#if sync.peers.length}
      <div class="peers">
        {#each sync.peers as p (p.id)}
          <div class="peer">
            <span class="ic" aria-hidden="true">{pc ? '📱' : '🖥'}</span>
            <span class="what"><b>{p.name}</b><small class="sub">{sync.busy === p.id ? 'Syncing…' : sync.waiting.includes(p.id) ? 'First sync: tap Sync now' : ago(p.last)}</small></span>
            {#if !pc}<button class="btn sm" type="button" disabled={!!sync.busy} onclick={() => now(p.id)}>Sync now</button>{/if}
            {#if forgetting === p.id}
              <button class="lnk" type="button" onclick={() => forget(p.id)}>Unpair</button>
              <button class="lnk" type="button" onclick={() => (forgetting = '')}>Keep</button>
            {:else}
              <button class="close" type="button" aria-label="Unpair {p.name}" onclick={() => (forgetting = p.id)}>×</button>
            {/if}
          </div>
        {/each}
      </div>
    {:else}
      <p class="sub">{pc ? 'No phone yet.' : 'No PC yet.'}</p>
    {/if}
    {#if msg}<p class="sub msg" aria-live="polite">{msg}</p>{/if}
    {#if pc}
      <button class="btn" type="button" onclick={startPairing}>＋ Pair a phone</button>
      {#if offerMsg}<p class="sub msg">{offerMsg}</p>{/if}
      {#if sync.peers.length}<p class="sub">Syncs whenever the app opens on your phone.</p>{/if}
    {/if}
  </div>

  {#if !pc}
    <div class="set">
      <label class="c top" for="autoSync"><input type="checkbox" id="autoSync" checked={autoSync.on} onchange={(e) => setAutoSync(e.currentTarget.checked)} /> <span>Sync on this Wi-Fi<small class="sub">When the app opens and the PC is on</small></span></label>
    </div>
    <div class="set">
      <h3>Pair with a PC</h3>
      <p class="sub">On the PC: Settings → Sync → Pair a phone. Scan the code with your camera, or type the 6 digits:</p>
      <form class="row" onsubmit={(e) => { e.preventDefault(); if (code.length === 6) pairCode(); }}>
        <input class="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000" aria-label="6-digit code" bind:value={code} oninput={() => (code = code.replace(/\D/g, '').slice(0, 6))} />
        <button class="btn sm" type="submit" disabled={code.length !== 6 || pairing}>{pairing ? 'Check your PC…' : 'Pair'}</button>
      </form>
    </div>
  {/if}

  <div class="set">
    <h3>What syncs</h3>
    <p class="sub">Habits, sessions, notes, companions, sounds and themes. Each device keeps its own dark mode, app icon, widgets and sound settings.</p>
  </div>
{/if}

<style>
  .pair {
    display: grid;
    justify-items: center;
    gap: 10px;
    text-align: center;
  }
  .qr {
    width: 240px;
    max-width: 70vw;
    background: #fff;
    border-radius: 14px;
    padding: 10px;
  }
  .qr :global(svg) {
    width: 100%;
    height: auto;
    display: block;
  }
  .steps {
    text-align: left;
    margin: 0;
    padding-left: 1.3em;
    line-height: 1.7;
  }
  .digits {
    display: flex;
    gap: 6px;
    margin: 0;
  }
  .digits span {
    width: 34px;
    height: 44px;
    display: grid;
    place-items: center;
    border-radius: 10px;
    background: var(--card2, rgba(0, 0, 0, 0.05));
    font-size: 1.4rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .wait {
    white-space: nowrap;
  }
  .peers {
    display: grid;
    gap: 8px;
    margin-bottom: 10px;
  }
  .peer {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .peer .ic {
    font-size: 1.3rem;
  }
  .peer .what {
    flex: 1;
    display: grid;
    min-width: 0;
  }
  .code {
    width: 8.5em;
    font-size: 1.2rem;
    letter-spacing: 0.25em;
    font-variant-numeric: tabular-nums;
  }
</style>
