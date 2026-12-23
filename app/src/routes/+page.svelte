<script lang="ts">
  import { backStep } from '$lib/back.svelte';
  import '../app.css';
  import { onMount, tick, untrack } from 'svelte';
  import { S, save, storage, openStorage } from '$lib/store.svelte';
  import { shouldAutoMarkNews } from '$lib/onboarding';
  import { loadDrafts } from '$lib/drafts.svelte';
  import { applySkin } from '$lib/appearance.svelte';
  import { startTicker, restoreRun, toggle, skip, T } from '$lib/timer.svelte';
  import { setReminder, keepOnTop, inApp, pcCloseToTray } from '$lib/native';
  import TimerPanel from '$lib/TimerPanel.svelte';
  import HabitsPanel from '$lib/HabitsPanel.svelte';
  import SettingsPanel from '$lib/SettingsPanel.svelte';
  import NotebookPanel from '$lib/NotebookPanel.svelte';
  import NavIcon from '$lib/NavIcon.svelte';
  import { takeWidgetAction, takePairLink, watchStartLinks } from '$lib/native';
  import { taskFromStartLink } from '$lib/startLink';
  import { focusOnName } from '$lib/tasks';
  import SyncSheets from '$lib/SyncSheets.svelte';
  import SyncToast from '$lib/SyncToast.svelte';
  import WhatsNew from '$lib/WhatsNew.svelte';
  import HoldMenu from '$lib/HoldMenu.svelte';
  import { NEWS_VERSION } from '$lib/whatsNew';
  import { startSyncHost, autoSyncNow, startAutoSync, catchUp, sync, updateFromPc, newestElsewhere, olderElsewhere } from '$lib/syncRun.svelte';
  import { homeTaps, notebookGo, settingsGo } from '$lib/nav.svelte';
  import { updateInfo, updateStart, onPhone, appDrawn } from '$lib/native';
  import { flushSave } from '$lib/store.svelte';
  import { startFocusHub } from '$lib/hubRun';
  import { compact } from '$lib/fmt';
  import Onboarding from '$lib/Onboarding.svelte';
  import { pose, loadMine, face } from '$lib/mine.svelte';

  type Tab = 'timer' | 'habits' | 'notebook' | 'settings';
  const TABS: [Tab, string][] = [['timer', 'Timer'], ['habits', 'Habits'], ['notebook', 'Notebook'], ['settings', 'Settings']];
  let tab = $state<Tab>('timer');
  /* The phone's back gesture: from any other tab back to the Timer; from the Timer it leaves the app. */
  backStep(() => tab !== 'timer', () => (tab = 'timer'));
  /* On a wide window the timer and habits sit side by side, so the top bar leaves the Timer out. */
  let wide = $state(false);
  /* True when another window of the app is already running. Two clocks saving over each other would lose sessions, so this one stands down. */
  let other = $state(false);
  /*
   * Versions across paired devices (a small mesh: each sync passes along the newest version heard of anywhere).
   * A newer one: "Update" / "Later" (Later waits for an even newer one, or, when they can't sync until this device
   * updates, for the next time the app opens). An older one elsewhere: "OK".
   */
  const offer = $derived(newestElsewhere());
  const older = $derived(olderElsewhere());
  let later = $state(false);
  const showNewer = $derived(!!offer && !later && (offer.must || S.updLater !== offer.version));
  const showOlder = $derived(!!older && S.oldOk !== older.name + '|' + older.version);
  function laterNewer() {
    if (!offer) return;
    if (offer.must) later = true;
    else {
      S.updLater = offer.version;
      save();
    }
  }
  function okOlder() {
    if (!older) return;
    S.oldOk = older.name + '|' + older.version;
    save();
  }
  /* "What's new": once per device, the first time the app opens after an update with notes (whatsNew.ts). */
  let newsClosed = $state(false);
  let ready = $state(false);
  /* True once the saved data is in and the clock is put back: nothing is drawn before, so the first picture is the right one. */
  let booted = $state(false);
  /*
   * Opening fast: at first only the tab on screen is built. The other tabs are built a moment later, once the
   * first picture is up (or straight away when someone opens one before that).
   */
  let rest = $state(false);
  const onScreen = (id: Tab): boolean => rest || tab === id || (wide && id === 'habits' && tab === 'timer');
  let canUpdate = $state(false);
  $effect(() => {
    if (offer && !onPhone()) updateInfo().then((u) => (canUpdate = !!u));
  });
  /* Mark What's new seen only after onboarding, not while waiting for first sync. */
  $effect.pre(() => {
    if (storage.ready && shouldAutoMarkNews(S)) {
      S.news = NEWS_VERSION;
      save();
    }
  });
  let syncServices = false;
  $effect(() => {
    if (!storage.ready || !S.onboarded || !ready || syncServices) return;
    syncServices = true;
    let stopHub = () => {};
    untrack(() => {
      stopAutoSync = startAutoSync();
      catchUp();
      stopHub = startFocusHub();
    });
    return () => {
      syncServices = false;
      stopAutoSync();
      stopHub();
    };
  });
  let stopAutoSync = () => {};
  async function updateNow() {
    flushSave();
    if (!(await updateStart())) canUpdate = false;
  }
  /* A pairing link the phone's camera opened the app with (SyncSheets.svelte). */
  let pairLink = $state('');
  /* Coming to the front: a pairing link to show, or a quiet sync with the PC. */
  function arrived() {
    const l = takePairLink();
    if (l) pairLink = l;
    else if (S.onboarded) autoSyncNow();
  }

  /* Themes are CSS token sets keyed by data-skin on <html>; light or dark follows the device unless set (appearance.svelte.ts). */
  $effect(() => {
    applySkin();
  });
  /*
   * What a widget tap asked for. Start: that habit (if it exists) becomes the one the timer counts toward, and
   * the timer starts unless a session is already under way. Pause: pause a running session. The rest open a tab.
   */
  function widgetTap() {
    const a = takeWidgetAction();
    if (!a || !S.onboarded) return;
    if (a.act === 'start') {
      const idle = !T.running && !T.began;
      if (idle && a.arg && S.habits.some((h) => h.id === a.arg)) S.link = a.arg;
      tab = 'timer';
      if (idle && T.mode === 'focus') toggle();
    } else if (a.act === 'pause') {
      tab = 'timer';
      if (T.running) toggle();
    } else if (a.act === 'resume') {
      /* "Carry on" from the lock screen: only a paused session or break, never a fresh start. */
      tab = 'timer';
      if (!T.running && (T.began || T.mode !== 'focus')) toggle();
    } else if (a.act === 'skip') {
      tab = 'timer';
      if (T.mode !== 'focus') skip();
    } else if (a.act === 'notebook') {
      /* The Random note widget sends the note's id: open its notebook at it. */
      if (a.arg) notebookGo.note = a.arg;
      tab = 'notebook';
    }
    /* The Petals widget still asks for 'shop', the tab Personalize used to be. */
    else if (a.act === 'open' && a.arg === 'shop') openPersonalize();
    else if (a.act === 'open') tab = (TABS.find(([id]) => id === a.arg)?.[0] ?? 'timer') as Tab;
  }
  /* A fuwa-focus://start?task= link (startLink.ts). Names that arrive before hello wait until it is done. */
  let queuedNames: string[] = [];
  function applyStartNames(names: string[]) {
    let changed = false;
    for (const name of names) if (focusOnName(S, name)) changed = true;
    if (!changed) return;
    save();
    tab = 'timer';
  }
  function onStartLinks(urls: string[]) {
    const names = urls.map(taskFromStartLink).filter((n): n is string => !!n);
    if (!names.length) return;
    if (!S.onboarded) {
      queuedNames.push(...names);
      return;
    }
    applyStartNames(names);
  }
  $effect(() => {
    if (!S.onboarded || !queuedNames.length) return;
    applyStartNames(queuedNames.splice(0));
  });
  function openPersonalize() {
    settingsGo.page = 'look';
    tab = 'settings';
  }
  /* The saved data is read in first (a file in the app's folder; see store.svelte.ts), then everything starts. */
  onMount(() => {
    let gone = false;
    let cleanup = () => {};
    openStorage().then(() => {
      if (!gone) cleanup = boot();
    });
    return () => {
      gone = true;
      cleanup();
    };
  });

  function boot(): () => void {
    /* Pictures and sounds people added are read in from the device's storage. Notes being written come back
       first (drafts.svelte.ts), so their photos aren't tidied away as unused. */
    loadDrafts().then(loadMine);
    const mq = matchMedia('(min-width: 880px)');
    const sync = () => (wide = mq.matches);
    sync();
    mq.addEventListener('change', sync);
    restoreRun();
    booted = true;
    let gone = false;
    let idle = 0;
    /* Once the first picture is drawn, Android's opening screen can go (native.ts appDrawn), then the other tabs are built. */
    tick()
      .then(() => appDrawn(document.querySelector('.root')))
      .then(() => {
        if (gone) return;
        const later = () => (rest = true);
        idle = 'requestIdleCallback' in window ? requestIdleCallback(later, { timeout: 800 }) : (setTimeout(later, 200) as unknown as number);
      });
    /* In a plain browser, ask whether the app is already open in another tab: a running copy answers at once, silence
       means this is the only one. The app itself never runs twice (on the PC a second start just brings this window
       forward), so there is nothing to ask there. */
    const ch = inApp() || typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('fuwa-focus');
    let started = false;
    let stop = () => {};
    if (ch) {
      ch.onmessage = (e) => {
        if (e.data === 'anyone?' && started) ch.postMessage('here');
        else if (e.data === 'here' && !started) other = true;
      };
      ch.postMessage('anyone?');
    }
    const begin = setTimeout(() => {
      if (other) return;
      started = true;
      ready = true;
      stop = startTicker(false);
      /* Re-arm the daily reminder on every launch, in case Android dropped it. */
      if (S.remind.on) setReminder(true, S.remind.time);
      if (S.onTop) keepOnTop(true);
      pcCloseToTray(S.tray);
      widgetTap();
      arrived();
      watchStartLinks(onStartLinks).then((stop) => (gone ? stop() : (stopLinks = stop)));
      startSyncHost().then((f) => (stopHost = f));
    }, ch ? 250 : 0);
    let stopHost = () => {};
    let stopLinks = () => {};
    window.addEventListener('keydown', onKey);
    /* A widget tap can bring the app back from the background, too. */
    const onShow = () => {
      if (document.visibilityState !== 'visible' || !started) return;
      widgetTap();
      arrived();
      catchUp();
    };
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('focus', onShow);
    return () => {
      gone = true;
      if ('cancelIdleCallback' in window) cancelIdleCallback(idle);
      clearTimeout(idle);
      document.removeEventListener('visibilitychange', onShow);
      window.removeEventListener('focus', onShow);
      mq.removeEventListener('change', sync);
      window.removeEventListener('keydown', onKey);
      clearTimeout(begin);
      ch?.close();
      stop();
      stopHost();
      stopAutoSync();
      stopLinks();
    };
  }

  /* Space starts and pauses the timer from anywhere, unless the key already means something where the focus is. */
  function onKey(e: KeyboardEvent) {
    if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.altKey || e.metaKey || !S.onboarded || other) return;
    if ((e.target as HTMLElement).closest('input, textarea, select, button, a, summary, [contenteditable]')) return;
    e.preventDefault();
    toggle();
  }

  /* Swipe left or right anywhere to move between screens. */
  const SWIPE_MIN = 60;
  let sx = 0;
  let sy = 0;
  let st = 0;
  let swiping = false;
  function touchStart(e: TouchEvent) {
    const el = e.target as HTMLElement;
    /* Leave sideways drags alone where they already mean something: the scrolling grid and text fields. */
    swiping = e.touches.length === 1 && !el.closest('.gridScroll, input, select, textarea');
    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;
    st = e.timeStamp;
  }
  function touchEnd(e: TouchEvent) {
    if (!swiping || !S.onboarded || other) return;
    swiping = false;
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) < SWIPE_MIN || Math.abs(dx) < Math.abs(dy) * 1.5 || e.timeStamp - st > 700) return;
    const i = TABS.findIndex(([id]) => id === tab) + (dx < 0 ? 1 : -1);
    if (i >= 0 && i < TABS.length) tab = TABS[i][0];
  }
