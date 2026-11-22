/*
 * App icons someone can pick (Android). Each is packed into the app as its own launcher entry
 * (an <activity-alias> in AndroidManifest.xml named ".Icon_<id with - as _>", with
 * res/mipmap-(density)/fuwa_icon_<id>.png); IconSwitcher.kt turns the chosen one on and the rest off.
 * Android can only switch between icons packed in when the app was built, so these are the built-in
 * companions only. The flower (no character) will be added here and become the default.
 */
export interface AppIcon {
  /** "<companion>-<face>". */
  id: string;
  companion: string;
  name: string;
  face: 'open' | 'calm' | 'joy' | 'oh';
  /** The tile colour behind the face. */
  bg: string;
}

const FACES = [
  ['open', 'Hello'],
  ['calm', 'Calm'],
  ['joy', 'Happy'],
  ['oh', 'Oh!']
] as const;
const WHO = [
  ['default', 'Hana', '#dcebe3'],
  ['aoi', 'Aoi', '#e1e6f4'],
  ['mochi', 'Mochi', '#fbf0d9']
] as const;

export const ICONS: AppIcon[] = WHO.flatMap(([companion, name, bg]) =>
  FACES.map(([face]) => ({ id: `${companion}-${face}`, companion, name, face, bg }))
);
export const FACE_NAMES: Record<AppIcon['face'], string> = Object.fromEntries(FACES) as Record<AppIcon['face'], string>;
export const ICON_COMPANIONS = WHO.map(([id, name, bg]) => ({ id, name, bg }));
