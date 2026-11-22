import { describe, expect, it, vi } from 'vitest';

/* A pretend file store standing in for the app's pictures, sounds and note media. */
const files = vi.hoisted(() => new Map<string, Blob>());
vi.mock('$lib/mine.svelte', async (orig) => {
  const real = await orig<typeof import('$lib/mine.svelte')>();
  return {
    ...real,
    fileOf: async (key: string) => files.get(key) ?? null,
    storeMedia: async (key: string, b: Blob) => void files.set(key, b)
  };
});

const { S, sanitize } = await import('$lib/store.svelte');
const { packBackup, restoreMedia, videoSize } = await import('$lib/share');

function withNote() {
  Object.assign(S, sanitize({}), { onboarded: true });
  S.notes = [
    {
      id: 'n1', at: 1, d: '2026-11-22', h: '', hn: '', t: 'Clip', qa: {}, s: 0, m: 0, adds: [], from: '', ch: '',
      media: [
        { id: 'nte:photo000001', k: 'p', s: 0 },
        { id: 'nte:video000001', k: 'v', s: 3 }
      ]
    } as unknown as (typeof S.notes)[number]
  ];
  files.clear();
  files.set('nte:photo000001', new Blob(['photo'], { type: 'image/webp' }));
  files.set('nte:video000001', new Blob(['video bytes'], { type: 'video/mp4' }));
  files.set('nte:video000001.p', new Blob(['still'], { type: 'image/webp' }));
}

describe('videos in backups', () => {
  it('stay out unless asked for', async () => {
    withNote();
    const media = JSON.parse((await packBackup(true)).text).media;
    expect(Object.keys(media)).toEqual(['nte:photo000001']);
  });

  it('go in with their still frame when asked for, and come back on restore', async () => {
    withNote();
    expect(await videoSize()).toEqual({ n: 1, bytes: Math.round(16 * 1.34) });
    const media = JSON.parse((await packBackup(true, true)).text).media;
    expect(Object.keys(media).sort()).toEqual(['nte:photo000001', 'nte:video000001', 'nte:video000001.p']);
    files.clear();
    expect(await restoreMedia(media)).toBe(3);
    expect(await files.get('nte:video000001')?.text()).toBe('video bytes');
    expect(files.get('nte:video000001')?.type).toBe('video/mp4');
  });

  it('a "video" that is really something else is not restored', async () => {
    withNote();
    const media = JSON.parse((await packBackup(false, true)).text).media;
    expect(Object.keys(media).sort()).toEqual(['nte:video000001', 'nte:video000001.p']);
    media['nte:video000001'] = 'data:text/html;base64,PHNjcmlwdD4=';
    files.clear();
    expect(await restoreMedia(media)).toBe(1);
    expect(files.has('nte:video000001')).toBe(false);
  });
});
