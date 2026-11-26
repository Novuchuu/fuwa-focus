import { describe, expect, it, beforeEach } from 'vitest';
import { cleanDrafts, drafts, keepDraft, draftMediaKeys, loadDrafts, flushDrafts } from '$lib/drafts.svelte';
import { whatCame, cameText, syncedPart } from '$lib/sync';
import { sanitize } from '$lib/store.svelte';
import type { AppState, Note } from '$lib/types';

const now = Date.UTC(2026, 10, 26, 12);

describe('drafts read from disk', () => {
  it('keeps the known places and drops anything odd', () => {
    const out = cleanDrafts(
      {
        recall: { t: 'half a thought', media: [{ id: 'nte:abc123', k: 'p', s: 0 }], at: now - 1000, ri: 'h1', rf: 'Piano', ra: now - 5000, rm: 25 },
        new: { t: 'x', media: [], at: now, b: 'h2' },
        'edit:n-1': { t: 'edited', media: [], at: now },
        'add:../../etc': { t: 'nope', media: [], at: now },
        weird: { t: 'nope', media: [], at: now },
        'edit:n-2': { t: '   ', media: [], at: now },
        'edit:n-3': { t: 'too old', media: [], at: now - 30 * 86_400_000 }
      },
      now
    );
    expect(Object.keys(out).sort()).toEqual(['edit:n-1', 'new', 'recall']);
    expect(out.recall).toMatchObject({ t: 'half a thought', rf: 'Piano', rm: 25 });
    expect(out.new.b).toBe('h2');
  });

  it('only lets through photo and video ids of our own form, once each', () => {
    const out = cleanDrafts({ new: { t: 'a', at: now, media: [{ id: 'nte:abc123' }, { id: 'nte:abc123' }, { id: '../x' }, { id: 'nte:zzz999', k: 'v', s: 9 }] } }, now);
    expect(out.new.media).toEqual([
      { id: 'nte:abc123', k: 'p', s: 0 },
      { id: 'nte:zzz999', k: 'v', s: 9 }
    ]);
  });

  it('is nothing for something that is not a draft file', () => {
    expect(cleanDrafts(null)).toEqual({});
    expect(cleanDrafts([1, 2])).toEqual({});
    expect(cleanDrafts('text')).toEqual({});
  });
});

describe('keeping drafts', () => {
  beforeEach(async () => {
    localStorage.clear();
    await loadDrafts();
  });

  it('keeps what is typed, forgets it when emptied or closed, and survives a restart', async () => {
    keepDraft('new', { t: 'first line', media: [], b: '' });
    expect(drafts.all.new.t).toBe('first line');
    keepDraft('recall', { t: 'session words', media: [{ id: 'nte:vid000', k: 'v', s: 4 }] });
    flushDrafts();
    expect(draftMediaKeys().sort()).toEqual(['nte:vid000', 'nte:vid000.p']);

    /* The app starts again: the drafts come back. */
    drafts.all = {};
    await loadDrafts();
    expect(drafts.all.new.t).toBe('first line');
    expect(drafts.all.recall.media[0].id).toBe('nte:vid000');

    keepDraft('new', { t: '  ', media: [] });
    keepDraft('recall', null);
    expect(drafts.all).toEqual({});
  });

  it('ignores places it does not know', () => {
    keepDraft('somewhere', { t: 'x', media: [] });
    expect(drafts.all).toEqual({});
  });
});

describe('what a sync brought', () => {
  const note = (id: string, t: string): Note => sanitize({ notes: [{ id, t, d: '2026-11-26', at: now }] }).notes[0];
  const part = (over: Partial<AppState>) => syncedPart({ ...sanitize({}), onboarded: true, ...over });

  it('counts new notes and sessions, and notes changed elsewhere', () => {
    const before = part({ notes: [note('n1', 'one'), note('n2', 'two')] });
    const after = part({
      notes: [note('n1', 'one'), note('n2', 'two, edited'), note('n3', 'three'), note('n4', 'four')],
      sessions: [{ id: 's1', h: '', at: now, m: 25, added: false }]
    });
    const c = whatCame(before, after);
    expect(c).toMatchObject({ notes: 2, sessions: 1, changed: 1, habits: 0 });
    expect(cameText(c)).toBe('2 notes · 1 session · 1 change');
  });

  it('is nothing when nothing came', () => {
    const d = part({ notes: [note('n1', 'one')] });
    expect(cameText(whatCame(d, structuredClone(d)))).toBe('');
  });
});
