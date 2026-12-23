import type { FuwaMeta } from '@fuwa/core/merge';
import type { Timbre } from './audio';

export type Mode = 'focus' | 'short' | 'long';
export type Rhythm = 'classic' | 'gentle' | 'custom';
/** How a focus session is timed. See STYLES in styles.ts for what each one means. */
export type Style = 'pomodoro' | 'timer' | 'habit';

export interface Habit {
  id: string;
  name: string;
  /** How many times a week the habit should happen (7 = every day). */
  goal: number;
  /** Id of the habit's colour in colors.ts. */
  color: string;
  /** Minutes a day that count as done (0 = no minute target: any finished session ticks the day). */
  mins: number;
  /** Times the day was done, keyed by local date "YYYY-MM-DD". With a minute target, a day only lands here once the minutes are reached (or it is ticked by hand). */
  days: Record<string, number>;
  /** Minutes focused on this habit per day, from finished timer sessions. */
  min: Record<string, number>;
  /** The companion who keeps you company while this habit is picked; '' = your usual one (S.look). */
  look: string;
  /** When the habit was archived (ms), or 0 while it is in use. Archived habits keep their history but leave Today and the widgets. */
  arch: number;
  /** When its notebook was hidden from the Notebook shelf (ms), or 0. It still opens from "Hidden notebooks" and still gets notes. */
  hide: number;
  /** Chapters (an experimental feature): newest last. See chapters.ts. */
  ch: Chapter[];
}

/**
 * A chapter of a habit, like "Book 2". A dated chapter runs from its day until the next one starts. A chapter
 * made by merging another notebook in (`merged`) has no dates: it holds exactly the notes moved into it.
 */
export interface Chapter {
  id: string;
  name: string;
  /** Day key it starts on. */
  from: string;
  merged: boolean;
}

/** One finished focus session: which habit ('' = none, shown as Misc), when it ended (ms), and its minutes. */
export interface Session {
  /** Stable id, so one session can be edited or deleted later. */
  id: string;
  h: string;
  at: number;
  m: number;
  /** Added by hand afterwards rather than timed (shown as "added afterwards"; earns no petals). */
  added: boolean;
  /** The task this session was for (tasks.ts), when one was picked. */
  t?: string;
}

/**
 * Something to finish once, like "Lab 4" (tasks.ts). It can belong to a habit (`h`): sessions for it then count
 * toward that habit and its notes go in that habit's notebook. `done` is when it was ticked off (ms), or 0.
 */
export interface Task {
  id: string;
  name: string;
  h: string;
  at: number;
  done: number;
}

export interface SavedTimer {
  id: string;
  name: string;
  /** Focus, short break and long break lengths in minutes. */
  f: number;
  s: number;
  l: number;
}

/**
 * A note in the notebook (notes.ts). A question (q) stays open until answered (done); its answer (a, may be
 * empty) is kept on the same note. Notes written after a session remember it (s: when it ended, m: minutes).
 */
/** The answer to one question in a note (a line that starts and ends with "?"). `ad`: when answered (ms; 0 = open). */
export interface Answer {
  a: string;
  ad: number;
  /** "Not yet": not asked about again before this day. */
  snooze: string;
}

/** A photo or video kept with a note. `id` is its media key (nte:…); a video also has a still picture at `id + '.p'`. */
export interface NoteMedia {
  id: string;
  /** 'v' for a video, 'p' for a photo. */
  k: 'p' | 'v';
  /** A video's length in seconds (0 for photos). */
  s: number;
}

export interface Note {
  id: string;
  /** When it was written (ms) and that day's key. */
  at: number;
  d: string;
  /** The habit's id ('' for none) and its name at the time, kept in case the habit is deleted. */
  h: string;
  hn: string;
  /** The note itself, in Markdown. A line that starts and ends with "?" is a question (notes.ts questionsOf). */
  t: string;
  /** Answers to the note's questions, by question (qKey). */
  qa: Record<string, Answer>;
  /** Photos and videos, in the order they were added. */
  media: NoteMedia[];
  s: number;
  m: number;
  /** "Add to it": later thoughts, each dated. */
  adds: { t: string; at: number }[];
  /** Moved here from another notebook: that notebook's name, shown as a small "from …" tag. '' otherwise. */
  from: string;
  /** The chapter it was moved into when a notebook was merged as a chapter; '' = goes by its date. */
  c: string;
}

