/*
 * Companions and sounds people make in the app.
 *
 * What they are (names, lines, which pictures exist) is saved with everything else in S.mine (store.svelte.ts).
 * The files themselves (pictures, background sounds, voice clips) are too big for that, so they are kept as
 * files of their own (in the app's private folder; IndexedDB in a plain browser) under a "media key":
 *   img:<companion id>:<slot>     a picture: one of the four faces or three poses (pack.ts), as WebP
 *   voc:<companion id>:<phrase>   a voice clip for one of the moments in PHRASES (audio.ts)
 *   snd:<sound id>                a background sound
 * Every file gets a blob: address when the app starts, and the page shows or plays it from there.
 *
 * Deleting a companion or sound only removes it from S.mine, so Undo can bring it back. Files that nothing
 * points to any more are cleared the next time the app starts (tidy()).
 *
 * Files are never trusted: pictures are redrawn onto a canvas and saved as WebP (which also drops anything
 * hidden in the original file), sounds are checked by actually loading them, and sizes are capped.
 */
import { draftMediaKeys } from './drafts.svelte';
import { S, save, MINE_ID, storage, lowOnRoom } from './store.svelte';
import { canKeepFiles, listStoredFiles, readStoredFile, removeStoredFile, writeStoredFile } from './native';
import { FACES, POSES, LOOKS, companionOf, faceSrc, poseSrc, fullScriptOf, soundOf, isBuiltIn } from './looks';
import { ALL_MOMENTS, MAX_LINES, fill, type AnyMoment, type FullScript } from './lines';
import { playClip, playPhrase, type Phrase, type Timbre } from './audio';
import type { MyCompanion, MyOutfit, Note, NoteMedia } from './types';

/* ---------- the file store ---------- */

/*
 * In the app, files are kept by the native side as ordinary files in the app's private folder (fuwa_core::mine), which
 * Android won't clear when space runs low and which sits next to the saved data. A plain browser (the web
 * version, or `npm run dev`) has no such folder, so there they go in IndexedDB.
 *
 * Earlier versions of the app kept them in IndexedDB too; the first start with the file store moves them across
 * (moveOldFiles) and only clears the old copies once every one has arrived.
 */
interface FileStore {
  put(key: string, blob: Blob): Promise<void>;
  get(key: string): Promise<Blob | undefined>;
  del(key: string): Promise<void>;
  /** Every stored file: media key and size in bytes. */
  list(): Promise<{ key: string; size: number }[]>;
}

/* The web view's IndexedDB: the plain-browser store, and where earlier versions of the app kept files. */
const DB = 'fuwa-focus-media';
const STORE = 'files';
let dbp: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('no IndexedDB'));
  dbp ??= new Promise((ok, fail) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => ok(req.result);
    req.onerror = () => {
      dbp = null;
      fail(req.error);
    };
  });
  return dbp;
}

