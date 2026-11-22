/*
 * The built-in sounds are made in the browser with the Web Audio API, so the app ships no audio files.
 * Sounds and voice clips people add themselves are files kept on the device (mine.svelte.ts); they are
 * played from a blob: address through the same volume and fades.
 * Sound can only start after a tap; wake() is called from the Start button for that reason.
 */
import { CHIMES, type ChimeId } from './sounds';

let ctx: AudioContext | null = null;
let ambient: { id: string; gain: GainNode; stop: (at: number) => void } | null = null;

function audio(): AudioContext | null {
  try {
    ctx = ctx ?? new AudioContext();
    return ctx;
  } catch {
    return null;
  }
}

export function wake(): void {
  audio()?.resume().catch(() => {});
}

export function playChime(id: ChimeId): void {
  const a = audio();
  if (!a) return;
  const t = a.currentTime;
  for (const [f, d] of CHIMES[id].notes) {
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = 'sine';
    o.frequency.value = f;
    g.gain.setValueAtTime(0, t + d);
    g.gain.linearRampToValueAtTime(0.18, t + d + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + d + 1.2);
    o.connect(g);
    g.connect(a.destination);
    o.start(t + d);
    o.stop(t + d + 1.3);
  }
}

/**
 * Build one ambient sound on any audio context and return its last node. Rain is white noise with the
 * lows and the harshest highs filtered off; the hum is brown noise (each sample drifts from the last),
 * which is naturally bass-heavy. Kept separate from playback so it can be rendered offline in tests.
 */
export function buildAmbient(a: BaseAudioContext, id: string): { src: AudioBufferSourceNode; out: AudioNode } {
  const seconds = 4;
  const buf = a.createBuffer(1, a.sampleRate * seconds, a.sampleRate);
  const data = buf.getChannelData(0);
  if (id === 'hum') {
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      data[i] = last * 3.5;
    }
  } else {
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const src = a.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const low = a.createBiquadFilter();
  low.type = 'lowpass';
  low.frequency.value = id === 'hum' ? 500 : 5200;
  src.connect(low);
  if (id === 'hum') return { src, out: low };
  const high = a.createBiquadFilter();
  high.type = 'highpass';
  high.frequency.value = 500;
  low.connect(high);
  const trim = a.createGain();
  trim.gain.value = 0.35;
  high.connect(trim);
  return { src, out: trim };
}

/**
 * volume is 0..100. Starting the sound that is already playing only updates its volume.
 * `file` is the blob: address of a sound someone added; without it the built-in sound `id` is made.
 */
export function startAmbient(id: string, volume: number, file?: string): void {
  const a = audio();
  if (!a) return;
  const level = Math.max(0, Math.min(100, volume)) / 100 * 0.6;
  if (ambient?.id === id) {
    ambient.gain.gain.setTargetAtTime(level, a.currentTime, 0.1);
    return;
  }
  stopAmbient();
  try {
    const gain = a.createGain();
    /* Fade in and out so the sound never starts or stops with a click. */
    gain.gain.setValueAtTime(0, a.currentTime);
    gain.gain.linearRampToValueAtTime(level, a.currentTime + 1.2);
    gain.connect(a.destination);
    if (file) {
      /* A media element streams the file instead of decoding it all into memory, which matters for long recordings. */
      const el = new Audio(file);
      el.loop = true;
      a.createMediaElementSource(el).connect(gain);
      el.play().catch(() => {});
      ambient = { id, gain, stop: () => setTimeout(() => { el.pause(); el.removeAttribute('src'); el.load(); }, 800) };
    } else {
      const { src, out } = buildAmbient(a, id);
      out.connect(gain);
      src.start();
      ambient = { id, gain, stop: (at) => src.stop(at) };
    }
  } catch {
    ambient = null;
  }
}

export function stopAmbient(): void {
  if (!ambient || !ctx) return;
  const { stop, gain } = ambient;
  ambient = null;
  try {
    gain.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
    stop(ctx.currentTime + 0.8);
  } catch {
    /* already stopped */
  }
}

