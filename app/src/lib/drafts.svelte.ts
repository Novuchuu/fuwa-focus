/*
 * Notes being written, kept as they're typed, so a crash (or Android closing the app in the background) doesn't
 * lose them. The same idea as the running timer coming back: when the app opens again, each box picks up its
 * words, photos and videos where they were.
 *
 * One draft per place a note is written:
 *   'recall'      the note after a session (with which session it was for)
 *   'new'         a new note from the Notebook (with which notebook)
 *   'edit:<id>'   editing a note
 *   'add:<id>'    adding to a note
 * A draft goes away once its note is saved, cancelled or skipped. Drafts stay on this device: they never sync.
 *
 * Saved as a small file of its own (draft.json, next to the app's data), so typing doesn't rewrite all the data.
 * The photos and videos in a draft are already stored files: mine.svelte.ts keeps them while a draft uses them.
 */
import type { NoteMedia } from './types';
import { inApp, loadDraftFile, saveDraftFile } from './native';
import { NOTE_MAX, MEDIA_MAX } from './notes';

export interface Draft {
  /** The words so far. */
  t: string;
  media: NoteMedia[];
  /** Last typed in (ms). */
  at: number;
  /** New note: the notebook (habit id, '' for loose notes). */
  b?: string;
  /** After a session: which habit (id and name), when the session ended and its minutes. */
  ri?: string;
  rf?: string;
  ra?: number;
  rm?: number;
}

export const drafts = $state({ all: {} as Record<string, Draft>, ready: false });

const KEY = 'fuwa-focus-drafts';
/** A draft nobody came back to in two weeks is let go. */
const KEEP_MS = 14 * 86_400_000;
const WAIT = 500;
const MEDIA_ID = /^nte:[a-z0-9]{6,24}$/;
const DRAFT_KEY = /^(recall|new|(edit|add):[A-Za-z0-9_-]{1,40})$/;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : 0);

/** A saved draft file is checked like everything else read from disk. */
export function cleanDrafts(raw: unknown, now = Date.now()): Record<string, Draft> {
  const out: Record<string, Draft> = {};
  if (!isObj(raw)) return out;
  for (const [k, v] of Object.entries(raw).slice(0, 50)) {
    if (!DRAFT_KEY.test(k) || !isObj(v)) continue;
    const at = num(v.at, now + 86_400_000);
    if (!at || now - at > KEEP_MS) continue;
    const seen = new Set<string>();
    const media: NoteMedia[] = (Array.isArray(v.media) ? v.media.slice(0, MEDIA_MAX) : [])
      .filter(isObj)
      .map((x) => ({ id: str(x.id, 40), k: x.k === 'v' ? ('v' as const) : ('p' as const), s: num(x.s, 86_400) }))
      .filter((x) => MEDIA_ID.test(x.id) && !seen.has(x.id) && (seen.add(x.id), true));
    const t = str(v.t, NOTE_MAX);
    if (!t.trim() && !media.length) continue;
    const d: Draft = { t, media, at };
    if (k === 'new') d.b = str(v.b, 40);
    if (k === 'recall') Object.assign(d, { ri: str(v.ri, 40), rf: str(v.rf, 80), ra: num(v.ra, now + 86_400_000), rm: num(v.rm, 1440) });
    out[k] = d;
  }
  return out;
}

/** Read the drafts in. Call once at start, before stored files are tidied (they may belong to a draft). */
export async function loadDrafts(): Promise<void> {
  try {
    const text = inApp() ? await loadDraftFile() : localStorage.getItem(KEY);
    drafts.all = cleanDrafts(text ? JSON.parse(text) : null);
  } catch {
    drafts.all = {};
  } finally {
    drafts.ready = true;
  }
}

let timer: ReturnType<typeof setTimeout> | null = null;
let queue: Promise<void> = Promise.resolve();

function write(): void {
  timer = null;
  const text = JSON.stringify(drafts.all);
  if (inApp()) {
    queue = queue.then(() => saveDraftFile(text).catch(() => {}));
    return;
  }
  try {
    localStorage.setItem(KEY, text);
  } catch {
    /* kept for this run only */
  }
}

/** Write any change still waiting, now (the app is going to the background). */
export function flushDrafts(): void {
  if (!timer) return;
  clearTimeout(timer);
  write();
}

/**
 * Keep what's in a box (or forget it with null, or when it's empty). Cheap to call on every keystroke: it only
 * writes when something changed, half a second after the typing stops.
 */
export function keepDraft(key: string, d: Omit<Draft, 'at'> | null): void {
  if (!drafts.ready || !DRAFT_KEY.test(key)) return;
  const had = drafts.all[key];
  if (!d || (!d.t.trim() && !d.media.length)) {
    if (!had) return;
    delete drafts.all[key];
  } else {
    const next: Draft = { ...$state.snapshot(d), at: Date.now() } as Draft;
    if (had && same(had, next)) return;
    drafts.all[key] = next;
  }
  if (timer) clearTimeout(timer);
  timer = setTimeout(write, WAIT);
}

function same(a: Draft, b: Draft): boolean {
  return a.t === b.t && a.b === b.b && a.ri === b.ri && a.ra === b.ra && a.media.length === b.media.length && a.media.every((m, i) => m.id === b.media[i]?.id);
}

/** A draft to bring back, if there is one. */
export const draftFor = (key: string): Draft | undefined => drafts.all[key];

/** Every stored photo and video a draft uses, so they aren't tidied away. */
export function draftMediaKeys(): string[] {
  return Object.values(drafts.all).flatMap((d) => d.media.flatMap((m) => (m.k === 'v' ? [m.id, m.id + '.p'] : [m.id])));
}

if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushDrafts();
  });
  window.addEventListener('pagehide', flushDrafts);
}