async function run<T>(mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((ok, fail) => {
    const req = act(d.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => ok(req.result);
    req.onerror = () => fail(req.error);
  });
}

const browserStore: FileStore = {
  put: async (key, blob) => {
    await run('readwrite', (s) => s.put(blob, key));
    /* Ask the browser not to clear these files when space runs low. Harmless where it is not supported. */
    navigator.storage?.persist?.().catch(() => {});
  },
  get: async (key) => {
    const b = await run<unknown>('readonly', (s) => s.get(key));
    return b instanceof Blob ? b : undefined;
  },
  del: async (key) => {
    await run('readwrite', (s) => s.delete(key));
  },
  list: async () => {
    const out: { key: string; size: number }[] = [];
    for (const k of await run<IDBValidKey[]>('readonly', (s) => s.getAllKeys())) {
      const b = await browserStore.get(String(k));
      if (b) out.push({ key: String(k), size: b.size });
    }
    return out;
  }
};

/* The app's own folder. The types come from the listing, read when the app opens. */
const kinds: Record<string, string> = {};
const appStore: FileStore = {
  put: async (key, blob) => {
    const room = await writeStoredFile(key, blob);
    kinds[key] = blob.type;
    /* The same early warning as for the saved data: shown well before a save could fail. */
    if (room !== null) {
      storage.room = room;
      if (lowOnRoom(room, 0)) storage.low = true;
    }
  },
  get: async (key) => {
    try {
      return await readStoredFile(key, kinds[key] ?? '');
    } catch {
      return undefined;
    }
  },
  del: (key) => removeStoredFile(key),
  list: async () => {
    const all = await listStoredFiles();
    for (const f of all) kinds[f.key] = f.kind;
    return all.map(({ key, size }) => ({ key, size }));
  }
};

const files = (): FileStore => (canKeepFiles() ? appStore : browserStore);

const putFile = (key: string, blob: Blob) => files().put(key, blob);
const getFile = (key: string) => files().get(key);
const delFile = (key: string) => files().del(key);

/** One stored file by media key, for sharing and backups. Undefined when it isn't there. */
export const fileOf = (key: string): Promise<Blob | undefined> => getFile(key).catch(() => undefined);

/**
 * Earlier versions kept files in IndexedDB. Copy the ones still in use into the app's folder, and clear the old
 * store only when every copy worked (anything that fails is tried again next time). Files nothing uses are
 * simply left behind with the old store.
 */
async function moveOldFiles(want: Set<string>): Promise<void> {
  if (!canKeepFiles() || typeof indexedDB === 'undefined') return;
  /* Don't create an empty old store just to look in it. */
  const names = await indexedDB.databases?.().catch(() => null);
  if (names && !names.some((d) => d.name === DB)) return;
  let old: { key: string; size: number }[];
  try {
    old = await browserStore.list();
  } catch {
    return;
  }
  const have = new Set((await appStore.list()).map((f) => f.key));
  let allMoved = true;
  for (const { key } of old) {
    if (!want.has(key) || have.has(key)) continue;
    try {
      const blob = await browserStore.get(key);
      if (blob) await appStore.put(key, blob);
    } catch {
      allMoved = false;
    }
  }
  if (!allMoved) return;
  (await db()).close();
  dbp = null;
  indexedDB.deleteDatabase(DB);
}

/* ---------- blob: addresses for the page ---------- */

/** Media key → blob: address. `ready` turns true once the files from storage have been read in. */
export const media = $state<{ urls: Record<string, string>; ready: boolean }>({ urls: {}, ready: false });

function show(key: string, blob: Blob): void {
  const old = media.urls[key];
  media.urls[key] = URL.createObjectURL(blob);
  if (old) URL.revokeObjectURL(old);
}
function forget(key: string): void {
  const old = media.urls[key];
  if (old) URL.revokeObjectURL(old);
  delete media.urls[key];
}

/** Store a file that has already been checked (prepared), and show it. Used when restoring a backup. */
export async function storeMedia(key: string, blob: Blob): Promise<void> {
  await putFile(key, blob);
  show(key, blob);
}

/** Every media key the saved data points to. */
export function wanted(withDrafts = true): Set<string> {
  /* Photos and videos in notes still being written (drafts.svelte.ts) are kept too. */
  const keys = new Set<string>(withDrafts ? draftMediaKeys() : []);
  for (const c of S.mine.companions) {
    for (const p of c.pics) keys.add(`img:${c.id}:${p}`);
    for (const v of c.voice) keys.add(`voc:${c.id}:${v}`);
    for (const o of c.outfits) for (const p of o.pics) keys.add(`img:${o.id}:${p}`);
  }
  for (const x of S.mine.sounds) keys.add('snd:' + x.id);
  /* Notes' photos and videos, including notes in Recently deleted, so Undo brings them back whole. */
  const notes: Note[] = [...S.notes, ...S.trash.flatMap((t) => (t.kind === 'note' ? [t.note] : []))];
  for (const n of notes)
    for (const m of n.media) {
      keys.add(m.id);
      if (m.k === 'v') keys.add(m.id + '.p');
    }
  return keys;
}

/** Notes' photos and videos can be big, so they are read in only when shown (ensureMedia), not at start-up. */
const LAZY = (key: string) => key.startsWith('nte:');
const loading = new Set<string>();
/** Files asked for that weren't there yet (a synced note can arrive a moment before its photos). */
const missed = new Set<string>();
/** Read one stored file in and show it, if it isn't already. media.urls[key] fills in when it's ready. */
export async function ensureMedia(key: string): Promise<void> {
  if (media.urls[key] || loading.has(key)) return;
  loading.add(key);
  try {
    const blob = await getFile(key);
    if (blob) {
      show(key, blob);
      missed.delete(key);
    } else missed.add(key);
  } catch {
    /* not there (yet): a synced file may still be on its way */
    missed.add(key);
  } finally {
    loading.delete(key);
  }
}
/** Files just arrived (a sync): show the ones that were asked for before they were here, without reopening. */
async function retryMissed(): Promise<void> {
  const keys = [...missed];
  missed.clear();
  await Promise.all(keys.map((k) => ensureMedia(k)));
}

/** Read every file in, and clear the ones nothing uses any more. Called once when the app opens. */
export async function loadMine(): Promise<void> {
  try {
    const want = wanted();
    await moveOldFiles(want).catch(() => {});
    for (const { key: k } of await files().list()) {
      if (!want.has(k)) {
        await delFile(k);
        continue;
      }
      if (LAZY(k)) continue;
      const blob = await getFile(k);
      if (blob) show(k, blob);
    }
  } catch {
    /* no file store (a plain test page, or storage blocked): built-in companions and sounds still work */
  } finally {
    media.ready = true;
  }
  await retryMissed();
}

/** How many bytes each stored file takes, by media key. Empty where files can't be read (a plain test page). */
export async function mediaSizes(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  try {
    for (const { key, size } of await files().list()) out[key] = size;
  } catch {
    /* nothing to measure */
  }
  return out;
}

/** Delete stored files for good, by media key, freeing the space now rather than at the next start. */
export async function dropFiles(keys: string[]): Promise<void> {
  for (const k of keys) {
    forget(k);
    await delFile(k).catch(() => {});
  }
}

/* ---------- checking and preparing files ---------- */

/*
 * Voice clips can be any length (the maker shows how long each one is); the cap only stops a file that would
 * fill the device. Background sounds have no cap at all: the size is shown before adding one, and Settings →
 * Storage shows what everything takes, so people decide for themselves.
 */
export const LIMITS = { picture: 15_000_000, sound: Number.MAX_SAFE_INTEGER, voice: 40_000_000 };
const PICTURE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
export const PICTURE_ACCEPT = PICTURE_TYPES.join(',');

const newId = (): string => 'u-' + Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => (b % 36).toString(36)).join('');
const mb = (n: number) => Math.round(n / 1_000_000) + ' MB';

