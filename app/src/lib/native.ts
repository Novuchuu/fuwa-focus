/*
 * Everything that needs the native app shell: notifications and the home-screen widget's data.
 * In a plain browser (the web version, or `npm run dev`) every function here quietly does nothing.
 */
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { cancel, isPermissionGranted, requestPermission, Schedule, sendNotification } from '@tauri-apps/plugin-notification';
import { notificationFeedback } from '@tauri-apps/plugin-haptics';
import { writeText } from '@tauri-apps/plugin-clipboard-manager';
import type { SyncNote } from '@fuwa/core/syncCheck';

export const inApp = (): boolean => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

/**
 * Phones and the desktop app differ in what the shell can do. A phone can schedule a notification for later,
 * has a tilt sensor and a home-screen widget. The desktop app cannot schedule (the plugin would post the
 * notification at once), but it has a window: a title in the taskbar and keep-on-top.
 */
export const onPhone = (): boolean => typeof navigator !== 'undefined' && /Android|iPhone|iPad/i.test(navigator.userAgent);
export const onDesktopApp = (): boolean => inApp() && !onPhone();

/** Fixed notification ids, so each kind replaces its own earlier one. */
const END_ID = 1;
const REMINDER_ID = 2;

/** Ask for notification permission if it has not been granted yet. Call from a tap. */
export async function allowNotifications(): Promise<boolean> {
  if (!inApp()) return false;
  try {
    return (await isPermissionGranted()) || (await requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

const drop = async (id: number) => {
  try {
    await cancel([id]);
  } catch {
    /* nothing was pending */
  }
};

interface ExactAlarmBridge {
  canSchedule(): boolean;
  hintNeeded?(): boolean;
  openSettings?(): void;
}

/** Android: exact alarms for timer notifications when the OS allows (USE_EXACT_ALARM / canScheduleExactAlarms). */
function phoneExactAlarmOk(): boolean {
  if (!onPhone()) return true;
  const b = (globalThis as unknown as { FuwaExactAlarm?: ExactAlarmBridge }).FuwaExactAlarm;
  if (!b) return true;
  try {
    return !!b.canSchedule();
  } catch {
    return false;
  }
}

/** Android: show settings hint only on API 31–32 when exact alarms were revoked (not on API 33+). */
export function exactAlarmHintNeeded(): boolean {
  if (!onPhone()) return false;
  const b = (globalThis as unknown as { FuwaExactAlarm?: ExactAlarmBridge }).FuwaExactAlarm;
  if (!b?.hintNeeded) return false;
  try {
    return !!b.hintNeeded();
  } catch {
    return false;
  }
}

/** Android: open system settings to allow exact alarms for session-end and daily reminders. */
export function openExactAlarmSettings(): void {
  if (!onPhone()) return;
  try {
    (globalThis as unknown as { FuwaExactAlarm?: ExactAlarmBridge }).FuwaExactAlarm?.openSettings?.();
  } catch {
    /* optional */
  }
}

/**
 * Tell Android to post a notification when the running session ends. Android delivers it even while the
 * app is in the background or the screen is off, which a timer inside the page cannot do by itself.
 */
export async function scheduleEnd(at: number, title: string, body: string): Promise<void> {
  if (!inApp() || !onPhone()) return;
  await drop(END_ID);
  try {
    if (at > Date.now() + 1000 && (await isPermissionGranted())) {
      const allowWhileIdle = phoneExactAlarmOk();
      sendNotification({ id: END_ID, title, body, schedule: Schedule.at(new Date(at), false, allowWhileIdle) });
    }
  } catch {
    /* notifications are a convenience; the timer still works without them */
  }
}

export async function cancelEnd(): Promise<void> {
  if (inApp() && onPhone()) await drop(END_ID);
}

/** Desktop only: post a notification right now. Used when a session ends while the window is in the background. */
export async function notifyNow(title: string, body: string): Promise<void> {
  if (!onDesktopApp()) return;
  try {
    if (await isPermissionGranted()) sendNotification({ title, body });
  } catch {
    /* see scheduleEnd */
  }
}

/** What another program on this device is playing, as the system reports it. */
export interface Playing {
  title: string;
  artist: string;
  playing: boolean;
  /** The program doing the playing, as the system names it, e.g. "chrome.exe". */
  source: string;
}

interface PhoneMedia {
  allowed(): boolean;
  ask(): void;
  now(): string;
  act(what: string): boolean;
  open(): boolean;
}
interface PhoneUsage {
  allowed(): boolean;
  ask(): void;
  front(): string;
}
function phoneMedia(): PhoneMedia | null {
  const b = (globalThis as unknown as { FuwaMedia?: PhoneMedia }).FuwaMedia;
  return b && typeof b.now === 'function' ? b : null;
}
function phoneUsage(): PhoneUsage | null {
  const b = (globalThis as unknown as { FuwaUsage?: PhoneUsage }).FuwaUsage;
  return b && typeof b.front === 'function' ? b : null;
}

/** Android: whether notification access is on. Null when this isn't the phone app. */
export function phoneMediaAllowed(): boolean | null {
  const b = phoneMedia();
  if (!b) return null;
  try {
    return !!b.allowed();
  } catch {
    return false;
  }
}
/** Opens Android's notification-access page. The page explains it before calling this. */
export function openPhoneMediaAccess(): void {
  try {
    phoneMedia()?.ask();
  } catch {
    /* this phone has no such page */
  }
}
/** Android: whether usage access is on. Null when this isn't the phone app. */
export function phoneUsageAllowed(): boolean | null {
  const b = phoneUsage();
  if (!b) return null;
  try {
    return !!b.allowed();
  } catch {
    return false;
  }
}
/** Opens Android's usage-access page. The page explains it before calling this. */
export function openPhoneUsageAccess(): void {
  try {
    phoneUsage()?.ask();
  } catch {
    /* this phone has no such page */
  }
}

function playingFrom(raw: string): Playing | null {
  let p: Partial<Playing>;
  try {
    p = JSON.parse(raw) as Partial<Playing>;
  } catch {
    return null;
  }
  if (!p || typeof p.title !== 'string') return null;
  return {
    title: p.title.slice(0, 120),
    artist: String(p.artist ?? '').slice(0, 80),
    playing: !!p.playing,
    source: String(p.source ?? '').slice(0, 40)
  };
}

/** The system's current media player, or null when nothing has one open or access is off. */
export async function mediaNow(): Promise<Playing | null> {
  const phone = phoneMedia();
  if (phone) {
    try {
      if (!phone.allowed()) return null;
      const raw = phone.now();
      return raw ? playingFrom(raw) : null;
    } catch {
      return null;
    }
  }
  if (!onDesktopApp()) return null;
  try {
    const p = await invoke<Playing | null>('media_now');
    return p && typeof p.title === 'string' ? { title: p.title.slice(0, 120), artist: String(p.artist ?? '').slice(0, 80), playing: !!p.playing, source: String(p.source ?? '').slice(0, 120) } : null;
  } catch {
    return null;
  }
}

/** Press play/pause, next or previous on the system's current media player. */
export async function mediaAct(what: 'toggle' | 'next' | 'prev'): Promise<void> {
  const phone = phoneMedia();
  if (phone) {
    try {
      if (phone.allowed()) phone.act(what);
    } catch {
      /* no player to control */
    }
    return;
  }
  if (!onDesktopApp()) return;
  try {
    await invoke('media_act', { what });
  } catch {
    /* no player to control */
  }
}

/** Bring the program that is playing to the front. */
export async function mediaOpen(): Promise<void> {
  const phone = phoneMedia();
  if (phone) {
    try {
      if (phone.allowed()) phone.open();
    } catch {
      /* nothing to open */
    }
    return;
  }
  if (!onDesktopApp()) return;
  try {
    await invoke('media_open');
  } catch {
    /* nothing to open */
  }
}

/** Whether this copy can rebuild itself from the project folder on this PC, and whether the source is newer. */
export interface UpdateInfo {
  available: boolean;
  newer: boolean;
  /** Seconds since 1970. */
  built: number;
  changed: number;
}
export async function updateInfo(): Promise<UpdateInfo | null> {
  if (!onDesktopApp()) return null;
  try {
    const u = await invoke<UpdateInfo>('update_info');
    return u && u.available ? { available: true, newer: !!u.newer, built: Number(u.built) || 0, changed: Number(u.changed) || 0 } : null;
  } catch {
    return null;
  }
}
/** Opens the updater window; the app closes itself so it can be replaced. Resolves false if it could not start. */
export async function updateStart(): Promise<boolean> {
  if (!onDesktopApp()) return false;
  try {
    return !!(await invoke<boolean>('update_start'));
  } catch {
    return false;
  }
}

/** A signed GitHub release newer than this copy, or null when there isn't one. `error` is a sentence to show. */
export async function releaseCheck(): Promise<{ offer: { version: string; notes: string } | null; error: string }> {
  if (!onWindowsApp()) return { offer: null, error: '' };
  try {
    const o = await invoke<{ version: string; notes: string } | null>('release_check');
    if (!o) return { offer: null, error: '' };
    const version = String(o.version ?? '').slice(0, 32);
    if (!/^\d+\.\d+\.\d+([.-][0-9A-Za-z.-]+)?$/.test(version)) {
      return { offer: null, error: "That release didn't look right, so nothing was downloaded." };
    }
    return { offer: { version, notes: String(o.notes ?? '').slice(0, 600) }, error: '' };
  } catch (e) {
    const msg = typeof e === 'string' ? e : '';
    return { offer: null, error: msg.slice(0, 240) || "Couldn't check for updates." };
  }
}

/** Download and install the signed release. Resolves an error sentence, or hangs while the app closes to install. */
export async function releaseInstall(): Promise<string> {
  if (!onWindowsApp()) return '';
  try {
    await invoke('release_install');
    return '';
  } catch (e) {
    const msg = typeof e === 'string' ? e : '';
    return msg.slice(0, 240) || "The update couldn't be installed.";
  }
}

/** The name of the program in front (a file name on Windows, an app label on Android), or null. */
export async function frontApp(): Promise<string | null> {
  const usage = phoneUsage();
  if (usage) {
    try {
      if (!usage.allowed()) return null;
      const n = usage.front();
      return typeof n === 'string' && n.trim() ? n.trim().slice(0, 60) : null;
    } catch {
      return null;
    }
  }
  if (!onDesktopApp()) return null;
  try {
    const n = await invoke<string | null>('front_app');
    return typeof n === 'string' && n ? n.slice(0, 60) : null;
  } catch {
    return null;
  }
}

let lastTitle = '';
/** The remaining time in the browser tab and, in the desktop app, in the title bar and taskbar. */
export function setWindowTitle(text: string): void {
  if (text === lastTitle || typeof document === 'undefined') return;
  lastTitle = text;
  document.title = text;
  if (onDesktopApp()) getCurrentWindow().setTitle(text).catch(() => {});
}

/** Desktop only: keep the window above other windows, like a small clock on the desk. */
export function keepOnTop(on: boolean): void {
  if (onDesktopApp()) getCurrentWindow().setAlwaysOnTop(on).catch(() => {});
}

/** Daily reminder at a local "HH:MM". Replaces any earlier one; off removes it. */
export async function setReminder(on: boolean, time: string): Promise<void> {
  if (!inApp() || !onPhone()) return;
  await drop(REMINDER_ID);
  if (!on) return;
  const [hour, minute] = time.split(':').map(Number);
  try {
    if (await isPermissionGranted()) {
      const allowWhileIdle = phoneExactAlarmOk();
      sendNotification({
        id: REMINDER_ID,
        title: 'Fuwa Focus',
        body: 'A few focused minutes today? Your habits are waiting.',
        schedule: Schedule.interval({ hour, minute }, allowWhileIdle)
      });
    }
  } catch {
    /* see scheduleEnd */
  }
}

let backupTimer: ReturnType<typeof setTimeout> | undefined;
let lastBackup = 0;
/**
 * Desktop only: keep today's automatic backup file up to date. Written a few seconds after a change and
 * then at most every ten minutes, into the app's own data folder.
 */
export function pushBackup(build: () => { day: string; data: string }): void {
  if (!onDesktopApp()) return;
  clearTimeout(backupTimer);
  const wait = Math.max(5000, lastBackup + 600_000 - Date.now());
  backupTimer = setTimeout(() => {
    lastBackup = Date.now();
    invoke('save_backup', build()).catch(() => {});
  }, wait);
}

/* ---------- the app's saved data, as a file ---------- */

/** The saved data from the app's own data folder; null on a first start. Throws if the file can't be read. */
export async function loadStateFile(): Promise<string | null> {
  const text = await invoke<string | null>('load_state');
  return typeof text === 'string' ? text : null;
}

/**
 * Write the saved data. `ok` is false if it couldn't be written (no space, say); `room` is the space left on the
 * device afterwards in bytes, or null when the device won't say.
 */
export async function saveStateFile(data: string): Promise<{ ok: boolean; room: number | null }> {
  try {
    const room = await invoke<number | null>('save_state', { data });
    return { ok: true, room: typeof room === 'number' && Number.isFinite(room) ? room : null };
  } catch {
    return { ok: false, room: null };
  }
}

/** Notes being written (drafts.svelte.ts): a small file of their own. null when there is none. */
export async function loadDraftFile(): Promise<string | null> {
  const text = await invoke<string | null>('load_draft');
  return typeof text === 'string' ? text : null;
}
export async function saveDraftFile(data: string): Promise<void> {
  await invoke('save_draft', { data });
}

/* ---------- the phone's own buzz, screen and clipboard ---------- */

/** A short double buzz when a session ends. The phone's haptics in the app; the browser's vibration otherwise. */
export function buzz(): void {
  if (inApp() && onPhone()) {
    notificationFeedback('success').catch(() => {});
    return;
  }
  try {
    navigator.vibrate?.([120, 80, 120]);
  } catch {
    /* no vibration on this device */
  }
}

/* The browser's wake lock, where the native one isn't there (the desktop app, a plain browser). */
let lock: { release(): Promise<void> } | null = null;

/**
 * Keep the screen on while a session runs, and let it sleep again when it stops. On Android this is the window's
 * own keep-screen-on flag (ScreenAwake.kt), which also lets go by itself whenever the app isn't on screen.
 */
export function keepAwake(on: boolean): void {
  const native = (globalThis as unknown as { FuwaScreen?: { keep(on: boolean): void } }).FuwaScreen;
  if (native) {
    try {
      native.keep(on);
    } catch {
      /* ignore */
    }
    return;
  }
  if (on && !lock) {
    navigator.wakeLock
      ?.request('screen')
      .then((l) => {
        lock = l;
        l.addEventListener('release', () => (lock = null));
      })
      .catch(() => {});
  } else if (!on && lock) {
    lock.release().catch(() => {});
    lock = null;
  }
}

/** Copy text. The app's own clipboard access (works without the page needing focus); the browser's otherwise. */
export async function copyText(text: string): Promise<void> {
  if (inApp()) await writeText(text);
  else await navigator.clipboard.writeText(text);
}

/* ---------- pictures and sounds people add ---------- */

/** A stored picture or sound: media key, type ("image/webp", or "" if unknown) and size in bytes. */
export interface StoredFile {
  key: string;
  kind: string;
  size: number;
}

/** Whether pictures and sounds can be kept as files in the app's own folder (the app, not a plain browser). */
export const canKeepFiles = (): boolean => inApp();

export async function listStoredFiles(): Promise<StoredFile[]> {
  const all = await invoke<unknown>('mine_list');
  if (!Array.isArray(all)) return [];
  return all.filter(
    (f): f is StoredFile => !!f && typeof f.key === 'string' && typeof f.kind === 'string' && typeof f.size === 'number'
  );
}

/** One stored file, as a Blob of the given type. Throws if it isn't there. */
export async function readStoredFile(key: string, kind: string): Promise<Blob> {
  const bytes = await invoke<ArrayBuffer>('mine_get', { key });
  return new Blob([bytes], { type: kind });
}

/**
 * Store a file (replacing what was there). The bytes go across as they are, not as JSON. Returns the space left
 * on the device afterwards, or null. Throws a message fit to show when there isn't room.
 */
export async function writeStoredFile(key: string, blob: Blob): Promise<number | null> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  try {
    const room = await invoke<number | null>('mine_put', bytes, { headers: { 'x-key': key, 'x-kind': blob.type } });
    return typeof room === 'number' && Number.isFinite(room) ? room : null;
  } catch (e) {
    throw new Error(typeof e === 'string' && e.includes('space') ? e : "That file couldn't be saved.");
  }
}

export async function removeStoredFile(key: string): Promise<void> {
  await invoke('mine_del', { key });
}

/** Space left on the device where the data lives (bytes), or null. */
export async function storageRoom(): Promise<number | null> {
  try {
    const room = await invoke<number | null>('storage_room');
    return typeof room === 'number' && Number.isFinite(room) ? room : null;
  } catch {
    return null;
  }
}

/* ---------- adding a sound from a link (src-tauri/src/download.rs) ---------- */

export interface SoundProbe {
  size: number | null;
  kind: string;
  name: string;
  host: string;
}

/** Whether this app can download from a link (the Android and desktop apps; not a plain browser). */
export const canDownload = (): boolean => inApp();

/** Look at a link before downloading: its size, type and name. Throws a message fit to show. */
export async function probeSound(url: string): Promise<SoundProbe> {
  try {
    return await invoke<SoundProbe>('probe_sound', { url });
  } catch (e) {
    throw new Error(typeof e === 'string' ? e : "Couldn't check that link.");
  }
}

/**
 * Download it, calling `progress(got, total)` along the way, and return the bytes. Throws a message fit to show,
 * or "cancelled".
 */
export async function downloadSound(url: string, progress: (got: number, total: number | null) => void): Promise<ArrayBuffer> {
  const { listen } = await import('@tauri-apps/api/event');
  const stop = await listen<{ got: number; total: number | null }>('fuwa-download', (e) => progress(e.payload.got, e.payload.total));
  try {
    await invoke<number>('fetch_sound', { url });
    return await invoke<ArrayBuffer>('take_sound');
  } catch (e) {
    throw new Error(typeof e === 'string' ? e : 'The download stopped. Nothing was added.');
  } finally {
    try {
      stop();
    } catch {
      /* already gone */
    }
  }
}

export function cancelSoundDownload(): void {
  invoke('cancel_sound').catch(() => {});
}

/** Desktop only: show the automatic backups folder in the file manager. */
export async function openBackups(): Promise<void> {
  if (!onDesktopApp()) return;
  try {
    await invoke('open_backups');
  } catch {
    /* nothing to open */
  }
}

let widgetTimer: ReturnType<typeof setTimeout> | undefined;
/** Hand the home-screen widget a small summary to show. Debounced; the widget reads it when the app goes to the background. */
export function pushWidget(build: () => unknown): void {
  if (!inApp()) return;
  clearTimeout(widgetTimer);
  widgetTimer = setTimeout(() => {
    invoke('save_widget', { data: JSON.stringify(build()) }).catch(() => {});
  }, 400);
}

/* ---------- the timer on the lock screen (Android: LiveTimer.kt) ---------- */

export interface LiveTimer {
  /** Counting right now (false while paused). */
  on: boolean;
  /** A break rather than focus. */
  brk: boolean;
  title: string;
  /** When a countdown ends (ms), or null (paused, or Flowtime counting up). */
  endAt: number | null;
  /** Flowtime: when the count-up started (ms), or null. */
  since: number | null;
  /** Seconds left, shown while paused. */
  left: number;
  /** During a break: the habit that comes next, or ''. */
  next: string;
  /** Ask Android 16 to show it as a status-bar chip. */
  chip: boolean;
  /** Built-in companion id, for the picture. */
  look: string;
}

/** Show, update or (null) take away the lock-screen timer. Nothing happens outside the Android app. */
export function pushLive(t: LiveTimer | null): void {
  const b = (globalThis as unknown as { FuwaLive?: { update(json: string): void; clear(): void } }).FuwaLive;
  if (!b) return;
  try {
    if (t) b.update(JSON.stringify(t));
    else b.clear();
  } catch {
    /* an older app shell without the lock-screen timer */
  }
}

/** Android: switch the app icon (IconSwitcher.kt). '' = the usual one. False where it can't be done. */
export function setAppIcon(id: string): boolean {
  const b = (globalThis as unknown as { FuwaIcon?: { set(id: string): boolean } }).FuwaIcon;
  try {
    return !!b?.set(id);
  } catch {
    return false;
  }
}
export const canPickIcon = (): boolean => typeof (globalThis as unknown as { FuwaIcon?: unknown }).FuwaIcon === 'object';

/* ---------- taps on a home-screen widget ---------- */

export type WidgetAction = { act: 'start' | 'pause' | 'resume' | 'skip' | 'notebook' | 'open'; arg: string };
/**
 * Android: a widget tap opens the app with an action (Widgets.kt, WidgetActions.kt); this picks it up once.
 * Only known actions with a short, plain argument get through; anything else is ignored.
 */
export function takeWidgetAction(): WidgetAction | null {
  const b = (globalThis as unknown as { FuwaWidget?: { take(): string } }).FuwaWidget;
  if (!b || typeof b.take !== 'function') return null;
  try {
    const raw = JSON.parse(b.take() || 'null') as unknown;
    if (!raw || typeof raw !== 'object') return null;
    const { act, arg } = raw as Record<string, unknown>;
    if (act !== 'start' && act !== 'pause' && act !== 'resume' && act !== 'skip' && act !== 'notebook' && act !== 'open') return null;
    const a = typeof arg === 'string' && /^[A-Za-z0-9_-]{0,64}$/.test(arg) ? arg : '';
    return { act, arg: a };
  } catch {
    return null;
  }
}

/* ---------- handing a file to the person: shared companions and sounds, full backups ---------- */

/** The Android file bridge (gen/android/.../FileBridge.kt), when the app runs on a phone. */
type Bridge = { send(name: string, text: string): boolean; save(name: string, text: string): boolean; canSave(): boolean; toAnki?(front: string, back: string): string };
const bridge = (): Bridge | null => {
  const b = (globalThis as unknown as { FuwaFiles?: Bridge }).FuwaFiles;
  return b && typeof b.send === 'function' ? b : null;
};

/**
 * What this device can do with a finished file:
 * send   open the phone's share menu (Android app)
 * save   put it in Downloads (Android 10+, the desktop app) or download it (a browser)
 */
export function fileWays(): { send: boolean; save: boolean; where: string } {
  const b = bridge();
  if (b) {
    let save = false;
    try {
      save = b.canSave();
    } catch {
      /* older bridge */
    }
    return { send: true, save, where: 'Downloads/Fuwa Focus' };
  }
  if (onDesktopApp()) return { send: false, save: true, where: 'your Downloads folder' };
  return { send: false, save: true, where: 'your downloads' };
}

/** Whether "Send to Anki" can be offered: the Android app, with a bridge new enough to have it. */
export const canSendToAnki = (): boolean => typeof bridge()?.toAnki === 'function';

/**
 * Phone: open AnkiDroid's "Add" screen with the front and back filled in, for the person to check and keep.
 * 'ok' when it opened, 'none' when AnkiDroid isn't installed, 'fail' for anything else.
 */
export function sendToAnki(front: string, back: string): 'ok' | 'none' | 'fail' {
  try {
    const r = bridge()?.toAnki?.(front, back);
    return r === 'ok' || r === 'none' ? r : 'fail';
  } catch {
    return 'fail';
  }
}

/** Phone: open the share menu with the file. */
export function sendFile(name: string, text: string): boolean {
  try {
    return bridge()?.send(name, text) ?? false;
  } catch {
    return false;
  }
}

/** Save the file where this device keeps downloads. Resolves to where it went, or null if it couldn't. */
export async function saveFile(name: string, text: string): Promise<string | null> {
  const b = bridge();
  try {
    if (b) return b.save(name, text) ? 'Downloads/Fuwa Focus' : null;
    if (onDesktopApp()) return await invoke<string>('save_file', { name, data: text });
  } catch {
    return null;
  }
  /* A plain browser: an ordinary download. */
  try {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    return 'your downloads';
  } catch {
    return null;
  }
}

/** Desktop app: show the file just saved, selected in File Explorer. */
export async function showSaved(): Promise<void> {
  if (!onDesktopApp()) return;
  try {
    await invoke('show_saved');
  } catch {
    /* nothing to show */
  }
}

/* ---------- syncing with a paired device over Wi-Fi ---------- */

/**
 * Another device this one is paired with. `last`: last sync (ms), 0 if never. `version` and `format`: its app
 * version and synced-data format when last reached ('' and 0 before that). `apk` (phone): the PC can send the
 * phone app for its version ("Update from the PC").
 */
export interface SyncPeer {
  id: string;
  name: string;
  last: number;
  version: string;
  format: number;
  apk: boolean;
  /** Its clock against this device's at the last sync, in seconds (0 when unknown). */
  skew?: number;
  /** The newest version it had heard of on another device, and which device has it ('' when none). */
  best_v?: string;
  best_by?: string;
  /** 'phone' or 'pc' ('' when it hasn't said: an older version, which on a phone means a PC). */
  kind?: string;
  /** The device that introduced this one, when they have not synced directly yet. */
  via?: string;
  /** The paired phone has this version's Windows installer saved. */
  setup?: boolean;
  /** Fuwa app slug (e.g. fuwa-focus); version notices only compare matching peers. */
  app_id?: string;
}
/** What the PC shows while pairing: the QR code picture (SVG), the 6 digits and how long they work. */
export interface PairOffer {
  svg: string;
  code: string;
  seconds: number;
}

export const canSync = (): boolean => inApp();
const msg = (e: unknown, fallback: string) => new Error(typeof e === 'string' ? e : fallback);

export async function syncPeers(): Promise<SyncPeer[]> {
  if (!canSync()) return [];
  try {
    const list = await invoke<SyncPeer[]>('sync_peers');
    return list.map((p) => ({
      id: String(p.id),
      name: String(p.name),
      last: Number(p.last) || 0,
      version: /^[0-9A-Za-z.-]{1,24}$/.test(String(p.version ?? '')) ? String(p.version) : '',
      format: Number(p.format) || 0,
      apk: p.apk === true,
      skew: Number.isFinite(Number(p.skew)) ? Math.trunc(Number(p.skew)) : 0,
      best_v: /^[0-9A-Za-z.-]{1,24}$/.test(String(p.best_v ?? '')) ? String(p.best_v) : '',
      best_by: String(p.best_by ?? '').slice(0, 40),
      kind: p.kind === 'phone' || p.kind === 'pc' ? p.kind : '',
      via: String(p.via ?? '').slice(0, 40),
      setup: p.setup === true,
      app_id: /^[a-z][a-z0-9-]{0,31}$/.test(String(p.app_id ?? '')) ? String(p.app_id) : ''
    }));
  } catch {
    return [];
  }
}

/** This device's app version, synced-data format, and app slug (null outside the app). */
export async function syncMe(): Promise<{ version: string; format: number; app_id?: string } | null> {
  if (!canSync()) return null;
  try {
    const m = await invoke<{ version: string; format: number; app_id?: string }>('sync_me');
    const app_id = /^[a-z][a-z0-9-]{0,31}$/.test(String(m.app_id ?? '')) ? String(m.app_id) : '';
    return {
      version: String(m.version),
      format: Number(m.format) || 1,
      ...(app_id ? { app_id } : {})
    };
  } catch {
    return null;
  }
}

/** Phone: copy the phone app from the paired PC ("Update from the PC"). Returns where it was saved. Throws a message fit to show. */
export async function syncGetUpdate(id: string, progress: (got: number, total: number) => void): Promise<string> {
  const { listen } = await import('@tauri-apps/api/event');
  const stop = await listen<{ got: number; total: number }>('fuwa-sync-update', (e) => progress(Number(e.payload.got) || 0, Number(e.payload.total) || 0));
  try {
    return await invoke<string>('sync_get_update', { id });
  } catch (e) {
    throw msg(e, "Couldn't get the update from the PC.");
  } finally {
    stop();
  }
}

/**
 * Android: hand the copied update to Android's installer (UpdateInstaller.kt). 'ok': Android is asking. 'allow':
 * Android first needs "Install unknown apps" allowed for Fuwa Focus (its settings page was opened).
 */
export function installUpdate(path: string): 'ok' | 'allow' | 'failed' {
  const b = (globalThis as unknown as { FuwaUpdate?: { install(p: string): string } }).FuwaUpdate;
  if (!b || typeof b.install !== 'function') return 'failed';
  try {
    const r = b.install(path);
    return r === 'ok' || r === 'allow' ? r : 'failed';
  } catch {
    return 'failed';
  }
}

/* ---------- Windows: staying ready for the phone (src-tauri/src/pc.rs) ---------- */

export const onWindowsApp = (): boolean => onDesktopApp() && /Windows/i.test(navigator.userAgent);

export function pcCloseToTray(on: boolean): void {
  if (onWindowsApp()) invoke('pc_close_to_tray', { on }).catch(() => {});
}
export async function pcAutostart(): Promise<boolean> {
  if (!onWindowsApp()) return false;
  return invoke<boolean>('pc_autostart').then((x) => x === true, () => false);
}
export async function pcSetAutostart(on: boolean): Promise<boolean> {
  if (!onWindowsApp()) return false;
  return invoke<boolean>('pc_set_autostart', { on }).then((x) => x === true, () => false);
}
export function pcTrayStatus(text: string): void {
  if (onWindowsApp()) invoke('pc_tray_status', { text }).catch(() => {});
}

export async function syncForget(id: string): Promise<void> {
  await invoke('sync_forget', { id });
}

/** PC: start pairing. Throws a message fit to show. */
export async function syncOffer(): Promise<PairOffer> {
  try {
    return await invoke<PairOffer>('sync_offer');
  } catch (e) {
    throw msg(e, "Couldn't start pairing.");
  }
}

export function syncOfferCancel(): void {
  if (canSync()) invoke('sync_offer_cancel').catch(() => {});
}

/** PC: answer the app's sync questions ("pair", "begin", "merged"). */
/** Phone: tell the native side what this phone is called, for the devices it pairs and syncs with. */
export function syncSetName(name: string): void {
  if (canSync()) invoke('sync_set_name', { name }).catch(() => {});
}

export function syncReply(kind: 'pair' | 'begin' | 'merged', value: string): void {
  invoke('sync_reply', { kind, value }).catch(() => {});
}

/** PC: be told when a phone wants something. Returns a function that stops listening. */
export async function onSyncEvent<T>(name: 'pair' | 'begin' | 'merged' | 'done', f: (p: T) => void): Promise<() => void> {
  const { listen } = await import('@tauri-apps/api/event');
  return listen<T>('fuwa-sync-' + name, (e) => f(e.payload));
}

/** Phone: the PC's name from a scanned link, or null if it isn't a pairing link. */
export async function syncReadLink(link: string): Promise<{ name: string; kind?: string } | null> {
  try {
    return await invoke<{ name: string; kind?: string } | null>('sync_read_link', { link });
  } catch {
    return null;
  }
}

/** Phone: pair from a scanned link, or from the 6 digits. Waits for the PC to say yes. Throws a message fit to show. */
export async function syncPair(how: { link: string } | { code: string }): Promise<SyncPeer> {
  const name = deviceName();
  try {
    return 'link' in how ? await invoke<SyncPeer>('sync_pair_link', { link: how.link, name }) : await invoke<SyncPeer>('sync_pair_code', { code: how.code, name });
  } catch (e) {
    throw msg(e, "Couldn't pair.");
  }
}

/** Phone: start a sync. Returns the PC's data and, when both still have it, what they last agreed on. */
export async function syncOpen(id: string): Promise<{ data: string; base: string | null; delta?: boolean; compat?: boolean }> {
  try {
    return await invoke<{ data: string; base: string | null }>('sync_open', { id });
  } catch (e) {
    throw msg(e, "Couldn't sync.");
  }
}

export async function syncSend(merged: string): Promise<void> {
  try {
    await invoke('sync_send', { merged });
  } catch (e) {
    throw msg(e, "Couldn't sync.");
  }
}

/** Returns how many pictures and sounds moved. */
export async function syncFinish(merged: string, wanted: string[]): Promise<number> {
  try {
    return await invoke<number>('sync_finish', { merged, wanted });
  } catch (e) {
    throw msg(e, "Pictures and sounds didn't finish syncing.");
  }
}

export function syncCancel(): void {
  if (canSync()) invoke('sync_cancel').catch(() => {});
}

/** Drop a lost device so a later introduction cannot bring it back. */
export async function syncRevoke(id: string): Promise<'ok' | 'missing'> {
  if (!canSync()) return 'missing';
  try {
    await invoke('sync_revoke', { id });
    return 'ok';
  } catch {
    return 'missing';
  }
}

/** Notes the background helper wrote. Empty outside the app, or when nothing has run yet. */
export async function syncHistory(): Promise<SyncNote[]> {
  if (!canSync()) return [];
  try {
    const list = await invoke<SyncNote[]>('sync_history');
    if (!Array.isArray(list)) return [];
    return list.filter(
      (n) => n && typeof n.at === 'number' && typeof n.detail === 'string' && (n.kind === 'ok' || n.kind === 'fail' || n.kind === 'repair' || n.kind === 'mismatch')
    );
  } catch {
    return [];
  }
}

/** Background sync is off until this device turns it on. */
export async function syncBackground(): Promise<boolean> {
  if (!canSync()) return false;
  try {
    return (await invoke<boolean>('sync_background')) === true;
  } catch {
    return false;
  }
}

export async function syncSetBackground(on: boolean): Promise<void> {
  if (!canSync()) throw new Error('Background sync is only available in the app.');
  await invoke('sync_set_background', { on });
}

/** Remember a hotspot or USB address. A public address is refused. */
export async function syncRememberDirect(host: string): Promise<'ok' | 'missing'> {
  if (!canSync()) return 'missing';
  try {
    await invoke('sync_remember_direct', { host });
    return 'ok';
  } catch {
    return 'missing';
  }
}

/** Pair at an address the person typed, with the 6-digit code. */
export async function syncPairAt(host: string, code: string): Promise<SyncPeer> {
  try {
    return await invoke<SyncPeer>('sync_pair_at', { host, code, name: deviceName() });
  } catch (e) {
    throw msg(e, "Couldn't pair at that address.");
  }
}

export async function syncAway(): Promise<{ on: boolean; path: string }> {
  if (!canSync()) return { on: false, path: '' };
  try {
    const r = await invoke<{ on?: boolean; path?: string }>('sync_away');
    return { on: r?.on === true, path: String(r?.path ?? '').slice(0, 300) };
  } catch {
    return { on: false, path: '' };
  }
}

export async function syncAwaySet(path: string | null): Promise<'ok' | 'missing'> {
  if (!canSync()) return 'missing';
  try {
    await invoke('sync_set_away', { path });
    return 'ok';
  } catch {
    return 'missing';
  }
}

export async function syncAwayCollect(): Promise<{ id: string; data: string }[]> {
  if (!canSync()) return [];
  try {
    const list = await invoke<{ id: string; data: string }[]>('sync_away_collect');
    if (!Array.isArray(list)) return [];
    return list.map((p) => ({ id: String(p.id).slice(0, 40), data: String(p.data ?? '') })).filter((p) => p.data.length > 0 && p.data.length < 8_000_000);
  } catch {
    return [];
  }
}

export async function syncAwayPublish(data: string): Promise<void> {
  if (!canSync()) return;
  await invoke('sync_away_publish', { data });
}

/** Android: a background tick is waiting. False everywhere else. */
export function backgroundDue(): boolean {
  const b = (globalThis as unknown as { FuwaBackground?: { due?: () => boolean } }).FuwaBackground;
  try {
    return b?.due?.() === true;
  } catch {
    return false;
  }
}

export function clearBackgroundDue(): void {
  const b = (globalThis as unknown as { FuwaBackground?: { clearDue?: () => void } }).FuwaBackground;
  try {
    b?.clearDue?.();
  } catch {
    /* already clear */
  }
}

/** PC: copy a checked installer from a paired phone. Does not open it. */
export async function syncGetPcUpdate(id: string, progress: (got: number, total: number) => void): Promise<string> {
  const { listen } = await import('@tauri-apps/api/event');
  const stop = await listen<{ got: number; total: number }>('fuwa-sync-pc-update', (e) => progress(Number(e.payload.got) || 0, Number(e.payload.total) || 0));
  try {
    return await invoke<string>('sync_get_pc_update', { id });
  } catch (e) {
    throw msg(e, "This app doesn't have the update-from-phone command yet.");
  } finally {
    stop();
  }
}

export async function fetchOfficialRelease(version: string): Promise<string> {
  try {
    return await invoke<string>('update_fetch_release', { version });
  } catch (e) {
    throw msg(e, "Couldn't download the official release.");
  }
}

export async function cacheOfficialRelease(): Promise<void> {
  try {
    await invoke('update_cache_release');
  } catch (e) {
    throw msg(e, "Couldn't save the installer.");
  }
}

export async function launchInstaller(path: string): Promise<void> {
  try {
    await invoke('update_launch', { path });
  } catch (e) {
    throw msg(e, "The installer didn't open.");
  }
}

/**
 * fuwa-focus:// links (startLink.ts). Cold start is `get_current`; a link while Focus is already open
 * arrives as `deep-link://new-url`. In a browser this does nothing.
 */
export function watchStartLinks(onUrls: (urls: string[]) => void): Promise<() => void> {
  if (!inApp()) return Promise.resolve(() => {});
  const take = (payload: unknown) => {
    const urls = Array.isArray(payload) ? payload.filter((u): u is string => typeof u === 'string') : typeof payload === 'string' ? [payload] : [];
    if (urls.length) onUrls(urls);
  };
  return (async () => {
    try {
      take(await invoke<string[] | null>('plugin:deep-link|get_current'));
    } catch {
      /* a shell from before the start link */
    }
    try {
      const { listen } = await import('@tauri-apps/api/event');
      const un = await listen<unknown>('deep-link://new-url', (e) => take(e.payload));
      return () => un();
    } catch {
      return () => {};
    }
  })();
}

/** Android: a pairing link the camera opened the app with (PairLinks.kt); picked up once. */
export function takePairLink(): string | null {
  const b = (globalThis as unknown as { FuwaPair?: { take(): string } }).FuwaPair;
  if (!b || typeof b.take !== 'function') return null;
  try {
    const link = b.take();
    return /^fuwafocus:\/\/pair\?[A-Za-z0-9=&%._~-]{1,400}$/.test(link) ? link : null;
  } catch {
    return null;
  }
}

/** Phone: "Scan a code" opens the phone's camera app (PairLinks.kt). Pointed at another device's pairing code,
 *  it opens the link, which brings the app back with "Pair with …?". False when there's no camera app to open. */
export function openCamera(): boolean {
  const b = (globalThis as unknown as { FuwaPair?: { openCamera?(): boolean } }).FuwaPair;
  if (!b || typeof b.openCamera !== 'function') return false;
  try {
    return b.openCamera() === true;
  } catch {
    return false;
  }
}

/** A name for this phone, shown on the PC ("Pair with Pixel 8?"). */
export function deviceName(): string {
  const m = /Android [\d.]+; ([^;)]+)/.exec(navigator.userAgent);
  const model = m?.[1]?.replace(/ Build\/.*/, '').trim();
  if (model && model !== 'K') return model.slice(0, 40);
  return onPhone() ? 'Phone' : 'This device';
}

/** Open an http(s) link from a note in the device's browser. Only those two kinds of address are ever opened. */
export async function openLink(url: string): Promise<void> {
  if (!/^https?:\/\/[^\s<>"']+$/i.test(url)) return;
  if (inApp()) {
    await invoke('plugin:opener|open_url', { url }).catch(() => {});
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

/**
 * The first picture is ready: let Android's opening screen go (Launch.kt keeps it up until now, so opening goes
 * straight from it to the app, with no empty screen between). Waits for the pictures on screen to be decoded so
 * the companion doesn't pop in a moment late, but never more than a short while.
 */
export async function appDrawn(root: Element | null): Promise<void> {
  const pics = root ? [...root.querySelectorAll('img')].filter((i) => i.getAttribute('src')) : [];
  await Promise.race([
    Promise.all(pics.map((i) => i.decode().catch(() => undefined))),
    new Promise((r) => setTimeout(r, 300))
  ]);
  const native = (globalThis as unknown as { FuwaLaunch?: { drawn(): void } }).FuwaLaunch;
  try {
    native?.drawn();
  } catch {
    /* an older app shell: its opening screen goes by itself */
  }
}
