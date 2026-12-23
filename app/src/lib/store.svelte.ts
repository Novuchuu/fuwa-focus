import type { Answer, AppState, Chapter, Habit, Mode, MyCompanion, MyOutfit, MySound, MyTheme, Moved, Note, NoteMedia, SavedTimer, Session, Task, Trashed } from './types';
import { isHex, isDark } from './themes';
import { ICONS } from './icons';
import { KEEP_TRASH, stillKept, trashedHabitIds } from './trash';
import { KEEP_MOVED, KEEP_MOVED_DAYS } from './habitMerge';
import { cleanName, tidy, NAME } from './names';
import { prune, KEEP_SESSIONS, sundayOf, keyOf, addDays } from './together';
import { KEEP_NOTES, NOTE_MAX, MEDIA_MAX, pickFor, fromOldQuestion, qKey } from './notes';
import { activeHabits } from './habits';
import { today, day } from './dates';
import { notePool } from './randomNote';
import { inApp, loadStateFile, pushBackup, pushWidget, saveStateFile, storageRoom } from './native';
import { HABIT_COLORS, isColor, colorHex } from './colors';
import { SKINS } from './skins';
import { AMBIENTS } from './sounds';
import { LOOKS, FACES, POSES, companionOf } from './looks';
import { ALL_MOMENTS, MAX_LINES } from './lines';
import { PHRASES } from './audio';
import { isGone } from '@fuwa/core/merge';
import { retainUnknown } from '@fuwa/core/delta';
import { syncedPart, type SyncData } from './sync';
import { adoptBuried, baselineFrom, joinBag, sawDocument, stampLive, stripFpDeep, takeApart } from './stamps';
import { inferOnboarded, mayPersistState } from './onboarding';
import { NEWS_VERSION } from './whatsNew';

const KEY = 'fuwa-focus-v1';
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function defaults(): AppState {
  return {
    skin: 'bouquet',
    look: 'default',
    petals: 0,
    dur: { focus: 25, short: 5, long: 15 },
    habits: [],
    link: '',
    tasks: [],
    task: '',
    flip: false,
    count: 0,
    log: {},
    sessions: [],
    pickDone: { d: '', id: '' },
    notes: [],
    chime: true,
    sound: { chime: 'bell', ambient: '', volume: 50, voice: true, voiceVol: 80, quiet: false },
    you: '',
    mine: { companions: [], sounds: [], themes: [] },
    lastBonus: '',
    view: 'cal',
    rhythm: 'classic',
    style: 'timer',
    plain: 30,
    breakMin: 5,
    timerId: '',
    timers: [],
    misc: {},
    onboarded: false,
    remind: { on: false, time: '18:00' },
    onTop: false,
    tray: true,
    news: '',
    updLater: '',
    oldOk: '',
    music: true,
    track: false,
    releaseUpdates: false,
    apps: {},
    run: { mode: 'focus', left: 25 * 60, endAt: null, running: false },
    trash: [],
    moved: {},
    apart: {},
    dark: 'auto',
    face: 'slip',
    skinDark: 'night',
    labs: { chapters: false, hold: false, select: false },
    lock: { on: true, chip: true, private: false },
    icon: ''
  };
}

/*
 * Saved data is treated as untrusted input: it may be from an older version, hand-edited, or (once backup
 * and sync exist) a file from somewhere else. sanitize() rebuilds the state field by field, keeps only
 * values of the expected type and range, and drops everything else. Nothing from storage is ever run or
 * inserted as HTML.
 */
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number, fallback = ''): string => (typeof v === 'string' ? v.slice(0, max) : fallback);
const int = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : fallback;
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
const list = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);

/** Ids key the lists on screen, so a missing or repeated one is replaced with a fresh unique id. */
function uniqueIds<T extends { id: string }>(items: T[], prefix: string): T[] {
  const seen = new Set<string>();
  let n = 0;
  for (const it of items) {
    while (!it.id || seen.has(it.id)) it.id = prefix + '-' + n++;
    seen.add(it.id);
  }
  return items;
}

const BOOK = new Set(['_fp', '_delta', '_base']);

/** Keep keys this version does not know, including `_fuwa`. Sync bookkeeping is not kept. */
function withUnknown<T extends object>(out: T, raw: Record<string, unknown>, known: readonly string[]): T {
  const skip = new Set<string>(known);
  for (const [k, v] of Object.entries(raw)) {
    if (skip.has(k) || BOOK.has(k) || v === undefined) continue;
    (out as Record<string, unknown>)[k] = v && typeof v === 'object' ? structuredClone(v) : v;
  }
  return out;
}

function days(v: unknown, max = 999): Record<string, number> {
  const out: Record<string, number> = {};
  if (isObj(v)) for (const [k, n] of Object.entries(v)) if (DATE.test(k)) { const c = int(n, 0, max, 0); if (c) out[k] = c; }
  return out;
}

/** Program-use record: at most 400 days, 60 programs a day, names cut to 60 characters, seconds capped at a day. */
function appLog(v: unknown): AppState['apps'] {
  const out: AppState['apps'] = {};
  if (!isObj(v)) return out;
  for (const k of Object.keys(v).filter((x) => DATE.test(x)).sort().slice(-400)) {
    const rec = v[k];
    if (!isObj(rec)) continue;
    const clean: Record<string, number> = {};
    for (const [name, secs] of Object.entries(rec).slice(0, 60)) {
      const n = name.trim().slice(0, 60);
      const s = int(secs, 0, 86_400, 0);
      if (n && s && n !== '__proto__') clean[n] = s;
    }
    if (Object.keys(clean).length) out[k] = clean;
  }
  return out;
}