/** A picture the crop screen may open: a known image type, not too big. Throws a message fit to show. */
export function checkPicture(file: Blob): Blob {
  if (!PICTURE_TYPES.includes(file.type)) throw new Error('Use a PNG, JPG, WebP or GIF picture.');
  if (file.size > LIMITS.picture) throw new Error('That picture is over ' + mb(LIMITS.picture) + '.');
  return file;
}

/** A picture, redrawn to fit 512 px and saved as WebP (PNG if the webview can't write WebP). Throws a message fit to show. */
export async function preparePicture(file: Blob): Promise<Blob> {
  if (!PICTURE_TYPES.includes(file.type)) throw new Error('Use a PNG, JPG, WebP or GIF picture.');
  if (file.size > LIMITS.picture) throw new Error('That picture is over ' + mb(LIMITS.picture) + '.');
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error("That picture couldn't be opened.");
  }
  const scale = Math.min(1, 512 / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d')?.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const out = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/webp', 0.9));
  if (!out) throw new Error("That picture couldn't be saved.");
  return out;
}

/** A sound or voice clip: checked by loading it the way it will be played. Throws a message fit to show. */
export async function prepareAudio(file: Blob, max: number): Promise<Blob> {
  return (await checkAudio(file, max)).blob;
}

/** Like prepareAudio, and also how long the sound is in seconds (0 when the file doesn't say). */
export async function checkAudio(file: Blob, max: number): Promise<{ blob: Blob; secs: number }> {
  if (file.type && !file.type.startsWith('audio/')) throw new Error('That is not a sound file.');
  if (file.size > max) throw new Error('That file is over ' + mb(max) + '.');
  const url = URL.createObjectURL(file);
  let secs = 0;
  try {
    await new Promise<void>((ok, fail) => {
      const el = new Audio();
      const t = setTimeout(() => fail(new Error('slow')), 8000);
      el.onloadedmetadata = () => {
        clearTimeout(t);
        secs = Number.isFinite(el.duration) ? Math.round(el.duration * 10) / 10 : 0;
        ok();
      };
      el.onerror = () => (clearTimeout(t), fail(new Error('bad')));
      el.preload = 'metadata';
      el.src = url;
    });
  } catch {
    throw new Error("This device can't play that file. MP3, M4A, OGG or WAV usually work.");
  } finally {
    URL.revokeObjectURL(url);
  }
  return { blob: file, secs };
}