</script>

<!-- Swiping is the main way to move on a phone. The labels in the top bar do the same thing for mouse, keyboard and screen-reader users. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="root" data-tab={tab} ontouchstart={touchStart} ontouchend={touchEnd}>
  <div class="wrap">
    {#if storage.failed}
      <p class="saveTrouble" role="alert">Your latest changes couldn't be saved. If your device is nearly full, free up some space; the app tries again with your next change.</p>
    {:else if storage.low && !storage.lowSeen}
      <!-- The early warning: shown while there is still plenty of room to save, so nothing is ever lost. -->
      <div class="saveTrouble soon" role="status">
        <span>{storage.room !== null && storage.room < 1_000_000_000 ? `Your device is getting full (about ${Math.max(1, Math.round(storage.room / 1_000_000))} MB left).` : 'Your saved data is getting very large.'} Everything is saved for now. To keep it that way, free up some space{storage.room !== null && storage.room < 1_000_000_000 ? '' : ', or export and tidy old notes'}.</span>
        <button type="button" class="linkBtn" onclick={() => (storage.lowSeen = true)}>Okay</button>
      </div>
    {/if}
    {#if !booted}
      <!-- Reading the saved data takes a moment on start; nothing is shown until it's in. -->
    {:else if other}
      <div class="welcome">
        <img class="hero" src={pose(S.look, 'reading')} alt="" width="200" height="200" style="width:200px;height:auto" />
        <h2>Fuwa Focus is already open</h2>
        <p class="sub">It is running in another window. Use that one, so each session is only counted once.</p>
        <button class="btn" type="button" onclick={() => location.reload()}>Check again</button>
      </div>
    {:else if !S.onboarded}
      <Onboarding />
    {:else}
      <header>
        <nav class="tabs" aria-label="Sections">
          {#each TABS as [id, label]}
            <button data-tab={id} aria-current={tab === id || (wide && id === 'habits' && tab === 'timer') ? 'page' : undefined} aria-label={label} title={label} onclick={() => (tab === id ? homeTaps[id]++ : (tab = id))}><NavIcon name={id} /></button>
          {/each}
        </nav>
        <!-- Petals have their own spot after the tabs. Big numbers are shortened (1.4k); the exact number is in the label. -->
        <button class="petals" type="button" title="{S.petals.toLocaleString()} petals, earned by focusing. Opens Personalize." aria-label="{S.petals.toLocaleString()} petals. Open Personalize" onclick={openPersonalize}><NavIcon name="petal" /><span>{compact(S.petals)}</span></button>
      </header>
      {#if offer && showNewer}
        {@const upd = offer.from && sync.update?.id === offer.from.id ? sync.update : null}
        <div class="newer">
          <img src={face(S.look, 'open')} alt="" width="44" height="44" />
          <div class="nb">
            <b>{offer.by} has a newer version {offer.version}</b>
            {#if upd?.step === 'copying'}<small class="sub">Getting it{upd.total ? ` · ${Math.round((upd.got / upd.total) * 100)}%` : '…'}</small>
            {:else if upd?.msg}<small class="sub">{upd.msg}</small>{/if}
            <div class="nbBtns">
              {#if onPhone() && offer.from}
                <button class="btn sm primary" type="button" disabled={!!sync.busy || upd?.step === 'copying'} onclick={() => offer.from && updateFromPc(offer.from.id)}>Update</button>
              {:else if !onPhone() && canUpdate}
                <button class="btn sm primary" type="button" onclick={updateNow}>Update</button>
              {/if}
              <button class="btn sm" type="button" onclick={laterNewer}>Later</button>
            </div>
          </div>
        </div>
      {:else if older && showOlder}
        <div class="newer">
          <img src={face(S.look, 'open')} alt="" width="44" height="44" />
          <div class="nb">
            <b>{older.name} has an older version {older.version}</b>
            <div class="nbBtns"><button class="btn sm" type="button" onclick={okOlder}>OK</button></div>
          </div>
        </div>
      {/if}
      <div class="app">
        {#if onScreen('timer')}<TimerPanel />{/if}
        {#if onScreen('habits')}<HabitsPanel ontimer={() => (tab = 'timer')} />{/if}
        {#if onScreen('notebook')}<NotebookPanel />{/if}
        {#if onScreen('settings')}<SettingsPanel />{/if}
      </div>
      <SyncSheets bind:link={pairLink} />
      <SyncToast />
      <HoldMenu />
      {#if ready && S.news !== NEWS_VERSION && !newsClosed && !pairLink}<WhatsNew onclose={() => (newsClosed = true)} />{/if}
    {/if}
  </div>
</div>