/** Ids of things made on this device: "u-" and a few lowercase letters or digits. They also name media keys, so nothing else is let through. */
export const MINE_ID = /^u-[a-z0-9]{4,20}$/;
const SLOTS: readonly string[] = [...FACES, ...POSES];
const VOICES: readonly string[] = Object.keys(PHRASES);
const TIMBRES = ['pluck', 'flute', 'mew'] as const;

const num = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
const strings = (v: unknown, n: number, max: number): string[] =>
  list(v, 20).filter((x): x is string => typeof x === 'string').map((x) => x.trim().slice(0, max)).filter(Boolean).slice(0, n);
const uniqueIn = (v: unknown, allowed: readonly string[]): string[] => [...new Set(list(v, 20).filter((x): x is string => allowed.includes(x as string)))];

const SOUND_CHOICES: readonly string[] = ['notes', 'silent', ...VOICES];
const FACE_SLOTS: readonly string[] = FACES;

function myOutfits(v: unknown, seen: Set<string>): MyOutfit[] {
  return list(v, 6).filter(isObj).flatMap((o) => {
    const id = str(o.id, 30);
    if (!MINE_ID.test(id) || seen.has(id)) return [];
    seen.add(id);
    return [{ id, name: cleanName(o.name, NAME.short, 'Outfit'), pics: uniqueIn(o.pics, FACE_SLOTS) }];
  });
}

function myCompanions(v: unknown): MyCompanion[] {
  const seen = new Set<string>();
  return list(v, 30).filter(isObj).flatMap((c) => {
    const id = str(c.id, 30);
    if (!MINE_ID.test(id) || seen.has(id)) return [];
    seen.add(id);
    const snd = isObj(c.sound) ? c.sound : {};
    const raw = isObj(c.lines) ? c.lines : {};
    const lines: MyCompanion['lines'] = {};
    for (const m of ALL_MOMENTS) {
      const said = strings(raw[m], MAX_LINES, 80);
      if (said.length) lines[m] = said;
    }
    const rawPicks = isObj(c.moments) ? c.moments : {};
    const moments: MyCompanion['moments'] = {};
    for (const m of ALL_MOMENTS) {
      const p = rawPicks[m];
      if (!isObj(p)) continue;
      const pick: { pic?: string; sound?: string } = {};
      if (typeof p.pic === 'string' && SLOTS.includes(p.pic)) pick.pic = p.pic;
      if (typeof p.sound === 'string' && SOUND_CHOICES.includes(p.sound)) pick.sound = p.sound;
      if (pick.pic || pick.sound) moments[m] = pick;
    }
    const rawSecs = isObj(c.clipSecs) ? c.clipSecs : {};
    const clipSecs: MyCompanion['clipSecs'] = {};
    for (const p of VOICES) if (typeof rawSecs[p] === 'number') clipSecs[p] = num(rawSecs[p], 0, 36_000, 0);
    return [withUnknown({
      id,
      name: cleanName(c.name, NAME.short, 'My companion'),
      desc: cleanName(c.desc, NAME.desc),
      sound: {
        kind: TIMBRES.find((k) => k === snd.kind) ?? 'pluck',
        base: num(snd.base, 110, 1760, 523.25),
        len: num(snd.len, 0.06, 1, 0.34),
        step: num(snd.step, 0.06, 1, 0.13)
      },
      lines,
      pics: uniqueIn(c.pics, SLOTS),
      voice: uniqueIn(c.voice, VOICES),
      clipSecs,
      moments,
      order: c.order === 'random' ? 'random' : 'turns',
      shared: c.shared === true,
      outfits: myOutfits(c.outfits, seen)
    }, c, ['id', 'name', 'desc', 'sound', 'lines', 'pics', 'voice', 'clipSecs', 'moments', 'order', 'shared', 'outfits'])];
  });
}

/** One companion from outside (a shared file), cleaned the same way as saved ones. Null if it can't be used. */
export const cleanCompanion = (v: unknown): MyCompanion | null => myCompanions([v])[0] ?? null;

function myThemes(v: unknown): MyTheme[] {
  const seen = new Set<string>();
  return list(v, 40).filter(isObj).flatMap((x) => {
    const id = str(x.id, 30);
    if (!MINE_ID.test(id) || seen.has(id)) return [];
    if (!isHex(x.bg) || !isHex(x.card) || !isHex(x.accent) || !isHex(x.mark)) return [];
    seen.add(id);
    const t = withUnknown(
      { id, name: cleanName(x.name, NAME.short, 'My theme'), bg: x.bg.toLowerCase(), card: x.card.toLowerCase(), accent: x.accent.toLowerCase(), mark: x.mark.toLowerCase(), dark: false },
      x,
      ['id', 'name', 'bg', 'card', 'accent', 'mark', 'dark']
    );
    /* Light or dark is worked out from the colours, never trusted from the file. */
    t.dark = isDark(t.card);
    return [t];
  });
}

function mySounds(v: unknown): MySound[] {
  const seen = new Set<string>();
  return list(v, 50).filter(isObj).flatMap((x) => {
    const id = str(x.id, 30);
    if (!MINE_ID.test(id) || seen.has(id)) return [];
    seen.add(id);
    return [withUnknown({ id, name: cleanName(x.name, NAME.sound, 'My sound') }, x, ['id', 'name'])];
  });
}

/* Times in the saved data: whole ms, after 1970 and no later than tomorrow. */
const ms = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < Date.now() + 86_400_000 ? Math.round(v) : 0);