/** A name from a file name: "soft_rain-loop.mp3" becomes "soft rain loop". */
export const nameFromFile = (name: string): string =>
  name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) || 'My sound';

/* ---------- sounds ---------- */

/** Store an added sound and return its id. */
export async function addSound(file: File, name?: string): Promise<string> {
  const blob = await prepareAudio(file, LIMITS.sound);
  const id = newId();
  await putFile('snd:' + id, blob);
  show('snd:' + id, blob);
  S.mine.sounds.push({ id, name: name?.trim().slice(0, 40) || nameFromFile(file.name) });
  save();
  return id;
}

/** The blob: address of an added sound, or undefined for a built-in one. */
export const soundFile = (id: string): string | undefined => (MINE_ID.test(id) ? media.urls['snd:' + id] : undefined);

/* ---------- companions ---------- */

export const SLOTS = [...FACES, ...POSES] as const;
export type Slot = (typeof SLOTS)[number];
type Face = (typeof FACES)[number];

/** One of your own companions, found by its id or by the id of one of its outfits. */
export function myCompanion(look: string): MyCompanion | undefined {
  if (!MINE_ID.test(look)) return undefined;
  return S.mine.companions.find((c) => c.id === look || c.outfits.some((o) => o.id === look));
}
const myOutfit = (look: string): MyOutfit | undefined => myCompanion(look)?.outfits.find((o) => o.id === look);

/** Whether a look exists: one that ships with the app, or one of yours (or one of their outfits). */
export const lookExists = (look: string): boolean => isBuiltIn(look) || !!myCompanion(look);

/**
 * Who keeps you company right now: the habit's own companion while that habit is picked on the Timer screen,
 * otherwise your usual one (chosen in Personalize). A habit companion that no longer exists falls back too.
 */
export function activeLook(): string {
  const h = S.link ? S.habits.find((x) => x.id === S.link) : undefined;
  return h?.look && lookExists(h.look) ? h.look : S.look;
}

/* A clear 1-pixel picture for the moment before the files have been read in, so nothing shows as broken. */
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/**
 * Any picture of any companion. Yours: an outfit's own face, else the companion's picture for that slot, else
 * their main one, else Hana's. Built-in ones: their pack's images.
 */
export function pic(look: string, slot: Slot): string {
  const c = myCompanion(look);
  if (!c) return (FACES as readonly string[]).includes(slot) ? faceSrc(look, slot as Face) : poseSrc(look, slot as (typeof POSES)[number]);
  const o = myOutfit(look);
  const url =
    (o && (FACES as readonly string[]).includes(slot) ? (media.urls[`img:${o.id}:${slot}`] ?? media.urls[`img:${o.id}:open`]) : undefined) ??
    media.urls[`img:${c.id}:${slot}`] ??
    media.urls[`img:${c.id}:open`];
  if (url) return url;
  const hana = (FACES as readonly string[]).includes(slot) ? faceSrc('default', slot as Face) : poseSrc('default', slot as (typeof POSES)[number]);
  return media.ready ? hana : BLANK;
}
export const face = (look: string, mood: Face): string => pic(look, mood);
export const pose = (look: string, p: (typeof POSES)[number]): string => pic(look, p);

/** The usual picture for each moment. Advanced can change it per companion. */
export const DEFAULT_PIC: Record<AnyMoment, Slot> = {
  ready: 'open', paused: 'open', back: 'open', firstToday: 'open', lateNight: 'calm', waitFlip: 'oh', softUp: 'calm',
  focus: 'calm', break: 'joy', longBreak: 'joy', done: 'joy', weekGoal: 'joy'
};
/** The moments that already have a sound of their own (the phrase played there). Others are silent unless chosen. */
export const MOMENT_PHRASE: Partial<Record<AnyMoment, Phrase>> = { focus: 'start', done: 'done', weekGoal: 'done', back: 'back', waitFlip: 'flip' };

/** Which picture a companion shows at a moment. */
export const slotFor = (look: string, m: AnyMoment): Slot => (myCompanion(look)?.moments[m]?.pic as Slot | undefined) ?? DEFAULT_PIC[m];

