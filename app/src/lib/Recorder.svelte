<script lang="ts">
  import { backStep } from './back.svelte';
  /*
   * Record a voice clip with the microphone. Any length; the clip's length is shown. The recording stays on this
   * device. The first time, the phone (or the PC) asks to use the microphone.
   */
  import { onDestroy } from 'svelte';

  let { label, onuse, oncancel }: { label: string; onuse: (b: Blob, secs: number) => void; oncancel: () => void } = $props();
  /* The phone's back gesture closes it (back.svelte.ts). */
  backStep(() => true, () => oncancel());

  let phase = $state<'idle' | 'recording' | 'done'>('idle');
  let err = $state('');
  let secs = $state(0);
  let url = $state('');
  let blob: Blob | null = null;
  let levels = $state<number[]>([]);

  let rec: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  let ctx: AudioContext | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  let player: HTMLAudioElement | null = null;

  function stopAll() {
    clearInterval(timer);
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    ctx?.close().catch(() => {});
    ctx = null;
  }
  onDestroy(() => {
    if (rec?.state === 'recording') rec.stop();
    stopAll();
    player?.pause();
    if (url) URL.revokeObjectURL(url);
  });

  async function start() {
    err = '';
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      err = "This device can't record here. Choose a sound file instead.";
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      err = 'The microphone is off for Fuwa Focus. Allow it in your settings, or choose a file instead.';
      return;
    }
    const chunks: Blob[] = [];
    rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      stopAll();
      blob = new Blob(chunks, { type: rec?.mimeType || 'audio/webm' });
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(blob);
      phase = 'done';
    };
    /* A simple level meter, so it's clear the microphone is hearing something. */
    try {
      ctx = new AudioContext();
      const an = ctx.createAnalyser();
      an.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.fftSize);
      levels = [];
      const began = Date.now();
      timer = setInterval(() => {
        an.getByteTimeDomainData(buf);
        let peak = 0;
        for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
        levels = [...levels.slice(-39), Math.min(1, peak / 64)];
        secs = Math.round((Date.now() - began) / 100) / 10;
      }, 100);
    } catch {
      /* no meter; recording still works */
    }
    rec.start();
    phase = 'recording';
  }
  function stop() {
    if (rec?.state === 'recording') rec.stop();
  }
  function play() {
    if (!url) return;
    player?.pause();
    player = new Audio(url);
    player.play().catch(() => {});
  }
  const time = (n: number) => Math.floor(n / 60) + ':' + String(Math.floor(n % 60)).padStart(2, '0');
</script>

<div class="sheetBack" role="presentation" onclick={oncancel}></div>
<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="recTitle" tabindex="-1" onkeydown={(e) => e.key === 'Escape' && oncancel()}>
  <div class="grip" aria-hidden="true"></div>
  <h2 id="recTitle">Record: {label}</h2>
  <p class="sub">Short ones sound best.</p>
  <div class="meter" aria-hidden="true">
    {#each levels as l, i (i)}<i style="height:{6 + l * 50}px"></i>{/each}
  </div>
  <div class="recRow">
    <button class="btn round big" type="button" aria-label="Play the recording" disabled={phase !== 'done'} onclick={play}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
    </button>
    <div class="recMain">
      {#if phase === 'recording'}
        <button class="recBtn on" type="button" aria-label="Stop recording" onclick={stop}><span class="sq"></span></button>
      {:else}
        <button class="recBtn" type="button" aria-label={phase === 'done' ? 'Record again' : 'Start recording'} onclick={start}><span class="dot"></span></button>
      {/if}
      <span class="sub" aria-live="polite">{phase === 'recording' ? 'Recording… ' + time(secs) : phase === 'done' ? time(secs) + ' long' : 'Tap to record'}</span>
    </div>
    <span class="recSpacer"></span>
  </div>
  {#if err}<p class="sub msg" role="alert">{err}</p>{/if}
  <p class="sub center">Recordings stay on this device.</p>
  <div class="row">
    <button class="btn go" type="button" disabled={phase !== 'done'} onclick={() => blob && onuse(blob, secs)}>Use this clip</button>
    <button class="btn" type="button" onclick={oncancel}>Cancel</button>
  </div>
</div>
