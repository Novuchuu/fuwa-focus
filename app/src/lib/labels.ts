/*
 * What each picture, moment and voice clip is called on screen. Shared by the companion maker, the
 * "see everything" list and the screen for opening a shared companion, so the words match everywhere.
 */
import type { AnyMoment } from './lines';
import type { Phrase } from './audio';
import type { Slot } from './mine.svelte';

export const SLOT_LABELS: Record<Slot, string> = {
  open: 'Main',
  calm: 'Focusing',
  joy: 'Happy',
  oh: 'Surprised',
  cheer: 'Celebrating',
  reading: 'Reading',
  full: 'Full picture'
};

/** In the order a session goes. The two flip-to-focus moments come last. */
export const MOMENT_LABELS: [AnyMoment, string][] = [
  ['ready', 'Ready to start'],
  ['focus', 'While you focus'],
  ['paused', 'Paused'],
  ['done', 'Session done'],
  ['break', 'On a break'],
  ['back', 'Break over'],
  ['firstToday', 'First session today'],
  ['longBreak', 'Long break'],
  ['weekGoal', 'Weekly goal reached'],
  ['lateNight', 'Late at night'],
  ['waitFlip', 'Waiting for the phone to go face down'],
  ['softUp', 'Phone picked up mid-session']
];

/** The moments added later, marked "New" in the maker for now. */
export const NEW_MOMENTS = new Set(['firstToday', 'longBreak', 'weekGoal', 'lateNight']);

/** Sound choices in Advanced, besides a voice clip. */
export const SOUND_LABELS: Record<string, string> = { notes: 'Their notes', silent: 'Silent' };

export const VOICE_LABELS: [Phrase, string][] = [
  ['hello', 'When chosen'],
  ['start', 'Session starts'],
  ['done', 'Session done'],
  ['back', 'Break over'],
  ['flip', 'Waiting for the phone']
];

export const KIND_LABELS: Record<string, string> = { pluck: 'plucked', flute: 'flute', mew: 'mew' };
export const pitchLabel = (base: number): string => (base < 420 ? 'low' : base < 650 ? 'middle' : 'high');