/** A habit's chapters: named, dated, unique ids, in date order (merged chapters keep their place by date too). */
function chapters(v: unknown): Chapter[] {
  const seen = new Set<string>();
  const rows = list(v, 100)
    .filter(isObj)
    .flatMap((c) => {
      const id = str(c.id, 40);
      if (!id || seen.has(id)) return [];
      /* A deleted chapter stays as a tombstone so a later sync cannot bring it back. */
      if (isGone(c as never)) {
        seen.add(id);
        return [withUnknown({ id } as Chapter, c, ['id'])];
      }
      const from = str(c.from, 10);
      if (!DATE.test(from)) return [];
      seen.add(id);
      return [withUnknown({ id, name: cleanName(c.name, NAME.chapter, 'Chapter'), from, merged: bool(c.merged, false) }, c, ['id', 'name', 'from', 'merged'])];
    });
  const live = rows.filter((c) => !isGone(c as never));
  const dead = rows.filter((c) => isGone(c as never));
  live.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  return [...live, ...dead];
}

/** One habit from saved data, every field checked. Habits saved before colours existed take the palette in order. */
/** Merge records (habitMerge.ts): the newest KEEP_MOVED from the last KEEP_MOVED_DAYS. */
function cleanMoved(v: unknown, now = Date.now()): Record<string, Moved> {
  if (!isObj(v)) return {};
  const out: [string, Moved][] = [];
  for (const [k, r] of Object.entries(v)) {
    if (!isObj(r) || k.length > 40) continue;
    const at = ms(r.at);
    const to = str(r.to, 40);
    if (!at || !to || to === k || now - at > KEEP_MOVED_DAYS * 86_400_000) continue;
    const notes = list(r.notes, 5000).filter(isObj).map((n) => ({ id: str(n.id, 40), hn: cleanName(n.hn, NAME.habit), from: cleanName(n.from, NAME.habit), c: str(n.c, 40) })).filter((n) => n.id);
    out.push([k, { to, at, days: days(r.days), min: days(r.min, 1440), sess: list(r.sess, 20000).filter((x): x is string => typeof x === 'string' && x.length <= 40), notes, toName: str(r.toName, 40) }]);
  }
  return Object.fromEntries(out.sort((a, b) => b[1].at - a[1].at).slice(0, KEEP_MOVED));
}

function cleanApart(v: unknown): Record<string, number> {
  if (!isObj(v)) return {};
  return Object.fromEntries(Object.entries(v).filter(([k, x]) => k.length <= 81 && k.includes('|') && ms(x)).slice(0, 500).map(([k, x]) => [k, ms(x)]));
}

function cleanHabit(h: Record<string, unknown>, i: number): Habit {
  return withUnknown(
    {
      id: str(h.id, 40),
      color: isColor(h.color) ? str(h.color, 20) : HABIT_COLORS[i % HABIT_COLORS.length].id,
      name: cleanName(h.name, NAME.habit, 'Habit'),
      goal: int(h.goal, 1, 7, 7),
      mins: int(h.mins, 0, 600, 0),
      days: days(h.days),
      min: days(h.min, 1440),
      look: str(h.look, 40),
      arch: ms(h.arch),
      hide: ms(h.hide),
      ch: chapters(h.ch)
    },
    h,
    ['id', 'color', 'name', 'goal', 'mins', 'days', 'min', 'look', 'arch', 'hide', 'ch']
  );
}

/**
 * One note from saved data. Notes saved before the notebook had only a day, a line and the habit's *name*
 * ("Misc" for none); they keep their words and are matched to the habit with that name, if there still is one.
 */
function cleanNote(n: Record<string, unknown>, i: number, habits: Habit[], seenNotes: Set<string>): Note {
  const dd = typeof n.d === 'string' && DATE.test(n.d) ? n.d : '';
  const old = typeof n.id !== 'string';
  const byName = old ? habits.find((h) => h.name === n.h) : undefined;
  let id = str(n.id, 40) || 'n' + (dd.replace(/-/g, '') || 'old') + i;
  while (seenNotes.has(id)) id += 'x';
  seenNotes.add(id);
  const at = ms(n.at) || (dd ? new Date(+dd.slice(0, 4), +dd.slice(5, 7) - 1, +dd.slice(8, 10), 12).getTime() + i : 0);
  let t = str(n.t, NOTE_MAX).trim();
  let qa = cleanAnswers(n.qa);
  /* Saved before questions were lines: "This is a question" becomes a ?question? line, keeping its answer. */
  if (bool(n.q, false)) {
    const was = fromOldQuestion(t, { q: true, done: bool(n.done, false), a: str(n.a, NOTE_MAX), ad: ms(n.ad), snooze: typeof n.snooze === 'string' && DATE.test(n.snooze) ? n.snooze : '', at });
    t = was.t;
    qa = { ...was.qa, ...qa };
  }
  return withUnknown(
    {
      id,
      at,
      d: dd,
      h: old ? (byName?.id ?? '') : str(n.h, 40),
      hn: cleanName(old ? (n.h === 'Misc' ? '' : n.h) : n.hn, NAME.habit),
      t,
      qa,
      media: cleanNoteMedia(n.media),
      s: ms(n.s),
      m: int(n.m, 0, 1440, 0),
      adds: list(n.adds, 20).filter(isObj).map((x) => ({ t: str(x.t, NOTE_MAX).trim(), at: ms(x.at) })).filter((x) => x.t && x.at),
      from: cleanName(n.from, NAME.habit),
      c: str(n.c, 40)
    },
    n,
    ['id', 'at', 'd', 'h', 'hn', 't', 'qa', 'media', 's', 'm', 'adds', 'from', 'c', 'q', 'done', 'a', 'ad', 'snooze']
  );
}