export interface AppState {
  skin: string;
  /** The companion or outfit in use: a built-in id, or the id of one of `mine.companions`. */
  look: string;
  /** Collected for fun: one per focused minute. Nothing is bought with them. */
  petals: number;
  dur: Record<Mode, number>;
  habits: Habit[];
  /** Id of the habit the next focus session counts toward, or ''. */
  link: string;
  /** Things to finish once (tasks.ts). */
  tasks: Task[];
  /** This device: the task the next focus session is for, or ''. It only counts while `link` is that task's habit. */
  task: string;
  flip: boolean;
  /** Focus sessions finished, used to place the long break. */
  count: number;
  log: Record<string, { min: number; n: number }>;
  /** Finished focus sessions, oldest first, kept for about a year (together.ts). Days from before these were kept only have totals. */
  sessions: Session[];
  /** Hana's pick in the notebook that was already dealt with today, so it isn't offered again until tomorrow. */
  pickDone: { d: string; id: string };
  notes: Note[];
  chime: boolean;
  /** Which chime plays, which background sound plays during focus ('' = none; a built-in id or one of `mine.sounds`), the background volume 0..100, and whether the companion makes their own sounds ("voice"). */
  sound: { chime: 'bell' | 'soft'; ambient: string; volume: number; voice: boolean; voiceVol: number; quiet: boolean };
  /** What companions call you when a line has {you} in it; '' leaves it out. */
  you: string;
  /** Companions and sounds made on this device. Their pictures and audio are files in IndexedDB (mine.svelte.ts), not in here. */
  mine: { companions: MyCompanion[]; sounds: MySound[]; themes: MyTheme[] };
  /** The day the long-break count last started over. It starts fresh each day. */
  lastBonus: string;
  /** How "Edit" shows the habits: week calendars or the 17-week grid. (The look back that used to be a third view is under All together > Looking back.) */
  view: 'cal' | 'grid';
  rhythm: Rhythm;
  /** How sessions are timed, the length of the simple timer in minutes, and the break length (minutes) outside Pomodoro. */
  style: Style;
  plain: number;
  breakMin: number;
  timerId: string;
  timers: SavedTimer[];
  /** Focus sessions finished with no habit picked, per day. Shown as the built-in Misc card. */
  misc: Record<string, number>;
  /** False until the first-run question has been answered or skipped. */
  onboarded: boolean;
  /** Optional daily reminder notification at a local "HH:MM". */
  remind: { on: boolean; time: string };
  /** Desktop app: keep the window above other windows. */
  onTop: boolean;
  /** Windows: closing the window keeps the app running in the tray, ready for the phone (pc.rs). */
  tray: boolean;
  /** The version whose "What's new" this device has shown (whatsNew.ts). '' before the first. */
  news: string;
  /** This device: the newer version whose banner got "Later" (it comes back for an even newer one), and the older device and version whose banner got "OK" ("name|version"). */
  updLater: string;
  oldOk: string;
  /** Desktop and Android: show the music strip when another program is playing something. */
  music: boolean;
  /** Off unless switched on: record which programs are in front during focus sessions. Desktop and Android. */
  track: boolean;
  /** Windows, off unless switched on: Settings may check this app's GitHub releases for a signed update. */
  releaseUpdates: boolean;
  /** Seconds per program per day while focusing: { "2026-11-16": { chrome: 1260 } }. Only filled when `track` is on. */
  apps: Record<string, Record<string, number>>;
  /**
   * The timer as of the last change, so a session survives the app being closed or put to sleep.
   * endAt is the clock time (ms) the running stretch finishes, or null while paused.
   */
  /** `up`: the session counts up (simple timer's Count up). */
  run: { mode: Mode; left: number; endAt: number | null; running: boolean; up?: boolean; began?: boolean };
  /** Habits merged into another one, by the merged habit's id (habitMerge.ts). Kept so a sync can finish the merge on every device. */
  moved: Record<string, Moved>;
  /** Pairs of same-named habits the person chose to keep separate ("idA|idB", sorted), with when. */
  apart: Record<string, number>;
  /** Recently deleted: notes, habits and sessions wait here for TRASH_DAYS before they are gone (trash.ts). Oldest first. Never in backups. */
  trash: Trashed[];
  /** Light or dark: follow the device, or always one. `skin` is the light theme, `skinDark` the dark one (built-in ids or a MyTheme id). */
  dark: 'auto' | 'light' | 'dark';
  /** The Timer's look: the paper slip with its stamp (since 0.4.0), a bookmark ribbon, a round window, or the first
   * one, a ticket among flowers. (The flip calendar was dropped in 0.6.1; it turns back into the slip.) */
  face: 'slip' | 'ribbon' | 'window' | 'flowers';
  skinDark: string;
  /** Experimental features that are switched on. (Merging notebooks and habits left the lab in 0.4.0.) */
  labs: { chapters: boolean; hold: boolean; select: boolean };
  /** Android: show the running timer on the lock screen, as a status-bar chip (Android 16), and whether to hide the habit's name there. */
  lock: { on: boolean; chip: boolean; private: boolean };
  /** Android: the app icon picked (icons.ts id), '' = the usual one. */
  icon: string;
}

