<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { onDesktopApp, syncForget, syncRevoke, syncOffer, syncOfferCancel, syncPair, syncPairAt, syncRememberDirect, syncAway, syncAwaySet, openCamera, type PairOffer } from './native';
  import { sync, refreshPeers, syncWith, autoSync, setAutoSync, versionState, updateFromPc, updateFromPhone, downloadRelease, saveInstallerForPc, undoSync, loadBackground, setBackground } from './syncRun.svelte';
  import { newerVersion, phoneUpdate } from '@fuwa/core/versions';
  import { S } from './store.svelte';
  import { face } from './mine.svelte';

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
    loadBackground();
    syncAway().then((a) => {
      awayOn = a.on;
      if (a.path) awayPath = a.path;
    });
    const t = setInterval(() => (nowMs = Date.now()), 1000);
    return () => clearInterval(t);
  });
  const phoneUp = $derived(pc ? phoneUpdate(sync.peers, sync.me) : null);
  const olderPhone = $derived(pc ? sync.peers.find((p) => p.kind !== 'pc' && p.version && newerVersion(sync.me.version, p.version)) : undefined);

  const mb = (n: number) => (n / 1048576).toFixed(n < 10 * 1048576 ? 1 : 0);
  /* Phone: a PC with a newer version, newest first: it may offer the update. */
  const ahead = $derived(pc ? [] : sync.peers.filter((p) => versionState(p) === 'update-me' || versionState(p) === 'newer'));
  /* Clocks more than this many seconds apart get a warning: days are local, so a wrong clock moves sessions to another day. */
  const CLOCK_OFF = 300;
  function clockGap(sec: number): string {
    const m = Math.round(Math.abs(sec) / 60);
    return m < 120 ? `${m} minutes` : m < 2880 ? `${Math.round(m / 60)} hours` : `${Math.round(m / 1440)} days`;
  }
  function status(p: (typeof sync.peers)[number]): string {
    if (sync.busy === p.id) return 'Syncing…';
    const v = versionState(p);
    if (v === 'update-me') return 'Newer version · sync paused';
    if (v === 'update-them') return `Has ${p.version} · waiting for it to update`;
    if (sync.waiting.includes(p.id)) return 'First sync: tap Sync now';
    return ago(p.last);
  }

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
  async function lost(id: string) {
    forgetting = '';
    const result = await syncRevoke(id);
    msg = result === 'ok' ? 'Removed. Your other devices drop it at their next sync.' : 'This app has not added removing a lost device yet.';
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

  /* Phone: "Scan a code" opens the camera app; the code's link brings the app back with "Pair with …?". */
  function scan() {
    msg = '';
    if (!openCamera()) msg = "Couldn't open the camera. Scan the code with your camera app.";
  }

  /* Phone: the 6 digits typed in. */
  let code = $state('');
  let pairing = $state(false);
  let direct = $state('');
  let awayPath = $state('');
  let awayOn = $state(false);
  let awayNote = $state('');
  async function useDirect() {
    msg = '';
    const host = direct.trim();
    if (!host) return;
    if (code.length === 6) {
      pairing = true;
      try {
        const p = await syncPairAt(host, code);
        code = '';
        await refreshPeers();
        await now(p.id);
      } catch (e) {
        msg = (e as Error).message;
      } finally {
        pairing = false;
      }
      return;
    }
    const result = await syncRememberDirect(host);
    msg = result === 'ok' ? 'Saved. The next sync will try this address.' : 'This app has not added hotspot or USB addresses yet.';
  }
  async function setAway(on: boolean) {
    if (on && !awayPath.trim()) {
      awayOn = false;
      awayNote = 'Type a folder on this device first. Nothing is sent anywhere.';
      return;
    }
    const result = await syncAwaySet(on ? awayPath.trim() : null);
    if (result === 'missing') {
      awayOn = false;
      awayNote = 'This app has not added away-from-home sync yet.';
      return;
    }
    awayOn = on;
    awayNote = on ? 'An encrypted file in that folder. Only devices you already paired can read it.' : '';
  }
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
  <!-- A phone shows its code the same way (to pair with another phone), just without the explaining. -->
  <div class="pageCard pair">
    {#if pc}<p class="sub">Both on the same Wi-Fi.</p>{/if}
    <!-- The picture comes from the app itself (qrcode crate): only squares, checked again here. -->
    {#if /^(<\?xml[^>]*>\s*)?<svg[\s>]/.test(offer.svg) && !/<script|\son\w+=|href/i.test(offer.svg)}<div class="qr" role="img" aria-label="Pairing QR code">{@html offer.svg}</div>{/if}
    {#if pc}
      <ol class="steps">
        <li>Open your phone's camera</li>
        <li>Point it at the code</li>
        <li>Tap <b>Open in Fuwa Focus</b></li>
      </ol>
      <p class="sub">Or type this in the app on your phone:</p>
    {/if}
    <p class="digits" aria-label="Code {offer.code.split('').join(' ')}">{#each offer.code.split('') as d}<span>{d}</span>{/each}</p>
    {#if left > 0 && !pc}
      <p class="sub">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</p>
    {:else if left > 0}
      <p class="sub">Works once, for {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}. <span class="wait">Waiting for your phone…</span></p>
    {:else}
      <p class="sub">This code ran out. <button class="lnk" type="button" onclick={startPairing}>Make a new one</button></p>
    {/if}
    <button class="btn sm" type="button" onclick={stopPairing}>Cancel</button>
  </div>
{:else}
  {#each ahead as p (p.id)}
    {@const must = versionState(p) === 'update-me'}
    {@const u = sync.update?.id === p.id ? sync.update : null}
    <div class="set ahead">
      <div class="aheadHead">
        <img src={face(S.look, 'open')} alt="" width="48" height="48" />
        <p>
          <b>{must ? 'Update to keep syncing' : `Fuwa Focus ${p.version} is on ${p.name}`}</b>
          <small class="sub">{p.name} has {p.version}, this phone has {sync.me.version}.</small>
        </p>
      </div>
      {#if u?.step === 'copying'}
        <p class="sub small">Getting it from {p.name}{u.total ? ` · ${mb(u.got)} of ${mb(u.total)} MB` : '…'}</p>
        <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={u.total ? Math.round((u.got / u.total) * 100) : 0}><i style="width:{u.total ? (u.got / u.total) * 100 : 0}%"></i></div>
      {:else if p.apk}
        <button class="btn primary" type="button" disabled={!!sync.busy} onclick={() => updateFromPc(p.id)}>Update from the PC</button>
        {#if u?.msg}<p class="sub msg" aria-live="polite">{u.msg}</p>{/if}
      {:else}
        <p class="sub small">Update it the same way you installed this app.</p>
      {/if}
    </div>
  {/each}
  {#if phoneUp}
    {@const u = sync.update?.id === phoneUp.id || sync.update?.id === 'release' ? sync.update : null}
    <div class="set ahead">
      <p>
        <b>{phoneUp.setup ? 'Update available from your phone' : `${phoneUp.name} has a newer version ${phoneUp.version}`}</b>
        <small class="sub">{phoneUp.setup ? `It comes from ${phoneUp.name} over Wi-Fi. Nothing is downloaded from the internet.` : 'Download the official release from GitHub, check its signature, then open the installer.'}</small>
      </p>
      {#if phoneUp.setup}
        <button class="btn primary" type="button" disabled={!!sync.busy} onclick={() => updateFromPhone(phoneUp.id)}>Update</button>
      {:else}
        <button class="btn primary" type="button" disabled={!!sync.busy} onclick={() => downloadRelease(phoneUp.version)}>Download release</button>
      {/if}
      {#if u?.step === 'error' && u.msg}<p class="sub msg" aria-live="polite">{u.msg}</p>{/if}
    </div>
  {/if}
  {#if olderPhone}
    {@const u = sync.update?.id === 'cache' ? sync.update : null}
    <div class="set ahead">
      <p>
        <b>{olderPhone.name} has an older version</b>
        <small class="sub">Download this version's Android app from GitHub Releases, so {olderPhone.name} can update over Wi-Fi. The file is checked before it is kept.</small>
      </p>
      <button class="btn primary" type="button" disabled={u?.step === 'copying'} onclick={() => saveInstallerForPc()}>{u?.step === 'copying' ? 'Downloading…' : 'Download the phone app'}</button>
      {#if u?.msg}<p class="sub msg" aria-live="polite">{u.msg}</p>{/if}
    </div>
  {/if}
  <div class="set">
    <h3>Paired devices</h3>
    <p class="sub quiet">Paired devices sync quietly whenever they can see each other. No notification is shown.</p>
    {#if sync.peers.length}
      <div class="peers">
        {#each sync.peers as p (p.id)}
          <div class="peer">
            <span class="ic" aria-hidden="true">{p.kind === 'phone' || (pc && p.kind !== 'pc') ? '📱' : '🖥'}</span>
            <span class="what"><b>{p.name}</b><small class="sub">{status(p)}</small></span>
            {#if !pc}<button class="btn sm" type="button" disabled={!!sync.busy || versionState(p) === 'update-me' || versionState(p) === 'update-them'} onclick={() => now(p.id)}>Sync now</button>{/if}
            {#if forgetting === p.id}
              <button class="lnk" type="button" onclick={() => forget(p.id)}>Unpair</button>
              <button class="lnk" type="button" onclick={() => lost(p.id)}>Lost</button>
              <button class="lnk" type="button" onclick={() => (forgetting = '')}>Keep</button>
            {:else}
              <button class="close" type="button" aria-label="Unpair {p.name}" onclick={() => (forgetting = p.id)}>×</button>
            {/if}
          </div>
        {/each}
      </div>
    {:else}
      <p class="sub">{pc ? 'No phone yet.' : 'Nothing paired yet.'}</p>
    {/if}
    {#each sync.peers.filter((p) => Math.abs(p.skew ?? 0) >= CLOCK_OFF) as p (p.id)}
      <p class="sub small clockOff" role="status">⏰ The clocks here and on {p.name} are {clockGap(p.skew ?? 0)} apart, so sessions could land on the wrong day. Set both to the right time (automatic time is easiest).</p>
    {/each}
    {#if sync.peers.some((p) => versionState(p) === 'update-them')}<p class="sub small">Sync is paused until {pc ? 'the phone' : 'the other device'} updates. Open Fuwa Focus there to update it.</p>{/if}
    {#if sync.undo}
      <div class="undoCard">
        <b>Undo the sync with {sync.undo.from}</b>
        <p class="sub small">{sync.undo.text}. This is kept on this device for a few minutes, separate from the daily backups.</p>
        <button class="btn primary" type="button" onclick={() => undoSync()}>Undo</button>
      </div>
    {/if}
    {#if sync.check}<p class="sub small" role="status">The last sync with {sync.check.from} did not match. It was tried again. The note stays on this device.</p>{/if}
    {#if msg}<p class="sub msg" aria-live="polite">{msg}</p>{/if}
    {#if pc}
      <button class="btn" type="button" onclick={startPairing}>＋ Pair a phone</button>
      {#if offerMsg}<p class="sub msg">{offerMsg}</p>{/if}
      {#if sync.peers.length}<p class="sub">Syncs while the app is open on your phone.</p>{/if}
    {/if}
  </div>

  {#if !pc}
    <div class="set">
      <label class="c top" for="autoSync"><input type="checkbox" id="autoSync" checked={autoSync.on} onchange={(e) => setAutoSync(e.currentTarget.checked)} /> <span>Sync on this Wi-Fi<small class="sub">When you open the app, and every few minutes while it's open</small></span></label>
    </div>
    <div class="set">
      <h3>Pair a device</h3>
      <div class="row">
        <button class="btn primary" type="button" onclick={startPairing}>Show a code</button>
        <button class="btn" type="button" onclick={scan}>Scan a code</button>
      </div>
      {#if offerMsg}<p class="sub msg">{offerMsg}</p>{/if}
      <hr class="split" />
      <form class="row" onsubmit={(e) => { e.preventDefault(); if (code.length === 6) pairCode(); }}>
        <input class="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000" aria-label="6-digit code" bind:value={code} oninput={() => (code = code.replace(/\D/g, '').slice(0, 6))} />
        <button class="btn sm" type="submit" disabled={code.length !== 6 || pairing}>{pairing ? 'Check the other device…' : 'Pair'}</button>
      </form>
    </div>
  {/if}

  <div class="set">
    <h3>On this device</h3>
    {#if sync.history.length}
      <div class="peers">
        {#each [...sync.history].slice(-8).reverse() as n (`${n.at}-${n.kind}-${n.detail}`)}
          <div class="peer">
            <span class="what"><b>{n.kind === 'fail' ? 'Did not sync' : n.kind === 'ok' ? 'Synced' : 'Checked'}</b><small class="sub">{n.detail}</small></span>
          </div>
        {/each}
      </div>
    {:else}
      <p class="sub">No syncs yet. Notes stay on this device.</p>
    {/if}
  </div>

  <div class="set">
    <label class="c top" for="bgSync"><input type="checkbox" id="bgSync" checked={sync.background} onchange={(e) => setBackground(e.currentTarget.checked)} /> <span>Sync in the background<small class="sub">Off unless you turn it on. No notification, and only with devices you already paired.</small></span></label>
    {#if sync.backgroundNote}<p class="sub small">{sync.backgroundNote}</p>{/if}
  </div>

  <div class="set">
    <label class="c top" for="awaySync"><input type="checkbox" id="awaySync" checked={awayOn} onchange={(e) => setAway(e.currentTarget.checked)} /> <span>Sync away from home<small class="sub">Off unless you turn it on. Ciphertext only, in a folder you choose. Nothing is uploaded.</small></span></label>
    <input class="addr" type="text" autocomplete="off" placeholder="Folder on this device" aria-label="Folder for the encrypted file" bind:value={awayPath} />
    {#if awayNote}<p class="sub small">{awayNote}</p>{/if}
  </div>

  <div class="set">
    <h3>Hotspot or USB</h3>
    <p class="sub">Use the phone's hotspot, or a USB cable. Type the address, such as 192.168.43.1. A public address is refused. With a 6-digit code this pairs. Without one, the next sync tries the address.</p>
    <form class="row" onsubmit={(e) => { e.preventDefault(); useDirect(); }}>
      <input class="addr" type="text" inputmode="decimal" autocomplete="off" placeholder="192.168.43.1" aria-label="Address on the hotspot or USB cable" bind:value={direct} />
      <button class="btn sm" type="submit" disabled={!direct.trim() || pairing}>Use this address</button>
    </form>
  </div>

  <div class="set">
    <h3>What syncs</h3>
    <p class="sub">Habits, sessions, notes, companions, sounds and themes. Each device keeps its own dark mode, app icon, widgets and sound settings.</p>
  </div>
{/if}

<style>
  .quiet { margin: 0 0 8px; }
  .addr {
    width: 100%;
    box-sizing: border-box;
    min-height: 44px;
  }
  .undoCard {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 8px;
  }
  .split {
    border: 0;
    border-top: 1px solid var(--rule);
    margin: 4px 0;
  }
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
    flex-wrap: wrap;
    gap: 8px;
  }
  .peer .ic {
    font-size: 1.3rem;
  }
  .peer .what {
    flex: 1;
    display: grid;
    min-width: 0;
  }
  .ahead {
    display: grid;
    gap: 12px;
    border: 1px solid var(--accent);
  }
  .aheadHead {
    display: flex;
    gap: 12px;
    align-items: center;
  }
  .aheadHead img {
    border-radius: 50%;
    object-fit: cover;
    background: var(--accent-soft);
    flex: none;
  }
  .aheadHead p {
    margin: 0;
    display: grid;
    gap: 2px;
  }
  .bar {
    height: 10px;
    border-radius: 9px;
    background: var(--rule);
    overflow: hidden;
  }
  .bar i {
    display: block;
    height: 100%;
    background: var(--accent);
    border-radius: 9px;
    transition: width 0.2s;
  }
  .code {
    width: 8.5em;
    font-size: 1.2rem;
    letter-spacing: 0.25em;
    font-variant-numeric: tabular-nums;
  }
</style>
