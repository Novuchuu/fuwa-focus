/*
 * Sharing companions and sounds as one file, and backups that include pictures and sounds.
 *
 * A shared file (.fuwa) is JSON text:
 *   { app: "fuwa-focus", kind: "companion", version: 1, companion: { name, desc, sound, lines }, media: { "img:open": "data:image/webp;base64,…", "voc:hello": … } }
 *   { app: "fuwa-focus", kind: "sound", version: 1, sound: { name }, media: { snd: "data:audio/mpeg;base64,…" } }
 * A full backup is the usual backup (store.svelte.ts) with an extra `media` map keyed like the device's own
 * storage ("img:<companion id>:<slot>", "voc:…", "snd:<id>").
 *
 * Anything opened here came from someone else, so nothing is trusted: the words go through the same
 * cleaning as saved data, every picture is redrawn by preparePicture() and every sound is load-tested by
 * prepareAudio(), and only the keys the app itself would write are read at all.
 */
import { S, cleanCompanion, sanitize, exportBackup, MINE_ID } from './store.svelte';
import {
  LIMITS,
  SLOTS,
  fileOf,
  myCompanion,
  prepareAudio,
  preparePicture,
  saveCompanion,
  saveOutfit,
  storeMedia,
  NOTE_LIMITS,
  addSound,
  checkAudio,
  type Changes,
  type Draft,
  type Slot
} from './mine.svelte';
import { FACES } from './looks';
import { PHRASES, type Phrase } from './audio';
import type { AppState, MyCompanion } from './types';

/** The largest shared file opened, and the largest full backup. */
export const SHARE_MAX = 60_000_000;
export const BACKUP_MEDIA_MAX = 160_000_000;

const VOICES = Object.keys(PHRASES) as Phrase[];
const DATA_URL = /^data:([a-z]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/]*={0,2})$/;

/* ---------- files in and out of text ---------- */

export function toDataUrl(b: Blob): Promise<string> {
  return new Promise((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => fail(r.error);
    r.readAsDataURL(b);
  });
}

/** A data: address back to a file, or null if it isn't one or is bigger than `max` bytes. Never fetched. */
export function fromDataUrl(v: unknown, max: number): Blob | null {
  if (typeof v !== 'string' || v.length > max * 1.4 + 100) return null;
  const m = DATA_URL.exec(v);
  if (!m) return null;
  try {
    const bin = atob(m[2]);
    if (bin.length > max) return null;
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: m[1] });
  } catch {
    return null;
  }
}

/** A file name from a companion's or sound's name: "Kiri-chan ✿" becomes "kiri-chan.fuwa". */
export function fileName(name: string, ext = 'fuwa'): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return (slug || 'companion') + '.' + ext;
}

/** "Yuzu" if free, else "Yuzu 2", "Yuzu 3"… */
export function uniqueName(name: string, taken: string[]): string {
  const used = new Set(taken.map((t) => t.trim().toLowerCase()));
  if (!used.has(name.trim().toLowerCase())) return name;
  for (let n = 2; n < 1000; n++) {
    const next = (name.slice(0, 26) + ' ' + n).trim();
    if (!used.has(next.toLowerCase())) return next;
  }
  return name;
}

export const sizeText = (bytes: number): string =>
  bytes < 1_000_000 ? Math.max(1, Math.round(bytes / 1000)) + ' KB' : (bytes / 1_000_000).toFixed(1) + ' MB';

const lineCount = (lines: MyCompanion['lines']): number => Object.values(lines).reduce((n, l) => n + (l?.length ?? 0), 0);

/* ---------- sharing out ---------- */

export interface Outgoing {
  file: string;
  text: string;
  bytes: number;
  counts: { pictures: number; lines: number; clips: number };
}

export async function packCompanion(id: string): Promise<Outgoing> {
  const c = myCompanion(id);
  if (!c) throw new Error('That companion is gone.');
  const media: Record<string, string> = {};
  for (const slot of c.pics) {
    const b = await fileOf(`img:${id}:${slot}`);
    if (b) media['img:' + slot] = await toDataUrl(b);
  }
  for (const p of c.voice) {
    const b = await fileOf(`voc:${id}:${p}`);
    if (b) media['voc:' + p] = await toDataUrl(b);
  }
  /* Outfits travel by position ("outfit:0:open"), never by this device's ids. */
  const outfits = [];
  for (const [i, o] of c.outfits.entries()) {
    for (const f of o.pics) {
      const b = await fileOf(`img:${o.id}:${f}`);
      if (b) media[`outfit:${i}:${f}`] = await toDataUrl(b);
    }
    outfits.push({ name: o.name });
  }
  const text = JSON.stringify({
    app: 'fuwa-focus',
    kind: 'companion',
    version: 1,
    companion: { name: c.name, desc: c.desc, sound: c.sound, lines: c.lines, moments: c.moments, order: c.order, clipSecs: c.clipSecs, outfits },
    media
  });
  return {
    file: fileName(c.name),
    text,
    bytes: text.length,
    counts: {
      pictures: Object.keys(media).filter((k) => k.startsWith('img:')).length,
      lines: lineCount(c.lines),
      clips: Object.keys(media).filter((k) => k.startsWith('voc:')).length
    }
  };
}