/** A note's answers, by question key. */
function cleanAnswers(v: unknown): Record<string, Answer> {
  const out: Record<string, Answer> = {};
  if (!isObj(v)) return out;
  for (const [k, x] of Object.entries(v).slice(0, 100)) {
    if (!isObj(x) || k !== qKey(k) || !k) continue;
    out[k] = { a: str(x.a, NOTE_MAX), ad: ms(x.ad), snooze: typeof x.snooze === 'string' && DATE.test(x.snooze) ? x.snooze : '' };
  }
  return out;
}

/** A note's photos and videos: media keys of our own form only, each once. */
export const NOTE_MEDIA_ID = /^nte:[a-z0-9]{6,24}$/;
function cleanNoteMedia(v: unknown): NoteMedia[] {
  const seen = new Set<string>();
  return list(v, MEDIA_MAX)
    .filter(isObj)
    .map((x) => ({ id: str(x.id, 40), k: x.k === 'v' ? ('v' as const) : ('p' as const), s: int(x.s, 0, 86_400, 0) }))
    .filter((x) => NOTE_MEDIA_ID.test(x.id) && !seen.has(x.id) && (seen.add(x.id), true));
}

/** Recently deleted, checked like everything else. Things past TRASH_DAYS are dropped here, so they clear on opening. */
function cleanTrash(v: unknown, live: Habit[]): Trashed[] {
  const out: Trashed[] = [];
  const seen = new Set<string>();
  const now = Date.now();
  for (const [i, t] of list(v, KEEP_TRASH).entries()) {
    if (!isObj(t)) continue;
    const id = str(t.id, 40);
    const at = ms(t.at);
    if (!id || seen.has(id) || !at || !stillKept({ at }, now)) continue;
    if (t.kind === 'note' && isObj(t.note)) {
      const note = cleanNote(t.note, i, live, new Set());
      if (note.t && note.d && note.at) out.push({ id, at, kind: 'note', note });
    } else if (t.kind === 'habit' && isObj(t.habit)) {
      const habit = cleanHabit(t.habit, i);
      if (!habit.id || live.some((h) => h.id === habit.id)) continue;
      const into = str(t.into, 40);
      out.push({ id, at, kind: 'habit', habit, i: int(t.i, 0, 200, 0), link: bool(t.link, false), ...(into ? { into } : {}) });
    } else if (t.kind === 'session' && isObj(t.session)) {
      const x = t.session;
      const sAt = ms(x.at);
      const m = int(x.m, 0, 1440, 0);
      const sid = str(x.id, 40);
      if (!sid || !sAt || !m) continue;
      out.push({ id, at, kind: 'session', session: { id: sid, h: str(x.h, 40), at: sAt, m, added: bool(x.added, false) } });
    } else continue;
    seen.add(id);
  }
  return out.sort((a, b) => a.at - b.at);
}

/**
 * Light and dark themes. `skin` is the light theme and `skinDark` the dark one; each can be built in or made by
 * the person. Data from before dark mode had one theme: a dark one (Everscape) becomes the dark theme with Dark
 * mode on, a light one stays the light theme with Light mode, so nothing changes look on the update. New
 * installs follow the device.
 */
function looks(raw: Record<string, unknown>, skin: string, themes: MyTheme[]): Pick<AppState, 'skin' | 'skinDark' | 'dark'> {
  const light = (id: string) => SKINS.some((k) => k.id === id && !k.dark) || themes.some((t) => t.id === id && !t.dark);
  const dark = (id: string) => SKINS.some((k) => k.id === id && k.dark) || themes.some((t) => t.id === id && t.dark);
  const skinDark = str(raw.skinDark, 40);
  if (raw.dark === undefined) {
    if (dark(skin)) return { skin: 'bouquet', skinDark: skin, dark: 'dark' };
    return { skin: light(skin) ? skin : 'bouquet', skinDark: 'night', dark: 'light' };
  }
  return {
    skin: light(skin) ? skin : 'bouquet',
    skinDark: dark(skinDark) ? skinDark : 'night',
    dark: raw.dark === 'light' || raw.dark === 'dark' ? raw.dark : 'auto'
  };
}

/** Tasks: a name, the habit they belong to if it still exists (followed when it was merged into another), and when done. */
function cleanTasks(v: unknown, habitIds: Set<string>, moved: Record<string, { to: string }>): Task[] {
  const seen = new Set<string>();
  return list(v, 500)
    .filter(isObj)
    .flatMap((x) => {
      const id = str(x.id, 40);
      const name = cleanName(x.name, NAME.habit);
      if (!id || !name || seen.has(id)) return [];
      seen.add(id);
      let h = str(x.h, 40);
      for (let n = 0; n < 20 && h && moved[h] && !habitIds.has(h); n++) h = moved[h].to;
      return [withUnknown({ id, name, h: habitIds.has(h) ? h : '', at: int(x.at, 0, 8_000_000_000_000, 0), done: int(x.done, 0, 8_000_000_000_000, 0) }, x, ['id', 'name', 'h', 'at', 'done'])];
    });
}

