<script lang="ts">
  import { dev } from '$app/environment';
  import { S, save } from './store.svelte';
  import { T, toggle, reset, skip, untilLongBreak, setFast, pickRhythm, pickTimer, addTimer, deleteTimer, saveRecall, total, shown, countsUp, finishNow, startBreak, setPlain, startCountUp } from './timer.svelte';
  import { STYLES } from './styles';
  import { minutesOn } from './habits';
  import { clock as calendar } from './clock.svelte';
  import { clockText } from './dates';
  import Bouquet from './Bouquet.svelte';
  import Mascot from './Mascot.svelte';
  import NowPlaying from './NowPlaying.svelte';
  import DurationRibbon from './DurationRibbon.svelte';
  import { pose, activeLook, dropNoteFiles } from './mine.svelte';
  import NoteComposer from './NoteComposer.svelte';
  import NoteFull from './NoteFull.svelte';
  import type { NoteMedia } from './types';

  const MODES = { focus: { k: '集中', l: 'Focus' }, short: { k: '休憩', l: 'Short break' }, long: { k: '休息', l: 'Long break' } };

  const clock = $derived(clockText(shown()));
  /* How much of this stretch is done (0 to 1), for the paper slip's strip. Counting up has no end, so no strip. */
  const doneShare = $derived(countsUp() ? 0 : Math.max(0, Math.min(1, 1 - T.left / Math.max(1, total()))));
  const pomodoro = $derived(S.style === 'pomodoro');
  const modeLabel = $derived(T.mode !== 'focus' && !pomodoro ? 'Break' : MODES[T.mode].l);
  /* Outside Pomodoro: a session is "under way" from the first counted second until it is finished or reset. */
  const underWay = $derived(T.mode === 'focus' && (T.running || T.began));

  /* Habit length: one line saying where the session's length comes from. */
  const habitHint = $derived.by(() => {
    void calendar.day;
    const h = S.habits.find((x) => x.id === S.link);
    if (!h) return 'Pick a habit above and the timer takes its minutes. Until then it uses your timer length, ' + S.plain + ' min.';
    if (h.mins <= 0) return '"' + h.name + '" has no minutes set, so this uses your timer length, ' + S.plain + ' min. Add minutes under Habits, Edit.';
    const left = h.mins - minutesOn(h, calendar.day);
    return left > 0
      ? '"' + h.name + '" asks for ' + h.mins + ' min a day. ' + (left === h.mins ? 'One session covers it.' : left + ' min to go today.')
      : '"' + h.name + '" is done for today. This one is a bonus ' + h.mins + ' min.';
  });
  /* The line above the style's controls; a style with nothing to say shows none. */
  const styleHint = $derived(S.style === 'habit' ? habitHint : (STYLES.find((x) => x.id === S.style)?.hint ?? ''));
  const toLong = $derived.by(() => (void calendar.day, void S.count, untilLongBreak()));
  /* Pomodoro: where you are in the round of four (P1 on the design canvas). */
  const doneInRound = $derived(T.mode === 'long' ? 4 : 4 - toLong);
  const roundText = $derived(
    T.mode === 'long'
      ? 'Long break · a full round done'
      : T.mode === 'short'
        ? `Break · focus ${doneInRound + 1} of 4 next`
        : `Focus ${doneInRound + 1} of 4 · then a ${toLong === 1 ? S.dur.long + '-min long' : S.dur.short + '-min'} break`
  );
  const log = $derived(S.log[calendar.day] ?? { min: 0, n: 0 });

  let tName = $state('');
  let tFocus = $state(40);
  let tShort = $state(8);
  let tLong = $state(20);
  let recall = $state('');
  let recallMedia = $state<NoteMedia[]>([]);
  /** The session note opened in the full editor (⤢). */
  let recallFull = $state(false);

  /* Reset and Skip throw the current session away, so once a minute is on the clock they ask first. */
  let ask = $state<'' | 'reset' | 'skip'>('');
  const spent = $derived(Math.floor((total() - T.left) / 60));
  function leave(how: 'reset' | 'skip') {
    if (T.mode === 'focus' && T.began && spent >= 1) ask = how;
    else if (how === 'reset') reset();
    else skip();
  }
  function confirmLeave() {
    const how = ask;
    ask = '';
    if (how === 'reset') reset();
    else if (how === 'skip') skip();
  }
  $effect(() => {
    void T.mode;
    ask = '';
  });

  function submitTimer(e: SubmitEvent) {
    e.preventDefault();
    addTimer(tName, tFocus, tShort, tLong);
    tName = '';
  }
  function submitRecall(e: SubmitEvent) {
    e.preventDefault();
    sendRecall();
  }
  function sendRecall() {
    if (!recall.trim() && !recallMedia.length) return;
    saveRecall(recall, recallMedia);
    recall = '';
    recallMedia = [];
    recallFull = false;
  }
  function skipRecall() {
    dropNoteFiles(recallMedia);
    T.recallOpen = false;
    recall = '';
    recallMedia = [];
    recallFull = false;
  }
</script>