export async function packSound(id: string): Promise<Outgoing> {
  const x = S.mine.sounds.find((s) => s.id === id);
  const b = x && (await fileOf('snd:' + id));
  if (!x || !b) throw new Error("That sound's file isn't on this device.");
  const text = JSON.stringify({ app: 'fuwa-focus', kind: 'sound', version: 1, sound: { name: x.name }, media: { snd: await toDataUrl(b) } });
  return { file: fileName(x.name), text, bytes: text.length, counts: { pictures: 0, lines: 0, clips: 0 } };
}

/* ---------- opening a shared file ---------- */

export type Incoming =
  | {
      kind: 'companion';
      draft: Draft;
      /** Outfits in the file, each with its checked faces. */
      outfits: { name: string; faces: Partial<Record<string, Blob>> }[];
      /** The name it will be added under, after any clash. */
      name: string;
      files: Changes;
      /** blob: addresses of the checked files, for the preview. Freed by dropIncoming(). */
      urls: Partial<Record<string, string>>;
      bytes: number;
    }
  | { kind: 'sound'; name: string; blob: Blob; url: string; bytes: number };

/** Read a shared file. Throws an Error whose message can be shown as it is. */
export async function readShared(text: string): Promise<Incoming> {
  if (text.length > SHARE_MAX * 1.4) throw new Error('That file is too large to be a Fuwa Focus companion.');
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("That isn't a Fuwa Focus file.");
  }
  if (!raw || typeof raw !== 'object' || (raw as { app?: unknown }).app !== 'fuwa-focus') throw new Error("That isn't a Fuwa Focus file.");
  const r = raw as { kind?: unknown; data?: unknown; companion?: unknown; sound?: unknown; media?: unknown };
  if (r.data !== undefined && r.kind === undefined) throw new Error('That is a backup. Restore it in Settings, Your data.');
  const media = r.media && typeof r.media === 'object' && !Array.isArray(r.media) ? (r.media as Record<string, unknown>) : {};

  if (r.kind === 'sound') {
    const snd = fromDataUrl(media.snd, LIMITS.sound);
    if (!snd) throw new Error('This file has no sound in it.');
    let blob: Blob;
    try {
      blob = await prepareAudio(snd, LIMITS.sound);
    } catch {
      throw new Error("This device can't play the sound in that file.");
    }
    const given = typeof (r.sound as { name?: unknown })?.name === 'string' ? (r.sound as { name: string }).name.trim().slice(0, 40) : '';
    const name = uniqueName(given || 'Shared sound', S.mine.sounds.map((x) => x.name));
    return { kind: 'sound', name, blob, url: URL.createObjectURL(blob), bytes: text.length };
  }

  if (r.kind !== 'companion') throw new Error("That isn't a companion or a sound this version knows.");
  const c = cleanCompanion({ ...(r.companion && typeof r.companion === 'object' ? r.companion : {}), id: 'u-incoming' });
  if (!c) throw new Error('That companion file is damaged.');
  const files: Changes = { pics: {}, voice: {} };
  const urls: Partial<Record<string, string>> = {};
  for (const slot of SLOTS) {
    const b = fromDataUrl(media['img:' + slot], LIMITS.picture);
    if (!b) continue;
    try {
      const clean = await preparePicture(b);
      files.pics[slot as Slot] = clean;
      urls['img:' + slot] = URL.createObjectURL(clean);
    } catch {
      /* a picture that won't open is left out; the main one stands in */
    }
  }
  const clipSecs: Partial<Record<string, number>> = {};
  for (const p of VOICES) {
    const b = fromDataUrl(media['voc:' + p], LIMITS.voice);
    if (!b) continue;
    try {
      const clean = await checkAudio(b, LIMITS.voice);
      files.voice[p] = clean.blob;
      clipSecs[p] = clean.secs;
      urls['voc:' + p] = URL.createObjectURL(clean.blob);
    } catch {
      /* a clip that won't play is left out; their notes play instead */
    }
  }
  const rawOutfits = Array.isArray((r.companion as { outfits?: unknown })?.outfits) ? ((r.companion as { outfits: unknown[] }).outfits.slice(0, 6)) : [];
  const outfits: { name: string; faces: Partial<Record<string, Blob>> }[] = [];
  for (const [i, o] of rawOutfits.entries()) {
    const faces: Partial<Record<string, Blob>> = {};
    for (const f of FACES) {
      const b = fromDataUrl(media[`outfit:${i}:${f}`], LIMITS.picture);
      if (!b) continue;
      try {
        faces[f] = await preparePicture(b);
      } catch {
        /* left out: the companion's own picture stands in */
      }
    }
    const nm = o && typeof o === 'object' && typeof (o as { name?: unknown }).name === 'string' ? (o as { name: string }).name.trim().slice(0, 30) : '';
    if (Object.keys(faces).length) outfits.push({ name: nm || 'Outfit', faces });
  }
  if (!files.pics.open) {
    /* No usable main picture: promote the first one that works. */
    const first = SLOTS.find((s) => files.pics[s as Slot]);
    if (!first) {
      dropUrls(urls);
      throw new Error('That companion has no picture this device can show.');
    }
    files.pics.open = files.pics[first as Slot];
    urls['img:open'] = urls['img:' + first];
  }
  const name = uniqueName(c.name, S.mine.companions.map((x) => x.name));
  return {
    kind: 'companion',
    draft: { name: c.name, desc: c.desc, sound: c.sound, lines: c.lines, moments: c.moments, order: c.order, clipSecs: { ...c.clipSecs, ...clipSecs } },
    outfits,
    name,
    files,
    urls,
    bytes: text.length
  };
}