/** What a companion says: their own lines, and nothing at a moment they have none for (they stay quiet). */
export function linesOf(look: string): FullScript {
  const c = myCompanion(look);
  if (!c) return fullScriptOf(look);
  return expand(c.lines);
}
/** A companion's own lines for each moment (as many as they have); a moment without any is left quiet (no lines). */
export function expand(lines: MyCompanion['lines']): FullScript {
  const out = {} as FullScript;
  for (const m of ALL_MOMENTS) {
    out[m] = (lines[m] ?? []).filter((l) => l.trim());
  }
  return out;
}
export const orderOf = (look: string): 'turns' | 'random' => myCompanion(look)?.order ?? 'turns';

export const timbreOf = (look: string): Timbre => myCompanion(look)?.sound ?? soundOf(look);

const vol = (): number => (S.sound.voiceVol ?? 80) / 100;

/**
 * The companion's sound at a moment. With no choice made (Advanced), a moment that has a phrase plays its voice
 * clip if there is one, else their notes, and other moments are silent. A choice can be "notes", "silent" or
 * the phrase whose clip to play.
 */
export function speakMoment(look: string, m: AnyMoment, delay = 0): void {
  const phrase = MOMENT_PHRASE[m];
  const c = myCompanion(look);
  const choice = c?.moments[m]?.sound;
  if (choice === 'silent' || (!choice && !phrase)) return;
  const base = c?.id ?? look;
  if (choice && choice !== 'notes') {
    const url = media.urls[`voc:${base}:${choice}`];
    if (url) return void playClip(url, delay, vol());
  }
  if (!choice && phrase && c) {
    const url = media.urls[`voc:${base}:${phrase}`];
    if (url) return void playClip(url, delay, vol());
  }
  playPhrase(timbreOf(look), phrase ?? 'hello', delay, vol());
}
/** The sound when a companion is chosen (the "hello" phrase). */
export function speak(look: string, phrase: Phrase, delay = 0): void {
  const c = myCompanion(look);
  const url = c ? media.urls[`voc:${c.id}:${phrase}`] : undefined;
  if (url) playClip(url, delay, vol());
  else playPhrase(timbreOf(look), phrase, delay, vol());
}

/** Display name of any companion or outfit. */
export function nameOf(look: string): string {
  const c = myCompanion(look);
  if (c) return myOutfit(look)?.name ?? c.name;
  return LOOKS.find((l) => l.id === look)?.name ?? companionOf(look).name;
}

/** The fill-in words right now, for a line about to be shown. */
export function fillNow(text: string, minutes: number): string {
  const h = S.habits.find((x) => x.id === S.link);
  const td = new Date();
  const key = td.getFullYear() + '-' + String(td.getMonth() + 1).padStart(2, '0') + '-' + String(td.getDate()).padStart(2, '0');
  return fill(text, { habit: h?.name ?? '', minutes, you: S.you, today: S.log[key]?.min ?? 0 });
}

/** A companion's files waiting to be saved: a new Blob, null to remove, or left out to keep what is there. */
export type Changes = { pics: Partial<Record<Slot, Blob | null>>; voice: Partial<Record<Phrase, Blob | null>> };

/** What the maker saves. Outfits are saved on their own (saveOutfit), once the companion exists. */
export type Draft = Omit<MyCompanion, 'id' | 'pics' | 'voice' | 'outfits' | 'clipSecs' | 'moments' | 'order' | 'shared'> &
  Partial<Pick<MyCompanion, 'clipSecs' | 'moments' | 'order' | 'shared'>> & { id?: string };

async function apply(key: string, blob: Blob | null): Promise<void> {
  if (blob) {
    await putFile(key, blob);
    show(key, blob);
  } else {
    await delFile(key).catch(() => {});
    forget(key);
  }
}