export function sanitize(input: unknown): AppState {
  const d = defaults();
  if (!isObj(input)) return d;
  const raw: Record<string, unknown> = { ...input };
  delete raw._fp;
  delete raw._delta;
  delete raw._base;
  const remind = isObj(raw.remind) ? raw.remind : {};
  const run = isObj(raw.run) ? raw.run : {};
  const sound = isObj(raw.sound) ? raw.sound : {};
  const mineRaw = isObj(raw.mine) ? raw.mine : {};
  const mine: AppState['mine'] = {
    companions: myCompanions(mineRaw.companions).filter((c) => !isGone(c as never)),
    sounds: mySounds(mineRaw.sounds).filter((c) => !isGone(c as never)),
    themes: myThemes(mineRaw.themes).filter((c) => !isGone(c as never))
  };
  const ambient = str(sound.ambient, 40);
  const runMode: Mode = run.mode === 'short' || run.mode === 'long' ? run.mode : 'focus';
  /* A saved end time is only believable within a day either side of now. */
  const endAt = typeof run.endAt === 'number' && Math.abs(run.endAt - Date.now()) < 86_400_000 ? run.endAt : null;
  const dur = isObj(raw.dur) ? raw.dur : {};
  const habits: Habit[] = uniqueIds(list(raw.habits, 200).filter(isObj).map(cleanHabit), 'h').filter((h) => !isGone(h as never));
  const timers: SavedTimer[] = uniqueIds(list(raw.timers, 50).filter(isObj).map((t) => withUnknown({
    id: str(t.id, 40),
    name: cleanName(t.name, NAME.timer, 'Timer'),
    f: int(t.f, 1, 180, 25),
    s: int(t.s, 1, 60, 5),
    l: int(t.l, 1, 90, 15)
  }, t, ['id', 'name', 'f', 's', 'l'])), 't').filter((t) => !isGone(t as never));
  /* Notes: anything not a note is dropped, and every field is checked (cleanNote). */
  const seenNotes = new Set<string>();
  const notes: Note[] = (Array.isArray(raw.notes) ? raw.notes.slice(-KEEP_NOTES) : [])
    .filter(isObj)
    .map((n, i) => cleanNote(n, i, habits, seenNotes))
    .filter((n) => !isGone(n as never) && n.t && n.d && n.at)
    .sort((a, b) => a.at - b.at);
  const log: AppState['log'] = {};
  if (isObj(raw.log)) for (const [k, v] of Object.entries(raw.log)) if (DATE.test(k) && isObj(v)) log[k] = { min: int(v.min, 0, 1440, 0), n: int(v.n, 0, 999, 0) };
  /* Sessions keep only the fields we use, belong to a habit that exists (or to Misc), and end no later than tomorrow. */
  /* A habit in Recently deleted keeps its sessions, so restoring it brings them back. */
  const trash = cleanTrash(raw.trash, habits);
  const habitIds = new Set([...habits.map((h) => h.id), ...trashedHabitIds(trash)]);
  const seenSessions = new Set<string>();
  const sessions: Session[] = prune(
    /* The newest ones matter most, so a list that is too long loses its oldest end. */
    (Array.isArray(raw.sessions) ? raw.sessions.slice(-KEEP_SESSIONS * 2) : [])
      .filter(isObj)
      .map((x, i) => {
        const at = typeof x.at === 'number' && Number.isFinite(x.at) ? Math.round(x.at) : 0;
        /* Sessions saved before they had ids get one made from when they ended, which stays the same each time. */
        let id = str(x.id, 40) || 's' + at.toString(36) + (i % 36).toString(36);
        while (seenSessions.has(id)) id += 'x';
        seenSessions.add(id);
        const t = str(x.t, 40);
        return withUnknown({ id, h: str(x.h, 40), at, m: int(x.m, 0, 1440, 0), added: bool(x.added, false), ...(t ? { t } : {}) }, x, ['id', 'h', 'at', 'm', 'added', 't']);
      })
      .filter((x) => !isGone(x as never) && (x.h === '' || habitIds.has(x.h)) && x.at > 0 && x.at < Date.now() + 86_400_000 && x.m > 0)
      .sort((a, b) => a.at - b.at)
  );
  const skin = str(raw.skin, 40, d.skin);
  const labs = isObj(raw.labs) ? raw.labs : {};
  const lock = isObj(raw.lock) ? raw.lock : {};
  const look = str(raw.look, 40, 'default');
  /* A companion or outfit that exists: one that ships with the app, or one made on this device. */
  const lookIds = new Set([...LOOKS.map((l) => l.id), ...mine.companions.flatMap((c) => [c.id, ...c.outfits.map((o) => o.id)])]);
  for (const h of habits) if (!lookIds.has(h.look)) h.look = '';
  const moved = cleanMoved(raw.moved);
  let link = str(raw.link, 40);
  /* The picked habit may have been merged into another one (on another device): follow it there. */
  for (let n = 0; n < 20 && link && moved[link] && !habits.some((h) => h.id === link); n++) link = moved[link].to;
  const timerId = str(raw.timerId, 40);
  const tasks = cleanTasks(raw.tasks, habitIds, moved).filter((t) => !isGone(t as never));
  const taskNow = str(raw.task, 40);
  const durOf = (m: Mode, max: number) => int(dur[m], 1, max, d.dur[m]);
  return {
    ...looks(raw, skin, mine.themes),
    look: lookIds.has(look) ? look : 'default',
    petals: int(raw.petals, 0, 100_000_000, 0),
    dur: { focus: durOf('focus', 180), short: durOf('short', 60), long: durOf('long', 90) },
    habits,
    link: habits.some((h) => h.id === link) ? link : '',
    tasks,
    task: tasks.some((t) => t.id === taskNow && !t.done) ? taskNow : '',
    flip: bool(raw.flip, d.flip),
    count: int(raw.count, 0, 100_000_000, 0),
    log,
    sessions,
    pickDone: isObj(raw.pickDone) ? { d: str(raw.pickDone.d, 10), id: str(raw.pickDone.id, 40) } : { d: '', id: '' },
    notes,
    chime: bool(raw.chime, d.chime),
    sound: { chime: sound.chime === 'soft' ? 'soft' : 'bell', ambient: AMBIENTS.some((a) => a.id === ambient) || mine.sounds.some((x) => x.id === ambient) ? ambient : '', volume: int(sound.volume, 0, 100, 50), voice: bool(sound.voice, true), voiceVol: int(sound.voiceVol, 0, 100, 80), quiet: bool(sound.quiet, false) },
    you: cleanName(raw.you, NAME.short),
    mine,
    lastBonus: DATE.test(str(raw.lastBonus, 10)) ? str(raw.lastBonus, 10) : '',
    view: raw.view === 'grid' ? 'grid' : 'cal',
    rhythm: raw.rhythm === 'gentle' || raw.rhythm === 'custom' ? raw.rhythm : 'classic',
    /* The Timer is the default; Flowtime (counting up) became its ↑ Count up in 0.2.0. */
    style: raw.style === 'pomodoro' || raw.style === 'habit' ? raw.style : 'timer',
    plain: int(raw.plain, 1, 180, 30),
    breakMin: int(raw.breakMin, 1, 60, 5),
    timerId: timers.some((t) => t.id === timerId) ? timerId : '',
    timers,
    misc: days(raw.misc),
    onboarded: bool(raw.onboarded, false) || inferOnboarded(raw),
    remind: { on: bool(remind.on, false), time: /^([01]\d|2[0-3]):[0-5]\d$/.test(str(remind.time, 5)) ? str(remind.time, 5) : d.remind.time },
    onTop: bool(raw.onTop, false),
    tray: bool(raw.tray, true),
    news: typeof raw.news === 'string' && /^[0-9.]{1,16}$/.test(raw.news) ? raw.news : '',
    updLater: typeof raw.updLater === 'string' && /^[0-9A-Za-z.-]{1,24}$/.test(raw.updLater) ? raw.updLater : '',
    oldOk: str(raw.oldOk, 80),
    music: bool(raw.music, true),
    track: bool(raw.track, false),
    releaseUpdates: bool(raw.releaseUpdates, false),
    apps: appLog(raw.apps),
    run: {
      mode: runMode,
      left: int(run.left, 0, 180 * 60, durOf(runMode, 180) * 60),
      endAt,
      running: bool(run.running, false) && endAt !== null,
      up: bool(run.up, false),
      ...(typeof run.began === 'boolean' ? { began: bool(run.began, false) } : {})
    },
    trash,
    moved,
    apart: cleanApart(raw.apart),
    face: raw.face === 'flowers' || raw.face === 'ribbon' || raw.face === 'window' ? raw.face : 'slip',
    labs: { chapters: bool(labs.chapters, false), hold: bool(labs.hold, false), select: bool(labs.select, false) },
    lock: { on: bool(lock.on, true), chip: bool(lock.chip, true), private: bool(lock.private, false) },
    icon: ICONS.some((x) => x.id === raw.icon) ? (raw.icon as string) : ''
  };
}