const dropUrls = (urls: Partial<Record<string, string>>) => Object.values(urls).forEach((u) => u && URL.revokeObjectURL(u));

/** Free the preview addresses of a file that was opened (whether it was added or not). */
export function dropIncoming(inc: Incoming): void {
  if (inc.kind === 'companion') dropUrls(inc.urls);
  else URL.revokeObjectURL(inc.url);
}

/** Add what was opened. Returns the new id. */
export async function addIncoming(inc: Incoming): Promise<string> {
  if (inc.kind === 'sound') return addSound(new File([inc.blob], inc.name, { type: inc.blob.type }), inc.name);
  const id = await saveCompanion({ ...inc.draft, name: inc.name, shared: true }, inc.files);
  for (const o of inc.outfits) await saveOutfit(id, { name: o.name }, o.faces);
  return id;
}

/* ---------- backups with pictures and sounds ---------- */

/**
 * Everything, as backup text. With `media`, the pictures and sounds people added go in too (with notes' photos);
 * with `videos`, notes' videos and their still frames as well (Backup.svelte only offers that when they fit).
 */
export async function packBackup(media: boolean, videos = false): Promise<{ text: string; file: string; bytes: number }> {
  const base = JSON.parse(exportBackup()) as Record<string, unknown>;
  if (media || videos) {
    const out: Record<string, string> = {};
    for (const c of media ? S.mine.companions : []) {
      for (const slot of c.pics) {
        const b = await fileOf(`img:${c.id}:${slot}`);
        if (b) out[`img:${c.id}:${slot}`] = await toDataUrl(b);
      }
      for (const p of c.voice) {
        const b = await fileOf(`voc:${c.id}:${p}`);
        if (b) out[`voc:${c.id}:${p}`] = await toDataUrl(b);
      }
      for (const o of c.outfits)
        for (const f of o.pics) {
          const b = await fileOf(`img:${o.id}:${f}`);
          if (b) out[`img:${o.id}:${f}`] = await toDataUrl(b);
        }
    }
    for (const x of media ? S.mine.sounds : []) {
      const b = await fileOf('snd:' + x.id);
      if (b) out['snd:' + x.id] = await toDataUrl(b);
    }
    /* Notes' photos go in with the rest; videos only when asked for (they can be big). */
    if (media)
      for (const id of notePhotos()) {
        const b = await fileOf(id);
        if (b) out[id] = await toDataUrl(b);
      }
    if (videos)
      for (const id of noteVideos()) {
        const b = await fileOf(id);
        if (b) out[id] = await toDataUrl(b);
      }
    base.media = out;
  }
  const text = JSON.stringify(base);
  return { text, file: 'fuwa-focus-backup-' + new Date().toISOString().slice(0, 10) + '.json', bytes: text.length };
}

