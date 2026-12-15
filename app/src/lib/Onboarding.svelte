<script lang="ts">
  import { fade } from 'svelte/transition';
  import { onDestroy, onMount } from 'svelte';
  import { S, completeOnboarding } from './store.svelte';
  import { newHabit } from './habits';
  import { COMPANIONS, faceSrc, poseSrc } from './looks';
  import { T, toggle, focusLength, setStyle } from './timer.svelte';
  import type { Style } from './types';
  import { NEWS_VERSION } from './whatsNew';
  import Backup from './Backup.svelte';
  import { canSync, takePairLink } from './native';
  import { focusSync, refreshPeers, syncWith, sync } from './syncRun.svelte';
  import { focusAppPeers } from './onboarding';
  import SyncPage from '@fuwa/core/ui/SyncPage.svelte';
  import PairAsk from '@fuwa/core/ui/PairAsk.svelte';

  type FirstRun = 'welcome' | 'restore' | 'sync';
  let first = $state<FirstRun>('welcome');
  let pairLink = $state('');
  let pulling = $state(false);
  let syncMsg = $state('');
  let showEmpty = $state(false);
  let poll: ReturnType<typeof setInterval> | null = null;
  let skipAuto = new Set<string>();

  const peers = $derived(focusAppPeers(sync.peers, sync.me));
  const can = canSync();

  /*
   * First run (onboarding A on the design canvas): the companion says hello, asks your name, lets you pick who
   * keeps you company, sets up one habit, shows how a session goes, then offers to start the first one.
   * Every step can be skipped; nothing here is required to use the app.
   */
  let step = $state(0);
  let you = $state(S.you);
  let look = $state(COMPANIONS.some((c) => c.id === S.look) ? S.look : 'default');
  const IDEAS = [
    ['Reading', '📖'],
    ['Piano', '🎹'],
    ['Japanese', 'あ'],
    ['Study', '✏️'],
    ['Stretch', '🧘']
  ] as const;
  let habit = $state('');
  let other = $state(false);
  let days = $state(3);
  let mins = $state<number | null>(25);
  /* "Custom": minutes typed in. */
  let custom = $state(false);
  let customText = $state('');
  function setCustom(v: string) {
    customText = v.replace(/\D/g, '').slice(0, 3);
    const n = Number(customText);
    mins = n >= 1 ? Math.min(n, 600) : null;
  }
  /* How sessions are timed (Settings > How you focus). The Timer comes first. */
  let style = $state<Style>(S.style);
  const STYLE_PICK: [Style, string][] = [
    ['timer', 'Timer'],
    ['pomodoro', 'Pomodoro'],
    ['habit', 'Habit length']
  ];
  const styleAbout = $derived(
    style === 'timer'
      ? 'Pick a length, or count up. Breaks when you want them.'
      : style === 'pomodoro'
        ? '25 minutes, then a 5-minute break. A longer one every fourth.'
        : habit.trim() && mins
          ? `As long as ${habit.trim()} asks for: ${mins} minutes.`
          : 'As long as each habit asks for.'
  );
  const STEPS = 5;
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const companion = $derived(COMPANIONS.find((c) => c.id === look) ?? COMPANIONS[0]);
  const name = $derived(you.trim());

  function next() {
    step = Math.min(STEPS, step + 1);
  }
  /** Keep what was chosen so far and open the app. With a habit, it becomes the one the timer counts toward. */
  function finish(startNow = false) {
    S.you = name.slice(0, 30);
    S.look = look;
    const h = habit.trim();
    if (h && !S.habits.some((x) => x.name.toLowerCase() === h.toLowerCase())) {
      const made = newHabit(h.slice(0, 40), days, mins);
      S.habits.push(made);
      S.link = made.id;
    }
    if (S.style !== style) setStyle(style);
  /* Someone new has nothing to catch up on. */
    S.news = NEWS_VERSION;
    completeOnboarding();
    if (startNow && !T.running && !T.began && T.mode === 'focus') toggle();
  }

  async function pull(id: string) {
    if (pulling) return;
    pulling = true;
    syncMsg = '';
    showEmpty = false;
    try {
      const r = await syncWith(id, { quiet: false });
      if (r === 'done') completeOnboarding();
      else if (r === 'ask') syncMsg = 'Some habits share a name on both devices. Finish pairing in Settings after you open the app.';
      else syncMsg = 'Could not sync yet. Try again.';
    } catch (e) {
      syncMsg = (e as Error).message;
    } finally {
      pulling = false;
    }
  }

  function tryAutoPull() {
    for (const p of focusAppPeers(sync.peers, sync.me)) {
      if (skipAuto.has(p.id)) continue;
      skipAuto.add(p.id);
      void pull(p.id);
    }
  }

  async function retryFind() {
    showEmpty = false;
    syncMsg = '';
    await refreshPeers();
    if (!focusAppPeers(sync.peers, sync.me).length) showEmpty = true;
    else tryAutoPull();
  }

  function openSync() {
    first = 'sync';
    showEmpty = false;
    syncMsg = '';
    skipAuto = new Set(focusAppPeers(sync.peers, sync.me).map((p) => p.id));
    if (can) void refreshPeers();
  }

  onMount(() => {
    const l = takePairLink();
    if (l) {
      first = 'sync';
      pairLink = l;
    }
    if (can) {
      void refreshPeers().then(() => {
        skipAuto = new Set(focusAppPeers(sync.peers, sync.me).map((p) => p.id));
      });
      poll = setInterval(() => {
        void refreshPeers().then(tryAutoPull);
      }, 4000);
    }
  });
  onDestroy(() => poll && clearInterval(poll));
  function pickIdea(n: string) {
    other = false;
    habit = habit === n ? '' : n;
  }