/**
 * Something deleted, kept for a while so it can be restored. `at` is when it was deleted (ms).
 * A habit remembers where it stood in the list and whether the timer was linked to it.
 */
/**
 * One habit merged into another. `days`/`min` are what the habit held when it was merged (already added to `to`),
 * so a later sync only adds what changed since. The rest is what Undo needs to put things back.
 */
export interface Moved {
  to: string;
  at: number;
  days: Record<string, number>;
  min: Record<string, number>;
  /** Sessions and notes that moved over. */
  sess: string[];
  notes: { id: string; hn: string; from: string; c: string }[];
  /** The kept habit's name before, when it took the merged habit's name ('' = unchanged). */
  toName: string;
}

export type Trashed =
  | { id: string; at: number; kind: 'note'; note: Note }
  | { id: string; at: number; kind: 'habit'; habit: Habit; i: number; link: boolean; into?: string }
  | { id: string; at: number; kind: 'session'; session: Session };

/**
 * A theme someone made (theme maker). Four colours; everything else is worked out from them (themes.ts).
 * `dark` is true when the background is dark, which decides whether it is offered as a light or a dark theme.
 */
/** Sync metadata. A tombstone may carry only `id`, `mod` and `_fuwa`. It is not shown. */
export interface Habit { mod?: number; _fuwa?: FuwaMeta }
export interface Chapter { mod?: number; _fuwa?: FuwaMeta }
export interface Session { mod?: number; _fuwa?: FuwaMeta }
export interface Task { mod?: number; _fuwa?: FuwaMeta }
export interface SavedTimer { mod?: number; _fuwa?: FuwaMeta }
export interface Note { mod?: number; _fuwa?: FuwaMeta }
export interface MyCompanion { mod?: number; _fuwa?: FuwaMeta }
export interface MySound { mod?: number; _fuwa?: FuwaMeta }
export interface MyTheme { mod?: number; _fuwa?: FuwaMeta }

export interface MyTheme {
  id: string;
  name: string;
  bg: string;
  card: string;
  accent: string;
  mark: string;
  dark: boolean;
}

/** A background sound someone added from a file. The audio itself is stored under the media key "snd:<id>". */
export interface MySound {
  id: string;
  name: string;
}

/**
 * A companion made in the app. Pictures are stored as "img:<id>:<slot>" and voice clips as "voc:<id>:<phrase>";
 * `pics` and `voice` list which of those exist. Anything missing falls back: pictures to the main one ("open"),
 * lines and voice to Hana's.
 */
export interface MyCompanion {
  id: string;
  name: string;
  desc: string;
  sound: Timbre;
  /** Up to MAX_LINES phrases per moment (see lines.ts). A moment left out uses Hana's. */
  lines: Partial<Record<string, string[]>>;
  pics: string[];
  voice: string[];
  /** Length in seconds of each voice clip, to show beside it. */
  clipSecs: Partial<Record<string, number>>;
  /**
   * Advanced: the picture and sound chosen for a moment, where they differ from the usual match.
   * pic is a slot ("cheer"); sound is "notes", "silent", or the phrase whose clip plays ("done").
   */
  moments: Partial<Record<string, { pic?: string; sound?: string }>>;
  /** With several lines for a moment: say them in turn, or pick one at random. */
  order: 'turns' | 'random';
  /** True for a companion opened from someone's shared file (listed under "From friends"). */
  shared: boolean;
  /** Changes of clothes: their own four faces (stored as "img:<outfit id>:<face>"); everything else from the companion. */
  outfits: MyOutfit[];
}

export interface MyOutfit {
  id: string;
  name: string;
  pics: string[];
}