/** The copy in the web view's storage: the plain-browser version's only copy, and the app's copy before it saved to a file. */
/** Read a saved document: migrate stamps, keep tombstones aside, and drop `_fp`. */
export function loadDocument(raw: unknown): AppState {
  const { body, tombs } = takeApart(raw);
  adoptBuried(tombs);
  const state = sanitize(body);
  baselineFrom(state);
  return state;
}

/**
 * Another device's document, cleaned like a backup, with tombstones and unknown fields put back.
 * `_fp` is not kept. Does not replace this device's tombstones.
 */
export function readSynced(text: string): SyncData {
  const raw = JSON.parse(text) as unknown;
  const stripped = stripFpDeep(raw);
  const { body, tombs } = takeApart(stripped);
  const state = sanitize(body);
  return retainUnknown(joinBag(syncedPart(state), tombs), stripped);
}

function load(): AppState {
  try {
    const text = localStorage.getItem(KEY);
    if (!text) {
      const fresh = defaults();
      baselineFrom(fresh);
      return fresh;
    }
    return loadDocument(JSON.parse(text));
  } catch {
    /* unreadable or blocked storage: start fresh */
    const fresh = defaults();
    baselineFrom(fresh);
    return fresh;
  }
}

const initialState = load();

/**
 * The whole saved state of the app. Components read it directly and call save() after changing it.
 * Storage is the webview's localStorage for now; swapping in a file (for own-folder sync) only touches this module.
 */
export const S = $state(initialState);

/** First-run finished: allow saving and mark this version as seen when nothing is on screen yet. */
export function completeOnboarding(): void {
  S.onboarded = true;
  storage.mayPersist = true;
  if (!S.news && !S.habits.length) S.news = NEWS_VERSION;
  save();
}

/** What the home-screen widget shows: today's minutes and the first few habits. */
/*
 * What the home-screen widgets show (Android: Widgets.kt reads it from widget.json). The timer adds its own
 * part through widgetHooks, since this file can't import the timer. Kept small: the bridge caps it at 16 KB.
 * The first fields (d, min, habits with name/done/week/goal) are what the original widget reads.
 */
export const widgetHooks: { timer: () => Record<string, unknown> } = { timer: () => ({}) };
/**
 * The parts of the summary that depend on the day, as they will look on `td`. For a day still to come nothing
 * new has been done yet, so this is what the widgets should show then if the app isn't opened in between.
 */
