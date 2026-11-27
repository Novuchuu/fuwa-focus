/**
 * Companions that ship with the app: the character who keeps you company. Ones people make in the app
 * live in mine.svelte.ts, which also wraps these functions so both kinds work everywhere.
 *
 * Every companion is a pack: one file in src/lib/companions/ plus one folder of images in
 * static/mascot/<id>/. Packs are picked up automatically, so adding one never means editing this file.
 * COMPANIONS.md in the app folder walks through making a pack; `npm run new-companion` starts one for you
 * and `npm test` tells you what is still missing. The shape of a pack is in pack.ts.
 */
import type { Timbre } from './audio';
import { EXTRA_LINES, type FullScript, type Script } from './lines';

import { type Companion, type Outfit } from './pack';
export { FACES, POSES, type Companion, type Outfit } from './pack';

const found = import.meta.glob<{ default: Companion }>('./companions/*.ts', { eager: true });
export const COMPANIONS: Companion[] = Object.values(found)
  .map((m) => m.default)
  .sort((a, b) => (a.order ?? 1000) - (b.order ?? 1000) || a.name.localeCompare(b.name));

/** One entry in Personalize: a companion, or one of their outfits (`base` names the companion). */
export interface Look extends Outfit {
  base?: string;
}
export const LOOKS: Look[] = COMPANIONS.flatMap((c) => [
  { id: c.id, name: c.name, desc: c.desc },
  ...(c.outfits ?? []).map((o) => ({ ...o, base: c.id }))
]);

/** The companion that comes with the app; anything unknown falls back to them. */
const first = COMPANIONS.find((c) => c.id === 'default') ?? COMPANIONS[0];
const known = new Set(LOOKS.map((l) => l.id));

/** The companion behind a look: itself, or the one wearing the outfit. */
export function companionOf(look: string): Companion {
  const l = LOOKS.find((x) => x.id === look);
  return COMPANIONS.find((c) => c.id === (l?.base ?? l?.id)) ?? first;
}

/** One of the four faces. Outfits have their own. */
export const faceSrc = (look: string, mood: string): string => `/mascot/${known.has(look) ? look : first.id}/${mood}.webp`;

/** A pose: cheer, reading or full. Outfits borrow these from their companion. */
export const poseSrc = (look: string, pose: string): string => `/mascot/${companionOf(look).id}/${pose}.webp`;

export const soundOf = (look: string): Timbre => companionOf(look).sound;
export const scriptOf = (look: string): Script => companionOf(look).lines;

/** Every moment's words, the later moments included (from the pack, else the shared defaults). */
export const fullScriptOf = (look: string): FullScript => ({ ...EXTRA_LINES, ...companionOf(look).lines });

/** Whether a look is one that ships with the app. */
export const isBuiltIn = (look: string): boolean => known.has(look);
