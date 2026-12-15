<script lang="ts">
  import TimerFace from './TimerFace.svelte';
  import { backStep } from './back.svelte';
  import { S, save, flushSave } from './store.svelte';
  import { homeTaps, settingsGo } from './nav.svelte';
  import { inApp, onPhone, onDesktopApp, onWindowsApp, allowNotifications, exactAlarmAllowed, openExactAlarmSettings, setReminder, keepOnTop, openBackups, updateInfo, updateStart, pcAutostart, pcSetAutostart, pcCloseToTray, phoneMediaAllowed, phoneUsageAllowed, openPhoneMediaAccess, openPhoneUsageAccess, releaseCheck, releaseInstall, type UpdateInfo } from './native';
  import { onMount, tick } from 'svelte';
  import { CHIMES, AMBIENTS, type ChimeId } from './sounds';
  import { ambientPlaying, playChime, startAmbient, wake } from './audio';
  import Backup from './Backup.svelte';
  import { STYLES } from './styles';
  import { T, setStyle } from './timer.svelte';
  import type { Style } from './types';
  import { pose, soundFile } from './mine.svelte';
  import { pushLive, canPickIcon } from './native';
  import { liveTimer } from './timer.svelte';
  import RecentlyDeleted from './RecentlyDeleted.svelte';
  import StoragePage from './StoragePage.svelte';
  import LabsPage from './LabsPage.svelte';
  import AppIconPage from './AppIconPage.svelte';
  import SyncPage from '@fuwa/core/ui/SyncPage.svelte';
  import { focusSync } from './syncRun.svelte';
  import McpSettings from '@fuwa/core/ui/McpSettings.svelte';
  import HubCommandsSettings from '@fuwa/core/ui/HubCommandsSettings.svelte';
  import PersonalizePage from './PersonalizePage.svelte';
  import { canSync } from './native';
  import { sync } from './syncRun.svelte';
  import { ICONS } from './icons';

  /* Pages inside Settings. The rows at the bottom open them; "‹ Settings" comes back. */
  type Sub = '' | 'look' | 'trash' | 'storage' | 'labs' | 'icon' | 'sync';
  let sub = $state<Sub>('');
  /* The phone's back gesture goes from one of Settings' pages back to the list. */
  backStep(() => sub !== '', () => (sub = ''));
  /* Tapping Settings at the top while on one of its pages comes back to the list. */
  let taps = homeTaps.settings;
  $effect(() => {
    if (homeTaps.settings !== taps) {
      taps = homeTaps.settings;
      sub = '';
    }
  });
  const TITLES: Record<Exclude<Sub, ''>, string> = { look: 'Personalize', trash: 'Recently deleted', storage: 'Storage', labs: 'Experimental features', icon: 'App icon', sync: 'Sync' };
  function open(p: Sub, at = '') {
    sub = p;
    /* Open at the top, where "‹ Settings" is, or at the part asked for. */
    tick().then(() => {
      const el = at ? document.getElementById(at) : null;
      if (el) el.scrollIntoView({ block: 'start' });
      else window.scrollTo(0, 0);
    });
  }
  /* The petals and the Petals widget open Personalize from outside Settings (nav.svelte.ts). */
  $effect(() => {
    if (!settingsGo.page) return;
    const p = settingsGo.page as Sub, at = settingsGo.at;
    settingsGo.page = '';
    settingsGo.at = '';
    open(p, at);
  });
  const labsOn = $derived(Object.values(S.labs).filter(Boolean).length);

  /* The lock-screen timer follows its switches at once, even mid-session. */
  async function changeLock() {
    if (S.lock.on && !(await allowNotifications())) {
      S.lock.on = false;
      lockMsg = "Notifications are turned off for this app. Allow them in your phone's settings, then try again.";
    } else lockMsg = '';
    save();
    pushLive(liveTimer());
  }
  let lockMsg = $state('');


  /* Updates: only on the PC that has the project folder. Elsewhere `upd` stays null and the section is hidden. */
  let upd = $state<UpdateInfo | null>(null);
  let updMsg = $state('');
  let updAsk = $state(false);
  const when = (secs: number) => new Date(secs * 1000).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  async function checkUpdates(say = true) {
    upd = await updateInfo();
    if (say && upd) updMsg = upd.newer ? '' : 'You have the latest version.';
  }
  async function runUpdate() {
    updAsk = false;
    updMsg = 'Opening the updater.';
    /* The app closes itself for the update, so anything still waiting to be saved is written first. */
    flushSave();
    if (!(await updateStart())) updMsg = "The updater couldn't start. Run \"Update desktop app\" in the project folder instead.";
  }
  const phoneShell = inApp() && onPhone();
  let mediaAccess = $state<boolean | null>(null);
  let usageAccess = $state<boolean | null>(null);
  let exactAlarm = $state<boolean | null>(null);
  let mediaExplain = $state(false);
  let usageExplain = $state(false);
  let exactAlarmExplain = $state(false);
  function refreshPhoneAccess() {
    if (!phoneShell) return;
    mediaAccess = phoneMediaAllowed();
    usageAccess = phoneUsageAllowed();
    exactAlarm = exactAlarmAllowed();
  }
  /* Turning the switch on explains the permission. It does not open Android's page until the button is pressed. */
  function changeMusic() {
    save();
    if (!phoneShell || !S.music) {
      mediaExplain = false;
      return;
    }
    mediaAccess = phoneMediaAllowed();
    if (mediaAccess === false) mediaExplain = true;
  }
  function changeTrack() {
    save();
    if (!phoneShell || !S.track) {
      usageExplain = false;
      return;
    }
    usageAccess = phoneUsageAllowed();
    if (usageAccess === false) usageExplain = true;
  }

  /* Windows: a signed update from this repo's GitHub releases. Off until the switch is on, and only when asked. */
  let relMsg = $state('');
  let relOffer = $state<{ version: string; notes: string } | null>(null);
  let relBusy = $state(false);
  async function checkRelease() {
    if (!S.releaseUpdates || relBusy) return;
    relBusy = true;
    relMsg = '';
    relOffer = null;
    const r = await releaseCheck();
    relBusy = false;
    if (r.error) relMsg = r.error;
    else if (!r.offer) relMsg = 'You have the latest version.';
    else relOffer = r.offer;
  }
  async function installRelease() {
    if (!S.releaseUpdates || relBusy) return;
    relBusy = true;
    relMsg = 'Downloading the signed update. Fuwa Focus will close when the installer starts. Your data is kept.';
    flushSave();
    const err = await releaseInstall();
    relBusy = false;
    if (err) relMsg = err;
  }

  onMount(() => {
    checkUpdates(false);
    pcAutostart().then((on) => (autostart = on));
    refreshPhoneAccess();
    const onVis = () => {
      if (!document.hidden) refreshPhoneAccess();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  });

  /* Windows: starting with Windows lives in Windows' own list, not in the app's data. */
  let autostart = $state(false);
  async function setAutostart(on: boolean) {
    autostart = await pcSetAutostart(on);
  }

  /* The way sessions are timed can only change between sessions. */
  const midSession = $derived(T.running || T.began || T.mode !== 'focus');

  let remindMsg = $state('');
  /* The reminder is an Android notification, so asking for it also asks for notification permission. */
  async function changeReminder() {
    remindMsg = '';
    if (S.remind.on && !(await allowNotifications())) {
      S.remind.on = false;
      remindMsg = "Notifications are turned off for this app. Allow them in your phone's settings, then try again.";
    }
    save();
    setReminder(S.remind.on, S.remind.time);
  }
  function testChime() {
    wake();
    playChime(S.sound.chime as ChimeId);
  }
  /* Changing the volume updates a sound that is already playing; it never starts one. */
  function changeVolume() {
    save();
    if (ambientPlaying()) startAmbient(ambientPlaying(), S.sound.volume, soundFile(ambientPlaying()));
  }
</script>

<section class="panel" id="p-settings" aria-label="Settings">
  {#if sub}
  <div class="subTop">
    <button class="back" type="button" onclick={() => (sub = '')}>‹ Settings</button>
    <h2>{TITLES[sub]}</h2>
  </div>
  {#if sub === 'look'}<PersonalizePage />
  {:else if sub === 'trash'}<RecentlyDeleted />
  {:else if sub === 'storage'}<StoragePage ontrash={() => open('trash')} />
  {:else if sub === 'labs'}<LabsPage />
  {:else if sub === 'icon'}<AppIconPage />
  {:else if sub === 'sync'}<SyncPage s={focusSync} appName="Fuwa Focus" what="Habits and notes stay on your devices. No account, and no server." />{/if}
  {:else}
  <h2>Settings</h2>

  <div class="navRows">
    <button type="button" onclick={() => open('look')}><span class="what">Personalize<small>Themes, companions and sounds</small></span><span class="chev" aria-hidden="true">›</span></button>
  </div>

  <div class="set">
    <span class="lab" id="faceSet">Timer look</span>
    <!-- Each look as a small preview of the Timer; the one in use is ticked. -->
    <div class="facePick" role="group" aria-labelledby="faceSet">
      {#each [['slip', 'Paper slip'], ['ribbon', 'Bookmark'], ['window', 'Round window'], ['flowers', 'Flowers']] as const as [f, name] (f)}
        <button type="button" class="faceOpt" aria-pressed={S.face === f} onclick={() => { S.face = f; save(); }}>
          <span class="facePrev" aria-hidden="true"><span class="facePrevIn"><TimerFace face={f} k="集中" clock="25:00" label="Focus" share={0.4} live={false} /></span></span>
          <span class="faceName">{#if S.face === f}✓ {/if}{name}</span>
        </button>
      {/each}
    </div>
  </div>

  <div class="set">
    <h3>How you focus</h3>
    <label class="f" for="style">Timer style
      <select id="style" value={S.style} disabled={midSession} onchange={(e) => setStyle(e.currentTarget.value as Style)}>
        {#each STYLES as st (st.id)}<option value={st.id}>{st.name}</option>{/each}
      </select>
    </label>
    <p class="sub">{STYLES.find((x) => x.id === S.style)?.about}</p>
    {#if midSession}<p class="sub msg">Finish or reset the session on the Timer screen to change this.</p>{/if}
    {#if S.style !== 'pomodoro'}
      <label class="f inline" for="breakMin">Breaks last
        <input type="number" id="breakMin" min="1" max="60" inputmode="numeric" bind:value={S.breakMin} onchange={() => { S.breakMin = Math.max(1, Math.min(60, Math.round(S.breakMin) || 5)); save(); }} /> min
      </label>
    {/if}
  </div>

  {#if onDesktopApp()}
    <div class="set">
      <h3>Window</h3>
      {#if onWindowsApp()}
        <label class="c top" for="autostart"><input type="checkbox" id="autostart" checked={autostart} onchange={(e) => setAutostart(e.currentTarget.checked)} /> <span>Start with Windows<small class="sub">Opens quietly in the tray, so your phone can sync any time</small></span></label>
        <label class="c top" for="tray"><input type="checkbox" id="tray" bind:checked={S.tray} onchange={() => { save(); pcCloseToTray(S.tray); }} /> <span>Closing keeps it in the tray<small class="sub">Quit from the tray icon instead</small></span></label>
      {/if}
      <label class="c" for="onTop"><input type="checkbox" id="onTop" bind:checked={S.onTop} onchange={() => { save(); keepOnTop(S.onTop); }} /> Keep this window on top of other windows</label>
    </div>
  {:else}
    <div class="set">
      <h3>Phone</h3>
      <label class="c" for="flip"><input type="checkbox" id="flip" bind:checked={S.flip} onchange={save} /> Flip to focus</label>
      <p class="sub">The clock runs only while the phone is face down.</p>
      {#if inApp() && onPhone()}
        <label class="c top" for="lockOn"><input type="checkbox" id="lockOn" bind:checked={S.lock.on} onchange={changeLock} /> <span>Show the timer on the lock screen<small class="sub">A quiet countdown with Pause.</small></span></label>
        {#if S.lock.on}
          <label class="c top" for="lockChip"><input type="checkbox" id="lockChip" bind:checked={S.lock.chip} onchange={changeLock} /> <span>Also as a small timer at the top of the screen<small class="sub">On Android 16 and newer.</small></span></label>
          <label class="c top" for="lockPriv"><input type="checkbox" id="lockPriv" bind:checked={S.lock.private} onchange={changeLock} /> <span>Hide what I'm working on<small class="sub">Shows "Focus" instead of the habit's name.</small></span></label>
        {/if}
        {#if lockMsg}<p class="sub msg">{lockMsg}</p>{/if}
      {/if}
    </div>
  {/if}

  {#if onDesktopApp() || phoneShell}
    <div class="set">
      <h3>Music</h3>
      <label class="c" for="music"><input type="checkbox" id="music" bind:checked={S.music} onchange={changeMusic} /> Show music controls when something is playing</label>
      {#if phoneShell}
        <p class="sub">On this phone the title comes from notification access. Fuwa Focus reads the song, the artist, and the play buttons. It does not keep your other notifications, and nothing leaves the phone.</p>
        {#if S.music && mediaAccess === false}
          {#if mediaExplain}
            <p class="sub">Android opens its own settings next. You can say no. The timer still works, and the music strip stays hidden.</p>
            <div class="row">
              <button class="btn sm" type="button" onclick={openPhoneMediaAccess}>Open notification access</button>
              <button class="btn sm" type="button" onclick={() => (mediaExplain = false)}>Not now</button>
            </div>
          {:else}
            <button class="btn sm" type="button" onclick={() => (mediaExplain = true)}>Allow notification access</button>
          {/if}
        {:else if S.music && mediaAccess === true}
          <p class="sub">Notification access is on. The strip shows only while something is playing.</p>
        {/if}
      {/if}
    </div>
    <div class="set">
      <h3>Apps during focus</h3>
      <label class="c" for="track"><input type="checkbox" id="track" bind:checked={S.track} onchange={changeTrack} /> Keep track of which apps I use during focus sessions</label>
      {#if phoneShell}
        <p class="sub">Off unless you turn it on. While the focus clock runs, this records the name of the app in front and for how long. No window titles and no web addresses. It stays on this phone. Android calls this usage access.{#if Object.keys(S.apps).length}{' '}<button class="lnk" type="button" onclick={() => { S.apps = {}; save(); }}>Clear what's recorded</button>{/if}</p>
        {#if S.track && usageAccess === false}
          {#if usageExplain}
            <p class="sub">Android opens its own settings next. You can say no. Nothing is recorded, and the timer still works.</p>
            <div class="row">
              <button class="btn sm" type="button" onclick={openPhoneUsageAccess}>Open usage access</button>
              <button class="btn sm" type="button" onclick={() => (usageExplain = false)}>Not now</button>
            </div>
          {:else}
            <button class="btn sm" type="button" onclick={() => (usageExplain = true)}>Allow usage access</button>
          {/if}
        {:else if S.track && usageAccess === true}
          <p class="sub">Usage access is on. Only app names and times are kept, on this phone.</p>
        {/if}
      {:else}
        <p class="sub">Only app names and times, while the focus clock runs. Stays on this PC.{#if Object.keys(S.apps).length}{' '}<button class="lnk" type="button" onclick={() => { S.apps = {}; save(); }}>Clear what's recorded</button>{/if}</p>
      {/if}
    </div>
  {/if}

  <div class="set">
    <h3>Sound</h3>
    <label class="c" for="voice"><input type="checkbox" id="voice" bind:checked={S.sound.voice} onchange={save} /> Companion sounds and voice</label>
    {#if S.sound.voice}
      <label class="f" for="voiceVol">Companion volume
        <input type="range" id="voiceVol" min="0" max="100" step="5" bind:value={S.sound.voiceVol} onchange={save} />
      </label>
      <label class="c top" for="quiet"><input type="checkbox" id="quiet" bind:checked={S.sound.quiet} onchange={save} /> <span>Quiet while focusing<small class="sub">Only at the start and end.</small></span></label>
    {/if}
    <label class="f" for="you">What companions call you (for {'{you}'} in their lines)
      <input type="text" id="you" maxlength="30" placeholder="Leave empty to skip it" bind:value={S.you} onchange={() => { S.you = S.you.trim(); save(); }} />
    </label>
    <label class="c" for="chime"><input type="checkbox" id="chime" bind:checked={S.chime} onchange={save} /> {onDesktopApp() ? 'Chime when a session ends' : 'Chime and vibrate when a session ends'}</label>
    <div class="row">
      <label class="f" for="chimeStyle">Chime
        <select id="chimeStyle" bind:value={S.sound.chime} onchange={save}>
          {#each Object.entries(CHIMES) as [id, c]}<option value={id}>{c.name}</option>{/each}
        </select>
      </label>
      <button class="btn sm" type="button" onclick={testChime}>Play it</button>
    </div>
    <label class="f" for="ambient">Background sound while focusing
      <select id="ambient" bind:value={S.sound.ambient} onchange={save}>
        <option value="">None</option>
        {#each AMBIENTS as a (a.id)}<option value={a.id}>{a.name}</option>{/each}
        {#each S.mine.sounds as x (x.id)}<option value={x.id}>{x.name}</option>{/each}
      </select>
    </label>
    <label class="f" for="volume">Background volume
      <input type="range" id="volume" min="0" max="100" step="5" bind:value={S.sound.volume} onchange={changeVolume} />
    </label>
  </div>

  {#if inApp() && onPhone()}
    <div class="set">
      <h3>Reminder</h3>
      <label class="c" for="remind"><input type="checkbox" id="remind" bind:checked={S.remind.on} onchange={changeReminder} /> Remind me every day at
        <input type="time" aria-label="Reminder time" bind:value={S.remind.time} onchange={changeReminder} />
      </label>
      {#if remindMsg}<p class="sub msg">{remindMsg}</p>{/if}
      {#if (S.remind.on || S.chime) && exactAlarm === false}
        {#if exactAlarmExplain}
          <p class="sub">For reminders and session-end alerts to land at the exact minute, Android needs permission for exact alarms. The focus timer still runs if you skip this.</p>
          <div class="row">
            <button class="btn sm" type="button" onclick={openExactAlarmSettings}>Allow exact alarms</button>
            <button class="btn sm" type="button" onclick={() => (exactAlarmExplain = false)}>Not now</button>
          </div>
        {:else}
          <button class="btn sm" type="button" onclick={() => (exactAlarmExplain = true)}>Improve reminder timing</button>
        {/if}
      {/if}
    </div>
  {/if}

  {#if upd}
    <div class="set">
      <h3>Updates</h3>
      <p class="sub">
        {#if upd.newer}<strong>An update is ready.</strong> The app's code changed on {when(upd.changed)}; this copy was built {when(upd.built)}.
        {:else}This copy was built {when(upd.built)}.{/if}
      </p>
      {#if updAsk}
        <div class="undo ask">
          <span>Fuwa Focus will close, rebuild (a few minutes) and open again. Your data is kept.</span>
          <button class="btn sm" type="button" onclick={runUpdate}>Update</button>
          <button class="btn sm" type="button" onclick={() => (updAsk = false)}>Not now</button>
        </div>
      {:else}
        <div class="row">
          <button class="btn sm" type="button" id="updCheck" onclick={() => checkUpdates()}>Check for updates</button>
          <button class="btn sm" type="button" id="updGo" onclick={() => (updAsk = true)}>{upd.newer ? 'Update now' : 'Rebuild anyway'}</button>
        </div>
      {/if}
      {#if updMsg}<p class="sub msg" aria-live="polite">{updMsg}</p>{/if}
    </div>
  {/if}

  {#if onWindowsApp()}
    <div class="set" id="github-updates">
      <h3>Updates from GitHub</h3>
      <label class="c top" for="releaseUpdates">
        <input type="checkbox" id="releaseUpdates" bind:checked={S.releaseUpdates} onchange={() => { save(); relOffer = null; relMsg = ''; }} />
        <span>Look for signed updates<small>Off unless you turn it on. Check runs only when you press the button. It looks at this app's GitHub releases and sends nothing about this PC.</small></span>
      </label>
      {#if S.releaseUpdates}
        {#if relOffer}
          <p class="sub"><strong>Version {relOffer.version} is ready.</strong></p>
          {#if relOffer.notes}<p class="relNotes">{relOffer.notes}</p>{/if}
          <div class="row">
            <button class="btn sm" type="button" disabled={relBusy} onclick={installRelease}>Download and install</button>
            <button class="btn sm" type="button" disabled={relBusy} onclick={() => (relOffer = null)}>Not now</button>
          </div>
        {:else}
          <div class="row">
            <button class="btn sm" type="button" id="relCheck" disabled={relBusy} onclick={checkRelease}>Check for updates</button>
          </div>
        {/if}
        {#if relMsg}<p class="sub msg" aria-live="polite">{relMsg}</p>{/if}
      {/if}
    </div>
  {/if}

  <div class="set">
    <h3>Your data</h3>
    {#if onDesktopApp()}
      <p class="sub">This PC also keeps a daily copy for 14 days. <button class="lnk" type="button" onclick={openBackups}>Open the backups folder</button></p>
    {/if}
    <Backup />
  </div>

  <div class="set">
    <h3>More</h3>
    <div class="navRows">
      {#if canSync()}<button type="button" onclick={() => open('sync')}><span class="what">Sync<small>{sync.peers.length ? sync.peers.map((p) => p.name).join(', ') : 'Keep your phone and PC the same'}</small></span><span class="chev" aria-hidden="true">›</span></button>{/if}
      <button type="button" onclick={() => open('trash')}><span class="what">Recently deleted<small>Kept for 30 days</small></span>{#if S.trash.length}<span class="count">{S.trash.length}</span>{/if}<span class="chev" aria-hidden="true">›</span></button>
      <button type="button" onclick={() => open('storage')}><span class="what">Storage<small>What takes up space</small></span><span class="chev" aria-hidden="true">›</span></button>
      {#if canPickIcon()}<button type="button" onclick={() => open('icon')}><span class="what">App icon<small>{ICONS.find((x) => x.id === S.icon) ? 'Your own pick' : 'The usual one'}</small></span><span class="chev" aria-hidden="true">›</span></button>{/if}
      <button type="button" onclick={() => open('labs')}><span class="what">Experimental features<small>New ideas to try early</small></span>{#if labsOn}<span class="count">{labsOn} on</span>{/if}<span class="chev" aria-hidden="true">›</span></button>
    </div>
  </div>

  <div class="about">
    <img src={pose(S.look, 'reading')} alt="" width="96" height="96" />
    <p class="sub">Fuwa Focus {__APP_VERSION__}</p>
  </div>
  <HubCommandsSettings />
  <div class="mcpHost">
    <McpSettings />
  </div>
  {/if}
</section>

<style>
  .relNotes{margin:0;font-size:.85rem;color:var(--ink-soft);overflow-wrap:anywhere;white-space:pre-wrap}
  .mcpHost { --soft: var(--ink-soft); --danger: var(--mark); margin-top: 8px; }
</style>
