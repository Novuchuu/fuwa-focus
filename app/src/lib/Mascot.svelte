<script lang="ts">
  import { S } from './store.svelte';
  import { T, total, blocked } from './timer.svelte';
  import { clock } from './clock.svelte';
  import { SLOTS, activeLook, fillNow, linesOf, orderOf, pic, slotFor, speakMoment, MOMENT_PHRASE, type Slot } from './mine.svelte';
  import type { AnyMoment } from './lines';

  /*
   * The companion on the Timer screen: whoever keeps you company right now (the habit's own companion while that
   * habit is picked, else your usual one), the picture for this moment and what they say. Lines take turns or are
   * picked at random (Advanced, per companion), and {habit}, {minutes}, {you} and {today} are filled in.
   */
  const look = $derived(activeLook());

  const line: AnyMoment = $derived.by(() => {
    const up = blocked();
    if (T.running && up && !T.began) return 'waitFlip';
    if (T.running && up) return 'softUp';
    if (T.mood === 'done') return T.done.week ? 'weekGoal' : 'done';
    if (T.running && T.mode === 'focus') return 'focus';
    if (T.running) return T.mode === 'long' ? 'longBreak' : 'break';
    if (T.mood === 'back') return 'back';
    if (T.left < total()) return 'paused';
    const hour = new Date().getHours();
    if (hour >= 22 || hour < 4) return 'lateNight';
    if (!(S.log[clock.day]?.n ?? 0)) return 'firstToday';
    return 'ready';
  });

  /* Each time a moment comes round again, move on to its next phrase (or pick one, if they pick at random). */
  const turns: Partial<Record<AnyMoment, number>> = {};
  let pick = $state(0);
  $effect(() => {
    const m = line;
    const n = Math.max(1, linesOf(look)[m].length);
    const next = orderOf(look) === 'random' ? Math.floor(Math.random() * n) : ((turns[m] ?? -1) + 1) % n;
    turns[m] = next;
    pick = next;
  });
  const minutes = $derived(T.mood === 'done' ? T.done.mins : Math.round(total() / 60));
  const text = $derived.by(() => {
    const all = linesOf(look)[line];
    return fillNow(all[pick % all.length] ?? '', minutes);
  });
  const shown = $derived(slotFor(look, line));

  /*
   * Moments without a sound of their own (a break starting, pausing...) are silent unless one was chosen for this
   * companion in Advanced. The timer plays the others. "Quiet while focusing" keeps the middle of a session silent.
   */
  let last: string | null = null;
  $effect(() => {
    const key = look + ':' + line;
    const first = last === null;
    if (key === last) return;
    last = key;
    if (first || MOMENT_PHRASE[line] || !S.sound.voice) return;
    if (S.sound.quiet && T.running && T.mode === 'focus') return;
    speakMoment(look, line);
  });

  /* Every picture stays loaded and only the current one is shown, so changing moment never flickers. */
  const all: Slot[] = SLOTS.filter((s) => s !== 'full');
</script>

<div class="buddy">
  {#each all as s (s)}
    <img src={pic(look, s)} alt="" width="64" height="64" hidden={shown !== s} />
  {/each}
  <p class="say" aria-live="polite">
    {text}{#if line === 'done' || line === 'weekGoal'}{' '}<b>+{T.done.earned} {T.done.earned === 1 ? 'petal' : 'petals'}</b>{#if T.done.bonus}, {T.done.bonus} of them for showing up today{/if}.{' '}{#if T.done.toGo}"{T.done.habit}": {T.done.toGo} today.{:else if T.done.habit}"{T.done.habit}" is ticked.{:else}Counted under Misc.{/if}{' '}{T.done.auto ? 'Your break has started.' : T.mode === 'focus' ? 'Ready for a break?' : 'Enjoy your break.'}{/if}
  </p>
</div>