/** Rough size of the added pictures and sounds, for the backup checkbox. */
export async function mediaSize(): Promise<number> {
  let n = 0;
  for (const c of S.mine.companions) {
    for (const slot of c.pics) n += (await fileOf(`img:${c.id}:${slot}`))?.size ?? 0;
    for (const p of c.voice) n += (await fileOf(`voc:${c.id}:${p}`))?.size ?? 0;
    for (const o of c.outfits) for (const f of o.pics) n += (await fileOf(`img:${o.id}:${f}`))?.size ?? 0;
  }
  for (const x of S.mine.sounds) n += (await fileOf('snd:' + x.id))?.size ?? 0;
  for (const id of notePhotos()) n += (await fileOf(id))?.size ?? 0;
  return Math.round(n * 1.34);
}

/** The media keys of every note photo. */
const notePhotos = (): string[] => S.notes.flatMap((n) => n.media.filter((m) => m.k === 'p').map((m) => m.id));
/** The media keys of every note video, each followed by its still frame (id + '.p'). */
const noteVideos = (): string[] => S.notes.flatMap((n) => n.media.filter((m) => m.k === 'v').flatMap((m) => [m.id, m.id + '.p']));

/** How many note videos there are and roughly what they add to a backup (bytes, as written in the file). */
export async function videoSize(): Promise<{ n: number; bytes: number }> {
  let bytes = 0;
  for (const id of noteVideos()) bytes += (await fileOf(id))?.size ?? 0;
  return { n: noteVideos().length / 2, bytes: Math.round(bytes * 1.34) };
}

/** A backup file: its cleaned data, and its pictures and sounds (still unchecked) when it has them. */
export function readBackupFile(text: string): { state: AppState; media: Record<string, unknown> } | null {
  if (text.length > BACKUP_MEDIA_MAX * 1.4) return null;
  try {
    const raw = JSON.parse(text);
    if (!raw || typeof raw !== 'object' || raw.app !== 'fuwa-focus' || !raw.data || typeof raw.data !== 'object') return null;
    const media = raw.media && typeof raw.media === 'object' && !Array.isArray(raw.media) ? raw.media : {};
    return { state: sanitize(raw.data), media };
  } catch {
    return null;
  }
}

/** After a backup is restored: check and store the pictures and sounds it carried. Returns how many were kept. */
export async function restoreMedia(media: Record<string, unknown>): Promise<number> {
  let kept = 0;
  for (const c of S.mine.companions) {
    for (const o of c.outfits)
      for (const f of o.pics) {
        const b = fromDataUrl(media[`img:${o.id}:${f}`], LIMITS.picture);
        if (!b) continue;
        try {
          await storeMedia(`img:${o.id}:${f}`, await preparePicture(b));
          kept++;
        } catch {
          /* skipped: the companion's picture stands in */
        }
      }
    for (const slot of c.pics) {
      const b = fromDataUrl(media[`img:${c.id}:${slot}`], LIMITS.picture);
      if (!b) continue;
      try {
        await storeMedia(`img:${c.id}:${slot}`, await preparePicture(b));
        kept++;
      } catch {
        /* skipped: the main picture or Hana's stands in */
      }
    }
    for (const p of c.voice) {
      const b = fromDataUrl(media[`voc:${c.id}:${p}`], LIMITS.voice);
      if (!b) continue;
      try {
        await storeMedia(`voc:${c.id}:${p}`, await prepareAudio(b, LIMITS.voice));
        kept++;
      } catch {
        /* skipped: their notes play instead */
      }
    }
  }
  for (const x of S.mine.sounds) {
    if (!MINE_ID.test(x.id)) continue;
    const b = fromDataUrl(media['snd:' + x.id], LIMITS.sound);
    if (!b) continue;
    try {
      await storeMedia('snd:' + x.id, await prepareAudio(b, LIMITS.sound));
      kept++;
    } catch {
      /* skipped */
    }
  }
  for (const id of notePhotos()) {
    const b = fromDataUrl(media[id], NOTE_LIMITS.photo);
    if (!b || !b.type.startsWith('image/')) continue;
    try {
      await storeMedia(id, b);
      kept++;
    } catch {
      /* skipped: the note keeps its words */
    }
  }
  /* Videos and their still frames, when the backup has them. */
  for (const id of noteVideos()) {
    const still = id.endsWith('.p');
    const b = fromDataUrl(media[id], still ? NOTE_LIMITS.photo : NOTE_LIMITS.video);
    if (!b || !b.type.startsWith(still ? 'image/' : 'video/')) continue;
    try {
      await storeMedia(id, b);
      kept++;
    } catch {
      /* skipped */
    }
  }
  return kept;
}