function widgetDay(td: string) {
  const sun = sundayOf(keyOf(td));
  const days = Array.from({ length: 7 }, (_, i) => day(addDays(sun, i)));
  const habits = activeHabits(S.habits).slice(0, 5).map((h) => ({
    id: h.id,
    name: h.name,
    color: colorHex(h.color),
    done: !!h.days[td],
    week: days.filter((k) => h.days[k]).length,
    goal: h.goal || 7,
    mins: h.mins,
    today: h.min[td] ?? 0,
    /* This week, Sunday first: 1 done, 0 not done, 2 still to come. */
    days: days.map((k) => (k > td ? 2 : h.days[k] ? 1 : 0))
  }));
  const next = habits.find((h) => !h.done && h.week < h.goal) ?? habits.find((h) => !h.done) ?? null;
  const p = S.pickDone.d === td ? null : pickFor(S.notes, td);
  const allDone = habits.length > 0 && habits.every((h) => h.done);
  return {
    d: td,
    min: S.log[td]?.min ?? 0,
    habits,
    next: next ? { id: next.id, name: next.name, color: next.color } : null,
    done: habits.filter((h) => h.done).length,
    hello2: allDone ? 'All done today ✿' : next ? `${next.name} next?` : 'Gently does it ✿',
    pick: p ? { text: p.note.t.slice(0, 200), kind: p.kind, book: S.habits.find((h) => h.id === p.note.h)?.name ?? '' } : null
  };
}

/** How many days after today the summary also holds, so the widgets can move on at midnight by themselves. */
export const WIDGET_AHEAD = 6;

export function widgetSummary() {
  const td = today();
  const c = companionOf(S.look);
  const hour = new Date().getHours();
  const hi = hour < 5 ? 'Up late' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const out = {
    v: 3,
    ...widgetDay(td),
    petals: S.petals,
    look: c.id,
    pal: c.name,
    you: S.you,
    hello: S.you ? `${hi}, ${S.you}` : hi,
    /* The Random note widget's handful for today (randomNote.ts). */
    notes: notePool(S.notes, S.habits, td),
    /* Widgets.kt swaps in the entry for the date it is when the app hasn't been opened since midnight. */
    ahead: Array.from({ length: WIDGET_AHEAD }, (_, i) => widgetDay(day(addDays(keyOf(td), i + 1)))),
    ...widgetHooks.timer()
  };
  /* Long names or notes can make it bigger than usual: first drop the far days (keep two), then notes, then the rest. */
  const size = () => new TextEncoder().encode(JSON.stringify(out)).length;
  while (out.ahead.length > 2 && size() > WIDGET_ROOM) out.ahead.pop();
  while (out.notes.length && size() > WIDGET_ROOM) out.notes.pop();
  while (out.ahead.length && size() > WIDGET_ROOM) out.ahead.pop();
  return out;
}
/** What widgetSummary aims to stay under, leaving room below the bridge's 16 KB cap. */
export const WIDGET_ROOM = 15 * 1024;

/*
 * Saving is batched: a burst of changes (typing a note, ticking several days, a timer finishing) is written once,
 * SAVE_WAIT ms after the last one, instead of rewriting everything on every tap. Anything waiting is written at
 * once when the app goes to the background or the window closes, so nothing is lost when the phone puts it away.
 */
const SAVE_WAIT = 300;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let persistPaused = 0;
let persistMediaHold = 0;
let pendingFlush = false;

function tryPendingFlush(): void {
  if (pendingFlush && persistMediaHold === 0) {
    pendingFlush = false;
    void saveNow();
  }
}

/** Hold off disk writes until backup media is restored. Call mediaReady() after media, then end() and saveNow(true). */
export function pausePersist(): { end: () => void; mediaReady: () => void } {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  persistPaused++;
  persistMediaHold++;
  return {
    mediaReady: () => {
      persistMediaHold = Math.max(0, persistMediaHold - 1);
      tryPendingFlush();
    },
    end: () => {
      persistPaused = Math.max(0, persistPaused - 1);
      tryPendingFlush();
    }
  };
}

/*
 * Where the data lives. In the app (Android and desktop) it is a file in the app's own private folder.
 * A save is never half-written. The plain browser version keeps it in the
 * web view's storage. `ready` turns true once the saved data has been read in; the page shows nothing before.
 * `failed` turns true when the last save didn't go through, so the page can say so instead of losing work quietly.
 * `low` turns true well *before* that can happen: when the device is running out of room, or the data itself is
 * nearing the most the file may hold. `lowSeen` hides that early warning until the next time the app opens.
 */
export const storage = $state({
  ready: !inApp(),
  failed: false,
  low: false,
  lowSeen: false,
  room: null as number | null,
  mayPersist: mayPersistState(initialState.onboarded)
});

/* The most the data file may hold (fuwa_core::state MAX_BYTES), and when to start warning. */
const FILE_MAX = 64_000_000;
const ROOM_MIN = 300_000_000;
/**
 * Whether to warn early. The device is "getting full" below 300 MB free, or below five times the size of the
 * data (a save needs room for a new copy next to the old one, and other apps need room too). The data is
 * "getting big" past 80% of what the file may hold.
 */
export function lowOnRoom(room: number | null, size: number): boolean {
  if (size > FILE_MAX * 0.8) return true;
  return room !== null && room < Math.max(ROOM_MIN, size * 5);
}
let toFile = false;
/* File saves finish in the order they were asked for, so an older save can never land after a newer one. */
let queue: Promise<void> = Promise.resolve();

/**
 * Read the saved data in. Call once before anything else uses S. The first time the app opens with this
 * version, there is no file yet: the data already in the web view's storage is written to the file, and only
 * once that has worked is the old copy removed. If the file can't be used at all, the old storage carries on.
 */