<section class="panel" id="p-timer" aria-label="Timer">
  {#if S.face === 'flowers'}
  <div class="stage">
    <Bouquet />
    <div class="ticket">
      <span class="dots">•••</span>
      <span class="kanji">{MODES[T.mode].k}</span>
      <span class="time" role="timer">{clock}</span>
      <span class="modeLabel">{modeLabel}</span>
      <span class="dots">•••</span>
    </div>
  </div>
  {:else if S.face === 'calendar'}
  <!-- A desk flip calendar: rings on top, the mode on the coloured band, the minutes as the big date. -->
  <div class="slipStage">
    <div class="flipCal">
      <span class="fcRings" aria-hidden="true"><i></i><i></i></span>
      <span class="fcBand">{MODES[T.mode].k}<small>{modeLabel}</small></span>
      <span class="fcPage" role="timer"><b>{clock.split(':')[0]}</b><span>:{clock.split(':')[1] ?? '00'}</span>{#if !countsUp()}<span class="slipBar" aria-hidden="true"><i style="width:{doneShare * 100}%"></i></span>{/if}</span>
      <span class="fcUnder" aria-hidden="true"></span>
    </div>
  </div>
  {:else if S.face === 'ribbon'}
  <!-- A bookmark ribbon: the mode down the ribbon, the time below it, filling from the top as it goes. -->
  <div class="slipStage">
    <div class="fRib">
      {#if !countsUp()}<span class="fRibFill" aria-hidden="true" style="height:{doneShare * 100}%"></span>{/if}
      <span class="fRibK">{MODES[T.mode].k}</span>
      <span class="fRibTime" role="timer">{clock}</span>
      <span class="modeLabel">{modeLabel}</span>
    </div>
  </div>
  {:else}
  <!-- The paper slip: the mode as a little stamp, the time, and a strip along the bottom that fills as it goes. -->
  <div class="slipStage">
    <div class="slip">
      <span class="stamp" aria-hidden="true">{MODES[T.mode].k[0]}<br />{MODES[T.mode].k[1]}</span>
      <span class="slipText">
        <span class="slipTime" role="timer">{clock}</span>
        <span class="modeLabel">{modeLabel}</span>
      </span>
      {#if !countsUp()}<span class="slipBar" aria-hidden="true"><i style="width:{doneShare * 100}%"></i></span>{/if}
    </div>
  </div>
  {/if}
  {#if pomodoro}
    <div class="round" role="img" aria-label={roundText}>
      <div class="roundDots" aria-hidden="true">
        {#each [0, 1, 2, 3] as i (i)}
          <i class:done={i < doneInRound} class:now={T.mode === 'focus' && i === doneInRound}></i>
        {/each}
        <span class="cup" class:now={T.mode === 'long'}>☕</span>
      </div>
      <span class="sub">{roundText}</span>
    </div>
  {/if}

  <Mascot />
  <NowPlaying />

  {#if T.recallOpen && recallFull}
    <NoteFull bind:text={recall} bind:media={recallMedia} title="Session note" meta={(T.recallFor || 'Misc') + (T.recallMin ? ' · ' + T.recallMin + ' min' : '')} canSave={!!recall.trim() || !!recallMedia.length} onsave={sendRecall} onshrink={() => (recallFull = false)} />
  {/if}
  {#if T.recallOpen}
    <form class="recall" onsubmit={submitRecall}>
      <div class="cheer">
        <img src={pose(activeLook(), 'cheer')} alt="" width="72" height="72" />
        <span class="lead"><strong>Session complete!</strong> Anything to remember?</span>
      </div>
      <NoteComposer bind:text={recall} bind:media={recallMedia} label="Session note" compact onexpand={() => (recallFull = true)} />
      <div class="row">
        <button class="btn sm primary" type="submit" disabled={!recall.trim() && !recallMedia.length}>Save note</button>
        <button class="btn sm" type="button" onclick={skipRecall}>Skip</button>
      </div>
    </form>
  {/if}

  <div class="controls">
    <label class="f" for="link"><span class="vh">This session I'll be focusing on</span>
      <select id="link" bind:value={S.link} onchange={save}>
        <option value="">Misc (nothing in particular)</option>
        {#each S.habits.filter((h) => !h.arch || h.id === S.link) as h (h.id)}<option value={h.id}>{h.name}</option>{/each}
      </select>
    </label>

    {#if !pomodoro}
      <div class="styleBox">
        {#if styleHint}<p class="sub">{styleHint}</p>{/if}
        {#if S.style === 'timer' && T.up && T.mode === 'focus'}
          <p class="upNow"><span aria-hidden="true">↑</span> Counting up. Press Finish when you're done.</p>
        {:else if S.style === 'timer'}
          <DurationRibbon value={S.plain} disabled={underWay} onpick={setPlain} />
        {/if}
      </div>
    {:else}
    <div class="seg" role="group" aria-label="Rhythm">
      <button aria-pressed={S.rhythm === 'classic'} onclick={() => pickRhythm('classic')}>25 / 5 classic</button>
      <button aria-pressed={S.rhythm === 'gentle'} onclick={() => pickRhythm('gentle')}>12 / 3 gentle</button>
      <button aria-pressed={S.rhythm === 'custom'} onclick={() => pickRhythm('custom')}>Custom</button>
    </div>

    {#if S.rhythm === 'custom'}
      <div class="custom">
        <p class="sub">Your timers</p>
        <div id="timerList">
          {#each S.timers as t (t.id)}
            <div class="tRow">
              <button class="btn pick" type="button" aria-pressed={t.id === S.timerId} onclick={() => pickTimer(t)}>
                <span>{t.name}</span><span>{t.f} / {t.s} / {t.l}</span>
              </button>
              <button class="x" type="button" aria-label="Delete timer {t.name}" onclick={() => deleteTimer(t.id)}>×</button>
            </div>
          {:else}
            <p class="sub">No saved timers yet. Make one below.</p>
          {/each}
        </div>
        <form class="row" onsubmit={submitTimer}>
          <label class="f" for="tName" style="flex:1 1 100%">New timer name<input type="text" id="tName" maxlength="24" placeholder="e.g. Deep work" bind:value={tName} /></label>
          <label class="f" for="tFocus">Focus (min)<input type="number" id="tFocus" min="1" max="180" bind:value={tFocus} /></label>
          <label class="f" for="tShort">Short break<input type="number" id="tShort" min="1" max="60" bind:value={tShort} /></label>
          <label class="f" for="tLong">Long break<input type="number" id="tLong" min="1" max="90" bind:value={tLong} /></label>
          <button class="btn" type="submit" style="flex:1 1 100%">Save timer</button>
        </form>
      </div>
    {/if}
    {/if}

    {#if dev}
      <div class="flipSim">
        <span class="sub">Dev only</span>
        <label class="c" for="fast"><input type="checkbox" id="fast" checked={T.fast} onchange={(e) => setFast(e.currentTarget.checked)} /> 1 min per second</label>
        {#if S.flip}
          <button class="btn sm" onclick={() => (T.faceDown = !T.faceDown)}>{T.faceDown ? 'Pick phone up' : 'Turn phone face down'}</button>
        {/if}
      </div>
    {/if}

    <!-- Pinned to the bottom of the screen on a phone, where the thumb is. -->
    <div class="actions">
      {#if ask}
        <div class="undo ask">
          <span>{ask === 'reset' ? 'Reset this session?' : 'Skip to the break?'} The {spent} min so far won't be counted.</span>
          <button class="btn sm del" type="button" onclick={confirmLeave}>{ask === 'reset' ? 'Reset' : 'Skip'}</button>
          <button class="btn sm" type="button" onclick={() => (ask = '')}>Keep going</button>
        </div>
      {/if}
      <p class="sub today">Today: {log.min} min focused, {log.n} {log.n === 1 ? 'session' : 'sessions'}</p>
      {#if S.style === 'timer' && T.mode === 'focus' && !underWay}
        <!-- Simple timer, nothing under way: start the set length, or count up with no end. -->
        <button class="btn go wide" onclick={toggle}>Start {S.plain} min</button>
        <div class="row">
          <button class="btn up" type="button" onclick={startCountUp}>↑ Count up</button>
          <button class="btn" id="breakBtn" onclick={startBreak}>{T.offer ? 'Take a ' + T.offer + ' min break' : 'Take a break'}</button>
        </div>
      {:else}
      <div class="row">
        <button class="btn go" onclick={toggle}>{T.running ? 'Pause' : T.left < total() ? 'Resume' : 'Start'}</button>
        {#if pomodoro}
          <button class="btn" onclick={() => leave('reset')}>Reset</button>
          <button class="btn" onclick={() => leave('skip')}>{T.mode === 'focus' ? 'Skip to break' : 'Skip break'}</button>
        {:else if T.mode !== 'focus'}
          <button class="btn" onclick={skip}>End break</button>
        {:else if underWay}
          <button class="btn" disabled={spent < 1} title={spent < 1 ? 'Counts once a minute is on the clock' : 'Stop here and count the ' + spent + ' min done'} onclick={finishNow}>Finish</button>
          <button class="btn" onclick={() => leave('reset')}>Reset</button>
        {:else}
          <button class="btn" id="breakBtn" onclick={startBreak}>{T.offer ? 'Take a ' + T.offer + ' min break' : 'Take a break'}</button>
        {/if}
      </div>
      {/if}
    </div>
  </div>
</section>

<style>
  .round{display:grid;justify-items:center;gap:6px;margin:-6px 0 2px}
  .round .sub{font-size:.85rem}
  .roundDots{display:flex;align-items:center;gap:8px}
  .roundDots i{width:12px;height:12px;border-radius:99px;background:var(--rule);transition:width .3s,background .3s}
  .roundDots i.done{background:var(--accent)}
  .roundDots i.now{width:28px;background:var(--accent);opacity:.55}
  .cup{margin-left:6px;font-size:1rem;opacity:.5;transition:opacity .3s}
  .cup.now{opacity:1}
  .upNow{margin:0;display:flex;align-items:center;gap:10px;font-size:.92rem;color:var(--ink-soft)}
  .upNow span{font-family:var(--display);font-size:1.8rem;color:var(--accent);line-height:1}
</style>