</script>

<PairAsk s={focusSync} bind:link={pairLink} />

<div class="ob" class:first={step === 0 && first === 'welcome'}>
  <div class="petalsBg" aria-hidden="true">
    {#each [[6, 9, 1.4], [86, 6, 1], [90, 26, 1.6], [3, 40, 0.9], [78, 52, 1.2], [14, 70, 1], [88, 78, 1.4], [30, 16, 0.7], [64, 13, 0.8]] as [x, y, s], i (i)}
      <svg style="left:{x}%;top:{y}%;width:{s * 22}px;height:{s * 22}px" viewBox="0 0 24 24"><g>{#each [0, 72, 144, 216, 288] as a (a)}<ellipse cx="12" cy="7" rx="3.2" ry="5" transform="rotate({a} 12 12)" />{/each}</g><circle cx="12" cy="12" r="2" /></svg>
    {/each}
  </div>

  {#if step > 0}
    <div class="top">
      {#if step > 1}<button type="button" class="lnk2" onclick={() => (step -= 1)}>‹ Back</button>{:else}<span></span>{/if}
      <div class="dots" role="img" aria-label="Step {step} of {STEPS}">
        {#each Array.from({ length: STEPS }, (_, i) => i < step) as on, i (i)}
          <svg class:on width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><g>{#each [0, 72, 144, 216, 288] as a (a)}<ellipse cx="12" cy="7" rx="3" ry="4.8" transform="rotate({a} 12 12)" />{/each}</g></svg>
        {/each}
      </div>
      {#if step < STEPS}<button type="button" class="lnk2" onclick={() => finish()}>Skip</button>{:else}<span></span>{/if}
    </div>
  {/if}

  {#key step}
    <div class="body" in:fade={{ duration: reduce ? 0 : 220 }}>
      {#if step === 0 && first === 'restore'}
        <button type="button" class="lnk2 back" onclick={() => (first = 'welcome')}>‹ Back</button>
        <h1>Welcome back</h1>
        <p class="sub">Choose your backup file. Everything comes back: habits, notes, companions and sounds.</p>
        <Backup />
        <button type="button" class="lnk2 center" onclick={() => (first = 'welcome')}>‹ Start fresh instead</button>
      {:else if step === 0 && first === 'sync'}
        <button type="button" class="lnk2 back" onclick={() => (first = 'welcome')}>‹ Back</button>
        <h1>Sync from my other device</h1>
        <p class="sub">Pair with a device that already has your habits and notes, on the same Wi‑Fi. Fuwa Focus must be open there too.</p>
        {#if !can}
          <p class="sub">Wi‑Fi sync works in the installed app on your phone and PC, not in the browser preview.</p>
        {:else}
          {#if pulling}<p class="syncMsg" role="status">Getting your data…</p>{/if}
          {#if peers.length}
            <div class="syncCard list">
              <p class="syncLab">Fuwa Focus on this Wi‑Fi</p>
              {#each peers as p (p.id)}
                <div class="syncPeer">
                  <span aria-hidden="true">{p.kind === 'pc' ? '🖥' : '📱'}</span>
                  <span class="syncName">{p.name}</span>
                  <button type="button" class="btn sm go" disabled={pulling || !!sync.busy} onclick={() => pull(p.id)}>Sync</button>
                </div>
              {/each}
            </div>
          {:else if showEmpty}
            <div class="syncCard empty">
              <p>No Fuwa Focus device found yet. Both devices need the same Wi‑Fi, with Fuwa Focus open on the other one.</p>
              <div class="syncRow">
                <button type="button" class="btn" onclick={retryFind}>Retry</button>
                <button type="button" class="btn quiet" onclick={() => (first = 'welcome')}>Back</button>
              </div>
            </div>
          {:else}
            <button type="button" class="btn quiet edge" onclick={retryFind}>Look for devices</button>
          {/if}
          {#if syncMsg}<p class="syncMsg" role="status">{syncMsg}</p>{/if}
          <div class="syncWrap">
            <SyncPage s={focusSync} appName="Fuwa Focus" what="Habits and notes stay on your devices. No account, and no server." />
          </div>
        {/if}
      {:else if step === 0}
        <h1>Fuwa Focus <small>ふわ集中 · a soft little focus timer</small></h1>
        <div class="heroBox"><img src={poseSrc('default', 'full')} alt="Hana waving hello" width="400" height="600" /></div>
        <div class="say">
          <img src={faceSrc('default', 'open')} alt="" width="52" height="52" />
          <p>Hi, I'm <b>Hana</b>! I'll keep you company while you focus on the things you care about.</p>
        </div>
        <div class="cta">
          <button type="button" class="btn big" onclick={next}>Start fresh</button>
          <button type="button" class="btn big ghost" onclick={() => (first = 'restore')}>Restore a backup</button>
          <button type="button" class="btn big ghost" onclick={openSync}>Sync from my other device</button>
        </div>
      {:else if step === 1}
        <div class="say">
          <img src={faceSrc('default', 'joy')} alt="" width="64" height="64" />
          <p><label for="obYou">First things first… what should I call you?</label></p>
        </div>
        <input id="obYou" class="field" type="text" maxlength="30" autocomplete="nickname" bind:value={you} onkeydown={(e) => e.key === 'Enter' && next()} />
        <p class="sub center small">Only for my little messages. It stays on this device.</p>
        <div class="art"><img src={poseSrc('default', 'reading')} alt="" width="170" height="170" /></div>
        <div class="cta">
          <button type="button" class="btn big" onclick={next}>{name ? 'Next' : 'Next without a name'}</button>
        </div>
      {:else if step === 2}
        <div class="say">
          <img src={faceSrc(look, 'joy')} alt="" width="64" height="64" />
          <p>Nice to meet you{name ? ', ' + name : ''}! Who would you like by your side?</p>
        </div>
        <div class="pals" role="radiogroup" aria-label="Your companion">
          {#each COMPANIONS as c (c.id)}
            <button type="button" role="radio" aria-checked={look === c.id} class="pal" class:on={look === c.id} onclick={() => (look = c.id)}>
              <img src={poseSrc(c.id, 'full')} alt="" width="92" height="110" />
              <b>{c.name}</b>
              <span class="sub tiny">{c.desc}</span>
            </button>
          {/each}
        </div>
        <div class="hint"><span aria-hidden="true">✿</span>You can make your own companion later, with your own pictures and voice.</div>
        <div class="cta"><button type="button" class="btn big" onclick={next}>{companion.name} it is!</button></div>
      {:else if step === 3}
        <div class="say">
          <img src={faceSrc(look, 'joy')} alt="" width="64" height="64" />
          <p>What would you like to make a little time for?</p>
        </div>
        <div class="chips" role="group" aria-label="Ideas">
          {#each IDEAS as [n, icon] (n)}
            <button type="button" class="chip" aria-pressed={habit === n && !other} onclick={() => pickIdea(n)}><span aria-hidden="true">{icon}</span> {n}</button>
          {/each}
          <button type="button" class="chip" aria-pressed={other} onclick={() => { other = true; habit = ''; }}>＋ Something else</button>
        </div>
        {#if other}
          <input class="field" type="text" maxlength="40" aria-label="What you want to make time for" placeholder="e.g. Drawing" bind:value={habit} />
        {/if}
        <b class="lab" id="obDays">How many days a week?</b>
        <div class="days" role="radiogroup" aria-labelledby="obDays">
          {#each [1, 2, 3, 4, 5, 6, 7] as n (n)}
            <button type="button" role="radio" aria-checked={days === n} aria-label="{n} {n === 1 ? 'day' : 'days'} a week" class:on={n <= days} onclick={() => (days = n)}>{n}</button>
          {/each}
        </div>
        <p class="sub small tight">{days === 7 ? 'Every day.' : `${days} ${days === 1 ? 'day' : 'days'}. Rest days are part of the plan.`}</p>
        <b class="lab" id="obMins">For how long each time?</b>
        <div class="chips" role="radiogroup" aria-labelledby="obMins">
          {#each [15, 25] as m (m)}
            <button type="button" role="radio" aria-checked={!custom && mins === m} class="chip" onclick={() => { custom = false; mins = m; }}>{m} min</button>
          {/each}
          {#if custom}
            <label class="chip custom on"><input type="text" inputmode="numeric" maxlength="3" placeholder="30" aria-label="Minutes each time" value={customText} oninput={(e) => setCustom(e.currentTarget.value)} />min</label>
          {:else}
            <button type="button" role="radio" aria-checked="false" class="chip" onclick={() => { custom = true; setCustom(customText); requestAnimationFrame(() => (document.querySelector('.chip.custom input') as HTMLInputElement | null)?.focus()); }}>Custom</button>
          {/if}
          <button type="button" role="radio" aria-checked={!custom && mins === null} class="chip" onclick={() => { custom = false; mins = null; }}>Any length</button>
        </div>
        <div class="cta">
          <button type="button" class="btn big" disabled={!habit.trim()} onclick={next}>{habit.trim() ? `Add ${habit.trim()}` : 'Pick one above'}</button>
          <button type="button" class="lnk2 center" onclick={() => { habit = ''; next(); }}>Not now</button>
        </div>
      {:else if step === 4}
        <div class="say">
          <img src={poseSrc(look, 'cheer')} alt="" width="64" height="64" />
          <p>Here's how we'll do it together.</p>
        </div>
        <div class="stylePick">
          <b class="lab" id="obStyle">How you'll focus</b>
          <div class="seg" role="group" aria-labelledby="obStyle">
            {#each STYLE_PICK as [id, label] (id)}
              <button type="button" aria-pressed={style === id} onclick={() => (style = id)}>{label}</button>
            {/each}
          </div>
          <p class="sub small">{styleAbout}</p>
        </div>
        <ul class="how">
          <li><span class="ic t" aria-hidden="true">⏱</span><span><b>Press start</b><small>I'll sit with you until the time is up. Put your phone face down if you like.</small></span></li>
          <li><span class="ic p" aria-hidden="true">✿</span><span><b>Earn petals</b><small>Every minute becomes a petal. Just for fun, no pressure.</small></span></li>
          <li><span class="ic n" aria-hidden="true">📓</span><span><b>Jot it down</b><small>Afterwards, write one thing you want to remember. I might bring it back later!</small></span></li>
        </ul>
        <div class="cta"><button type="button" class="btn big" onclick={next}>Got it</button></div>
      {:else}
        <div class="ready">
          <img src={poseSrc(look, 'cheer')} alt="{companion.name} cheering" width="220" height="220" />
          <h1>All set{name ? ', ' + name : ''}!</h1>
          <p class="sub">
            {#if habit.trim()}{habit.trim()}, {days === 7 ? 'every day' : `${days} ${days === 1 ? 'day' : 'days'} a week`}{mins ? `, ${mins} minutes` : ''}.<br />{/if}
            Want to start your first {focusLength()}-minute session now?
          </p>
        </div>
        <div class="cta">
          <button type="button" class="btn big" onclick={() => finish(true)}>▶ Start {habit.trim() ? habit.trim() : 'focusing'}</button>
          <button type="button" class="lnk2 center" onclick={() => finish()}>Look around first</button>
        </div>
      {/if}
    </div>
  {/key}
</div>

<style>
  .ob{position:relative;max-width:460px;margin:0 auto;width:100%;min-height:calc(100vh - 40px);min-height:calc(100dvh - 40px);display:flex;flex-direction:column;gap:14px;padding:calc(4px + env(safe-area-inset-top,0px)) 2px 20px;box-sizing:border-box}
  .petalsBg{position:fixed;inset:0;pointer-events:none;z-index:0}
  .petalsBg svg{position:absolute;opacity:.4}
  .petalsBg g{fill:color-mix(in srgb,var(--mark) 22%,transparent)}
  .petalsBg circle{fill:color-mix(in srgb,var(--accent) 25%,transparent)}
  .top,.body{position:relative;z-index:1}
  .top{display:flex;align-items:center;justify-content:space-between;min-height:44px}
  .dots{display:flex;gap:6px}
  .dots svg g{fill:none;stroke:var(--rule);stroke-width:1.2}
  .dots svg.on g{fill:color-mix(in srgb,var(--mark) 45%,transparent);stroke:var(--mark)}
  .body{flex:1;display:flex;flex-direction:column;gap:16px}
  h1{margin:0;text-align:center;font-family:var(--display);font-weight:500;font-size:1.8rem;letter-spacing:.03em}
  h1 small{display:block;margin-top:4px;font-family:var(--body,inherit);font-size:.85rem;letter-spacing:.05em;color:var(--ink-soft)}
  .heroBox{flex:1;display:flex;align-items:center;justify-content:center;min-height:200px}
  .heroBox img{width:min(220px,52vw);height:auto;border-radius:28px;box-shadow:0 10px 28px rgba(44,43,54,.12)}
  .say{display:flex;gap:12px;align-items:flex-end}
  .say img{flex:none;width:64px;height:64px;border-radius:50%;object-fit:cover;background:var(--accent-soft);border:2px solid var(--card-solid);box-shadow:0 2px 8px rgba(44,43,54,.1)}
  .first .say img{width:52px;height:52px}
  .say p{flex:1;margin:0;padding:12px 14px;border-radius:18px 18px 18px 4px;background:var(--card-solid);border:1px solid var(--rule);font-size:1rem;line-height:1.55}
  .field{width:100%;box-sizing:border-box;min-height:52px;padding:0 16px;border-radius:14px;border:1.5px solid var(--accent);background:var(--card-solid);color:var(--ink);font:inherit;font-size:1.05rem}
  .center{text-align:center;align-self:center}
  .small{font-size:.84rem;margin:0}
  .tight{margin-top:-10px}
  .tiny{font-size:.72rem;text-align:center;line-height:1.3}
  .art{flex:1;display:flex;align-items:flex-end;justify-content:center}
  .art img{width:170px;height:auto;border-radius:24px;box-shadow:0 8px 22px rgba(44,43,54,.1)}
  .cta{margin-top:auto;display:flex;flex-direction:column;gap:6px;align-items:stretch}
  .btn.big{min-height:54px;border-radius:999px;background:var(--accent);border-color:var(--accent);color:var(--accent-ink);font-weight:700;font-size:1.02rem;box-shadow:0 4px 0 color-mix(in srgb,var(--accent) 70%,#000)}
  .btn.big:disabled{opacity:.55;box-shadow:none}
  .lnk2{min-height:44px;padding:0 6px;border:0;background:none;color:var(--accent);font:inherit;font-size:.92rem}
  .pals{display:flex;gap:8px}
  .pal{flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;gap:4px;padding:12px 6px 10px;border-radius:18px;background:var(--card-solid);border:1px solid var(--rule);color:inherit;font:inherit}
  .pal img{width:84px;height:100px;object-fit:contain;border-radius:12px}
  .pal b{font-family:var(--display);font-weight:500;font-size:1.05rem}
  .pal.on{border:2.5px solid var(--accent);box-shadow:0 4px 0 var(--accent-soft)}
  .hint{display:flex;gap:10px;align-items:center;padding:12px 14px;border-radius:14px;background:color-mix(in srgb,var(--mark) 10%,var(--card-solid));font-size:.88rem;line-height:1.5}
  .chips{display:flex;gap:8px;flex-wrap:wrap}
  .chip{min-height:40px;padding:0 14px;border-radius:999px;border:1px solid var(--rule);background:var(--card-solid);color:var(--ink);font:inherit;font-size:.9rem}
  .chip[aria-pressed="true"],.chip[aria-checked="true"],.chip.on{border-color:var(--accent);background:var(--accent-soft);font-weight:700}
  label.chip.custom{display:inline-flex;flex-direction:row;flex-wrap:nowrap;align-items:center;gap:6px;cursor:text}
  label.chip.custom input{flex:none;width:2.1em;min-width:0;min-height:0;height:auto;margin:0;border:0;border-radius:0;border-bottom:1.5px solid var(--accent);background:none;box-shadow:none;color:var(--ink);font:inherit;font-weight:700;text-align:center;padding:2px 0}
  .chip.custom input:focus{outline:none}
  .lab{font-size:.9rem;margin-bottom:-6px}
  .days{display:flex;justify-content:space-between;gap:4px}
  .days button{width:42px;height:42px;border-radius:50%;border:1px solid var(--rule);background:var(--card-solid);color:var(--ink-soft);font:inherit;font-weight:700}
  .days button.on{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}
  .how{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:12px}
  .how li{display:flex;gap:14px;align-items:center;padding:14px;border-radius:18px;background:var(--card-solid);border:1px solid var(--rule)}
  .how b{display:block;font-family:var(--display);font-weight:500;font-size:1.05rem}
  .how small{display:block;color:var(--ink-soft);font-size:.86rem;line-height:1.45}
  .ic{flex:none;width:56px;height:56px;border-radius:16px;display:flex;align-items:center;justify-content:center;font-size:1.6rem}
  .ic.t{background:var(--accent-soft)}
  .ic.p{background:color-mix(in srgb,var(--mark) 15%,var(--card-solid));color:var(--mark)}
  .ic.n{background:color-mix(in srgb,#f0a35e 18%,var(--card-solid))}
  .ready{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;text-align:center}
  .ready img{width:200px;height:200px;object-fit:contain;border-radius:28px;box-shadow:0 10px 28px rgba(44,43,54,.12)}
  .ready p{margin:0;line-height:1.6}
  .stylePick{display:grid;gap:8px}
  .stylePick p{margin:0}
  .stylePick .seg button{min-height:42px}
  .lnk2.back{align-self:flex-start}
  .btn.big.ghost{min-height:52px;border-radius:999px;background:var(--card-solid);border:1.5px solid var(--rule);color:var(--ink);font-weight:700;font-size:1rem;box-shadow:none}
  .btn.sm.go{min-height:36px;padding:0 14px;font-size:.9rem;background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}
  .btn.quiet{background:var(--card-solid);border-color:var(--rule)}
  .syncCard{padding:14px 12px;border-radius:16px;background:var(--card-solid);border:1px solid var(--rule);display:flex;flex-direction:column;gap:10px}
  .syncCard.list{gap:0;overflow:hidden}
  .syncLab{margin:0 0 6px;font-size:.72rem;font-weight:800;letter-spacing:.12em;color:var(--ink-soft)}
  .syncPeer{display:flex;align-items:center;gap:10px;min-height:52px;border-top:1px solid var(--rule);padding:4px 0}
  .syncPeer:first-of-type{border-top:0}
  .syncName{flex:1;font-size:.95rem;font-weight:700}
  .syncRow{display:flex;gap:8px}
  .syncRow .btn{flex:1}
  .edge{border:1px solid var(--rule)}
  .syncCard.empty p{margin:0;font-size:.9rem;line-height:1.55}
  .syncMsg{margin:0;font-size:.9rem}
  .syncWrap{margin:0 -4px}
  .syncWrap :global(.fsync h3:first-child){margin-top:0}
</style>