export async function openStorage(): Promise<void> {
  if (!inApp() || storage.ready) {
    storage.ready = true;
    return;
  }
  try {
    const text = await loadStateFile();
    toFile = true;
    /* How much room is left only matters for a warning, so the app doesn't wait for it to open. */
    const size = text?.length ?? 0;
    storageRoom()
      .then((room) => {
        storage.room = room;
        storage.low = lowOnRoom(room, size);
      })
      .catch(() => {
        storage.low = lowOnRoom(null, size);
      });
    if (text !== null) Object.assign(S, loadDocument(JSON.parse(text)));
    else if (mayPersistState(S.onboarded) && (await saveStateFile(JSON.stringify(S))).ok) {
      try {
        localStorage.removeItem(KEY);
      } catch {
        /* nothing to tidy */
      }
    }
  } catch {
    /* No file storage here (an older app shell, or the folder can't be read): keep using the web view's storage. */
    toFile = false;
  }
  storage.mayPersist = mayPersistState(S.onboarded);
  storage.ready = true;
  if (wroteEarly && storage.mayPersist) write();
}

let wroteEarly = false;

function write(): void {
  /* Nothing is written before the saved data has been read in, or it could overwrite it with defaults. */
  if (!storage.ready) {
    wroteEarly = true;
    return;
  }
  /* Stamp what changed, put tombstones back, and never write the sync fingerprint. */
  stampLive(S);
  const snap = $state.snapshot(S) as AppState;
  sawDocument(joinBag(snap));
  const text = JSON.stringify(stripFpDeep(joinBag(snap)));
  if (toFile) {
    queue = queue.then(async () => {
      const r = await saveStateFile(text);
      storage.failed = !r.ok;
      if (r.ok) {
        storage.room = r.room;
        storage.low = lowOnRoom(r.room, text.length);
      }
    });
    return;
  }
  try {
    localStorage.setItem(KEY, text);
    storage.failed = false;
    /* The plain browser version keeps a few MB at most; warn past about 4 MB of data. */
    storage.low = text.length > 4_000_000;
  } catch {
    /* Full or blocked: the session still works, but say so. */
    storage.failed = true;
  }
}

/** Told after every change the person makes (save()), e.g. to sync soon. Saves made by a sync itself use saveNow. */
const changeHooks: (() => void)[] = [];
export function onChange(f: () => void): () => void {
  changeHooks.push(f);
  return () => changeHooks.splice(changeHooks.indexOf(f), 1);
}

/* Every name typed anywhere is cleaned before it's kept (names.ts). */
function tidyNames(): void {
  for (const h of S.habits) {
    tidy(h, 'name', NAME.habit, 'Habit');
    for (const c of h.ch) if (c.name) tidy(c, 'name', NAME.chapter, 'Chapter');
  }
  for (const t of S.timers) tidy(t, 'name', NAME.timer, 'Timer');
  for (const c of S.mine.companions) {
    tidy(c, 'name', NAME.short, 'My companion');
    tidy(c, 'desc', NAME.desc, '');
    for (const o of c.outfits) tidy(o, 'name', NAME.short, 'Outfit');
  }
  for (const x of S.mine.themes) tidy(x, 'name', NAME.short, 'My theme');
  for (const x of S.mine.sounds) tidy(x, 'name', NAME.sound, 'My sound');
  if (S.you !== cleanName(S.you, NAME.short)) S.you = cleanName(S.you, NAME.short);
}

function persistBlocked(): boolean {
  return persistMediaHold > 0;
}

function beforeSave(): void {
  if (!storage.ready || !storage.mayPersist) return;
  tidyNames();
  for (const f of changeHooks) f();
  pushWidget(widgetSummary);
  pushBackup(() => ({ day: today(), data: exportBackup() }));
}

export function save(): void {
  if (!storage.ready || !storage.mayPersist || persistBlocked()) return;
  beforeSave();
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, SAVE_WAIT);
}

/** Write any change still waiting, now. Called when the app is hidden or closed, and before reading the saved copy. */
export function flushSave(): void {
  if (persistBlocked()) {
    pendingFlush = true;
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    return;
  }
  if (!saveTimer) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  write();
}

/** Write everything now and wait until it's saved (sync needs both devices to have saved before moving on). */
export async function saveNow(afterRestore = false): Promise<boolean> {
  if (persistBlocked()) return false;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  pendingFlush = false;
  if (afterRestore && storage.ready && storage.mayPersist) {
    tidyNames();
    for (const f of changeHooks) f();
    pushBackup(() => ({ day: today(), data: exportBackup() }));
  }
  write();
  pushWidget(widgetSummary);
  await queue;
  return storage.ready && !storage.failed;
}

if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushSave();
  });
  window.addEventListener('pagehide', flushSave);
  window.addEventListener('beforeunload', flushSave);
}

/* ---------- backup and restore ---------- */

/* Backups can hold years of notes now that the data is a file; this only stops something absurd. */
const BACKUP_MAX = 60_000_000;

/** Everything the app has saved, as text the user can keep anywhere. The live timer is left out. */
export function exportBackup(): string {
  /* The live timer and Recently deleted are left out: a backup is what you'd want back, not what you threw away. */
  const { run: _run, trash: _trash, ...data } = $state.snapshot(S) as AppState;
  return JSON.stringify({ app: 'fuwa-focus', version: 1, exported: new Date().toISOString(), data });
}

/** Read backup text. Returns the cleaned state, or null when the text is not one of our backups. */
export function parseBackup(text: string): AppState | null {
  if (text.length > BACKUP_MAX) return null;
  try {
    const raw = JSON.parse(text);
    if (!isObj(raw) || raw.app !== 'fuwa-focus' || !isObj(raw.data)) return null;
    return sanitize(raw.data);
  } catch {
    return null;
  }
}

/** Replace everything on this device with a parsed backup. */
export function restoreBackup(next: AppState): void {
  Object.assign(S, next, { onboarded: true, run: defaults().run });
  completeOnboarding();
}