/** Save a companion made or changed in the maker, with its new or removed files. Returns its id. */
export async function saveCompanion(draft: Draft, files: Changes): Promise<string> {
  const id = draft.id && S.mine.companions.some((c) => c.id === draft.id) ? draft.id : newId();
  const before = S.mine.companions.find((c) => c.id === id);
  const pics = new Set(before?.pics ?? []);
  const voice = new Set(before?.voice ?? []);
  for (const [slot, blob] of Object.entries(files.pics) as [Slot, Blob | null][]) {
    await apply(`img:${id}:${slot}`, blob);
    if (blob) pics.add(slot);
    else pics.delete(slot);
  }
  for (const [p, blob] of Object.entries(files.voice) as [Phrase, Blob | null][]) {
    await apply(`voc:${id}:${p}`, blob);
    if (blob) voice.add(p);
    else voice.delete(p);
  }
  const lines: MyCompanion['lines'] = {};
  for (const m of ALL_MOMENTS) {
    const said = (draft.lines[m] ?? []).map((l) => l.trim().slice(0, 80)).filter(Boolean).slice(0, MAX_LINES);
    if (said.length) lines[m] = said;
  }
  const clipSecs: MyCompanion['clipSecs'] = {};
  for (const p of voice) if (draft.clipSecs?.[p] !== undefined) clipSecs[p] = draft.clipSecs[p];
  const next: MyCompanion = {
    id,
    name: draft.name.trim().slice(0, 30) || 'My companion',
    desc: draft.desc.trim().slice(0, 80),
    sound: draft.sound,
    lines,
    pics: SLOTS.filter((s) => pics.has(s)),
    voice: [...voice],
    clipSecs,
    moments: $state.snapshot(draft.moments ?? {}),
    order: draft.order ?? 'turns',
    shared: before?.shared ?? draft.shared ?? false,
    outfits: before?.outfits ?? []
  };
  const i = S.mine.companions.findIndex((c) => c.id === id);
  if (i >= 0) S.mine.companions[i] = next;
  else S.mine.companions.push(next);
  save();
  return id;
}

/** Add or change an outfit: a name and up to four faces of its own. Returns its id. */
export async function saveOutfit(companionId: string, o: { id?: string; name: string }, faces: Partial<Record<Face, Blob | null>>): Promise<string> {
  const c = S.mine.companions.find((x) => x.id === companionId);
  if (!c) throw new Error('That companion is gone.');
  let out = o.id ? c.outfits.find((x) => x.id === o.id) : undefined;
  if (!out) {
    if (c.outfits.length >= 6) throw new Error('Six outfits is the most for one companion.');
    c.outfits.push({ id: newId(), name: '', pics: [] });
    /* Work on the stored (tracked) copy, not the object just pushed, so the changes below are saved. */
    out = c.outfits[c.outfits.length - 1];
  }
  out.name = o.name.trim().slice(0, 30) || c.name + ', new outfit';
  const have = new Set(out.pics);
  for (const [slot, blob] of Object.entries(faces) as [Face, Blob | null][]) {
    await apply(`img:${out.id}:${slot}`, blob);
    if (blob) have.add(slot);
    else have.delete(slot);
  }
  out.pics = FACES.filter((f) => have.has(f));
  save();
  return out.id;
}

/** Take an outfit away. Its pictures are cleared the next time the app opens. */
export function deleteOutfit(companionId: string, outfitId: string): void {
  const c = S.mine.companions.find((x) => x.id === companionId);
  if (!c) return;
  c.outfits = c.outfits.filter((o) => o.id !== outfitId);
  if (S.look === outfitId) S.look = c.id;
  for (const h of S.habits) if (h.look === outfitId) h.look = '';
  save();
}

/* ---------- starting from a copy ---------- */

export interface Copy {
  from: string;
  draft: Draft;
  files: Changes;
}

/**
 * Everything needed to start a new companion as a copy of another: any built-in one, or one of yours (made here or
 * opened from a friend's file). The original is never changed. Outfits are not copied.
 */
export async function copyFrom(look: string): Promise<Copy> {
  const files: Changes = { pics: {}, voice: {} };
  const c = myCompanion(look);
  if (c) {
    for (const slot of c.pics) {
      const b = await fileOf(`img:${c.id}:${slot}`);
      if (b) files.pics[slot as Slot] = b;
    }
    for (const p of c.voice) {
      const b = await fileOf(`voc:${c.id}:${p}`);
      if (b) files.voice[p as Phrase] = b;
    }
    return {
      from: c.name,
      draft: { name: c.name, desc: c.desc, sound: { ...c.sound }, lines: $state.snapshot(c.lines), clipSecs: { ...c.clipSecs }, moments: $state.snapshot(c.moments), order: c.order },
      files
    };
  }
  /* A built-in companion: its words, its sound and its seven pictures, which ship with the app. */
  const base = companionOf(look);
  for (const slot of SLOTS) {
    try {
      const r = await fetch(pic(base.id, slot));
      if (r.ok) files.pics[slot] = await r.blob();
    } catch {
      /* a picture that can't be read stays empty; the main one stands in */
    }
  }
  const words = fullScriptOf(base.id);
  return {
    from: base.name,
    draft: { name: base.name, desc: base.desc, sound: { ...base.sound }, lines: Object.fromEntries(ALL_MOMENTS.map((m) => [m, [...words[m]]])) },
    files
  };
}

