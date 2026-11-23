<script lang="ts">
  /*
   * Try a companion before saving: step through every moment and see the picture, the line (with the fill-in
   * words filled) and hear the sound. Nothing is counted. It shows the maker's current, unsaved choices.
   */
  import { S } from './store.svelte';
  import { fill, type AnyMoment, type FullScript } from './lines';
  import { DEFAULT_PIC, MOMENT_PHRASE, type Slot } from './mine.svelte';
  import { MOMENT_LABELS, KIND_LABELS, pitchLabel, SLOT_LABELS, VOICE_LABELS } from './labels';
  import { playClip, playPhrase, stopClip, wake, type Timbre } from './audio';
  import { onDestroy } from 'svelte';

  let {
    name,
    picOf,
    lines,
    moments,
    timbre,
    clips,
    ondone
  }: {
    name: string;
    picOf: (s: Slot) => string;
    lines: FullScript;
    moments: Partial<Record<string, { pic?: string; sound?: string }>>;
    timbre: Timbre;
    clips: Partial<Record<string, string>>;
    ondone: () => void;
  } = $props();

  const SHORT: Partial<Record<AnyMoment, string>> = { waitFlip: 'Phone down', softUp: 'Phone lifted', firstToday: 'First today', weekGoal: 'Weekly goal', focus: 'Focusing', break: 'Break', ready: 'Ready' };
  const label = (m: AnyMoment) => SHORT[m] ?? MOMENT_LABELS.find(([k]) => k === m)?.[1] ?? m;
  const order: AnyMoment[] = ['ready', 'firstToday', 'focus', 'paused', 'done', 'break', 'longBreak', 'back', 'weekGoal', 'lateNight', 'waitFlip', 'softUp'];

  let at = $state(0);
  let turn = $state(0);
  const m = $derived(order[at]);
  const habits = S.habits.map((h) => h.name);
  let habit = $state(habits[0] ?? '');
  const slot = $derived((moments[m]?.pic as Slot | undefined) ?? DEFAULT_PIC[m]);
  const text = $derived(fill(lines[m][turn % Math.max(1, lines[m].length)] ?? '', { habit, minutes: 25, you: S.you, today: 50 }));

  /* What plays here: a chosen sound, else this moment's own clip or notes, else nothing. */
  const sound = $derived.by((): { clip?: string; notes?: boolean; label: string } => {
    const choice = moments[m]?.sound;
    const phrase = MOMENT_PHRASE[m];
    if (choice === 'silent' || (!choice && !phrase)) return { label: 'Silent at this moment' };
    const key = choice && choice !== 'notes' ? choice : !choice ? phrase : undefined;
    if (key && clips[key]) return { clip: clips[key], label: 'Voice clip: ' + (VOICE_LABELS.find(([p]) => p === key)?.[1] ?? key) };
    return { notes: true, label: 'Their notes (' + (KIND_LABELS[timbre.kind] ?? timbre.kind) + ', ' + pitchLabel(timbre.base) + ')' };
  });

  function play() {
    wake();
    if (sound.clip) playClip(sound.clip, 0, (S.sound.voiceVol ?? 80) / 100);
    else if (sound.notes) playPhrase(timbre, MOMENT_PHRASE[m] ?? 'hello', 0, (S.sound.voiceVol ?? 80) / 100);
  }
  function go(i: number) {
    at = (i + order.length) % order.length;
    turn = 0;
    play();
  }
  onDestroy(stopClip);
</script>

<div class="tryIt">
  <div class="makerHead">
    <button class="btn sm" type="button" onclick={ondone}>Done</button>
    <h2>Try {name || 'your companion'}</h2>
  </div>

  <div class="stage2">
    <span class="chipOn">{label(m)}</span>
    <img src={picOf(slot)} alt="" width="150" height="150" />
    <p class="line" aria-live="polite">"{text}"</p>
    <p class="sub soundInfo">{sound.label} · {SLOT_LABELS[slot]} picture</p>
    <div class="row center">
      <button class="btn round big" type="button" aria-label="Previous moment" onclick={() => go(at - 1)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg></button>
      <button class="btn go" type="button" onclick={() => ((turn += 1), play())}>Play again</button>
      <button class="btn round big" type="button" aria-label="Next moment" onclick={() => go(at + 1)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg></button>
    </div>
  </div>

  <div class="chips2" role="group" aria-label="Moments">
    {#each order as k, i (k)}
      <button class="btn sm" type="button" aria-pressed={i === at} onclick={() => go(i)}>{label(k)}</button>
    {/each}
  </div>

  {#if habits.length}
    <label class="f inline tryHabit" for="tryHabit">Pretend I'm focusing on
      <select id="tryHabit" bind:value={habit}>
        {#each habits as h (h)}<option value={h}>{h}</option>{/each}
        <option value="">Misc</option>
      </select>
    </label>
  {/if}
  <p class="sub">Nothing is counted here. It only shows what {name || 'they'} would say and do.</p>
</div>