export const ambientPlaying = (): string => ambient?.id ?? '';

/*
 * Companion sounds. Instead of spoken lines, each companion "says" a short phrase of notes in a timbre of
 * their own: a few plucks, a few flute notes, a few mews. Everything is synthesized here, so there are no
 * audio files and nothing to license.
 */

/** How one companion sounds. */
export interface Timbre {
  /** pluck: struck and fading. flute: soft and held. mew: each note swoops up and settles, like a small cat. */
  kind: 'pluck' | 'flute' | 'mew';
  /** Pitch of the phrase's home note, in Hz. */
  base: number;
  /** Seconds each note lasts, and seconds from one note's start to the next. */
  len: number;
  step: number;
}

/** The moments a companion makes a sound, each a little melody in steps of a five-note scale. */
export const PHRASES = {
  hello: [0, 2, 4],
  start: [2, 0, 2, 4],
  flip: [4, 2, 4, 2, 0],
  done: [0, 2, 3, 5],
  back: [3, 2, 0, 3]
} as const;
export type Phrase = keyof typeof PHRASES;

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16];
const hz = (base: number, degree: number): number => base * 2 ** (SCALE[degree] / 12);

/** Schedule one phrase on any audio context, starting at time t0. Returns when it ends. Kept separate from playback so tests can render it offline. */
export function buildPhrase(a: BaseAudioContext, out: AudioNode, t: Timbre, phrase: Phrase, t0: number): number {
  PHRASES[phrase].forEach((degree, i) => {
    const at = t0 + i * t.step;
    const f = hz(t.base, degree);
    const o = a.createOscillator();
    const g = a.createGain();
    if (t.kind === 'pluck') {
      o.type = 'triangle';
      o.frequency.setValueAtTime(f, at);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.2, at + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, at + t.len);
    } else if (t.kind === 'flute') {
      o.type = 'sine';
      o.frequency.setValueAtTime(f, at);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.17, at + 0.05);
      g.gain.setValueAtTime(0.17, at + t.len * 0.6);
      g.gain.linearRampToValueAtTime(0, at + t.len);
    } else {
      o.type = 'triangle';
      o.frequency.setValueAtTime(f * 0.8, at);
      o.frequency.linearRampToValueAtTime(f * 1.22, at + t.len * 0.35);
      o.frequency.linearRampToValueAtTime(f * 0.96, at + t.len);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.16, at + 0.03);
      g.gain.setValueAtTime(0.16, at + t.len * 0.5);
      g.gain.linearRampToValueAtTime(0, at + t.len);
    }
    o.connect(g);
    g.connect(out);
    o.start(at);
    o.stop(at + t.len + 0.02);
  });
  return t0 + (PHRASES[phrase].length - 1) * t.step + t.len;
}

/** Play a companion's phrase, optionally a moment from now (so it follows the chime), at a volume from 0 to 1. */
export function playPhrase(t: Timbre, phrase: Phrase, delay = 0, volume = 1): boolean {
  const a = audio();
  if (!a) return false;
  try {
    const g = a.createGain();
    g.gain.value = Math.max(0, Math.min(1, volume));
    g.connect(a.destination);
    buildPhrase(a, g, t, phrase, a.currentTime + delay);
    return true;
  } catch {
    return false;
  }
}

/** Play a voice clip someone added (a blob: address), optionally a moment from now. Only one clip plays at a time. */
let clip: HTMLAudioElement | null = null;
export function playClip(file: string, delay = 0, volume = 1): boolean {
  try {
    clip?.pause();
    const el = new Audio(file);
    el.volume = Math.max(0, Math.min(1, volume));
    clip = el;
    setTimeout(() => {
      if (clip === el) el.play().catch(() => {});
    }, delay * 1000);
    return true;
  } catch {
    return false;
  }
}

/** Stop a voice clip that is playing (used when previews close). */
export function stopClip(): void {
  clip?.pause();
  clip = null;
}