/* ---------- photos and videos in notes ---------- */

export const NOTE_LIMITS = { photo: 40_000_000, video: 300_000_000 };
const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];
const noteMediaId = (): string => 'nte:' + Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join('');

/** Draw a picture or video frame to fit `max` px and save it as WebP (JPEG where the webview can't write WebP). */
async function redraw(src: CanvasImageSource, w: number, h: number, max: number, quality: number): Promise<Blob> {
  const scale = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(h * scale));
  const g = c.getContext('2d');
  if (!g) throw new Error("That picture couldn't be read.");
  g.drawImage(src, 0, 0, c.width, c.height);
  const out = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/webp', quality));
  if (out && out.type === 'image/webp') return out;
  const jpg = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', quality));
  if (!jpg) throw new Error("That picture couldn't be read.");
  return jpg;
}

async function preparePhoto(file: Blob): Promise<Blob> {
  if (file.size > NOTE_LIMITS.photo) throw new Error('That photo is over ' + mb(NOTE_LIMITS.photo) + '.');
  /* A GIF keeps its animation. */
  if (file.type === 'image/gif') return file;
  if (!file.type.startsWith('image/')) throw new Error("That isn't a photo.");
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) throw new Error("That photo couldn't be read.");
  try {
    return await redraw(bmp, bmp.width, bmp.height, 2048, 0.86);
  } finally {
    bmp.close();
  }
}

/** A video's length and a still from near its start, for the thumbnail. */
async function videoInfo(file: Blob): Promise<{ secs: number; still: Blob }> {
  const url = URL.createObjectURL(file);
  try {
    const v = document.createElement('video');
    v.muted = true;
    v.preload = 'metadata';
    v.playsInline = true;
    v.src = url;
    await new Promise<void>((ok, bad) => {
      v.onloadedmetadata = () => ok();
      v.onerror = () => bad(new Error("That video couldn't be played here."));
      setTimeout(() => bad(new Error("That video couldn't be played here.")), 15_000);
    });
    const secs = Number.isFinite(v.duration) ? Math.round(v.duration) : 0;
    v.currentTime = Math.min(0.5, (v.duration || 1) / 2);
    await new Promise<void>((ok) => {
      v.onseeked = () => ok();
      setTimeout(ok, 4000);
    });
    const still = await redraw(v, v.videoWidth || 640, v.videoHeight || 360, 720, 0.8);
    return { secs, still };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Add a photo or video picked for a note. Returns what the note keeps. Throws a message fit to show. */
export async function addNoteFile(file: Blob): Promise<NoteMedia> {
  const id = noteMediaId();
  if (VIDEO_TYPES.includes(file.type) || file.type.startsWith('video/')) {
    if (file.size > NOTE_LIMITS.video) throw new Error('That video is over ' + mb(NOTE_LIMITS.video) + '.');
    const { secs, still } = await videoInfo(file);
    await putFile(id + '.p', still);
    show(id + '.p', still);
    await putFile(id, file);
    return { id, k: 'v', s: secs };
  }
  const photo = await preparePhoto(file);
  await putFile(id, photo);
  show(id, photo);
  return { id, k: 'p', s: 0 };
}

/** Remove a photo or video that was added to a note being written but not kept (Cancel, or ✕ before saving). */
export async function dropNoteFiles(items: NoteMedia[]): Promise<void> {
  /* Only what saved notes use: these come from a box being cancelled, whose draft is going too. */
  const keep = wanted(false);
  await dropFiles(items.flatMap((m) => [m.id, m.id + '.p']).filter((k) => !keep.has(k)));
}

/** "1:05" for a video's length. */
export const clipLength = (secs: number): string => Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0');
