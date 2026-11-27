/*
 * The shape of a companion pack. Pack files in companions/ import from here; looks.ts gathers them up.
 */
import type { Timbre } from './audio';
import type { ExtraMoment, Script } from './lines';

/** The four faces shown on the timer screen. */
export const FACES = ['open', 'calm', 'joy', 'oh'] as const;
/** cheer: shown when a session ends. reading: Habits and Settings. full: the welcome screen. */
export const POSES = ['cheer', 'reading', 'full'] as const;

/** A change of clothes for a companion: four faces of its own, in static/mascot/<outfit id>/. */
export interface Outfit {
  id: string;
  name: string;
  desc: string;
}

/** What a pack file exports. */
export interface Companion {
  /** Also the name of the image folder. Lowercase letters, digits and dashes. Never change it after release: people's choice is saved under it. */
  id: string;
  name: string;
  desc: string;
  /** Position in Personalize; lower comes first. Leave it out to be listed after the others, by name. */
  order?: number;
  /** The sound they make. See audio.ts for the kinds of timbre. */
  sound: Timbre;
  /** What they say: three phrases for each moment. See lines.ts. The later moments (EXTRA_MOMENTS) are optional. */
  lines: Script & Partial<Record<ExtraMoment, [string, string, string]>>;
  outfits?: Outfit[];
}

/** Used by pack files so mistakes are caught as you type. */
export const definePack = (c: Companion): Companion => c;
