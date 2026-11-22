import { describe, expect, it } from 'vitest';
import { S, sanitize } from '$lib/store.svelte';
import { fileName, fromDataUrl, readBackupFile, readShared, sizeText, uniqueName } from '$lib/share';

describe('shared files are treated as untrusted', () => {
  it('only reads real data: addresses, within size', () => {
    expect(fromDataUrl('data:image/png;base64,aGVsbG8=', 100)?.size).toBe(5);
    expect(fromDataUrl('data:image/png;base64,aGVsbG8=', 3)).toBeNull();
    for (const bad of [null, 42, 'https://example.com/x.png', 'blob:abc', 'data:image/png,hello', 'data:text/html;base64,<script>', 'data:image/png;base64,***'])
      expect(fromDataUrl(bad, 1000), String(bad)).toBeNull();
  });

  it('says plainly what is wrong with a file', async () => {
    await expect(readShared('not json')).rejects.toThrow("isn't a Fuwa Focus file");
    await expect(readShared('{"app":"other"}')).rejects.toThrow("isn't a Fuwa Focus file");
    await expect(readShared('{"app":"fuwa-focus","version":1,"data":{}}')).rejects.toThrow('is a backup');
    await expect(readShared('{"app":"fuwa-focus","kind":"theme"}')).rejects.toThrow('this version knows');
    await expect(readShared('{"app":"fuwa-focus","kind":"companion","companion":{"name":"Yuzu"},"media":{}}')).rejects.toThrow('no picture');
    await expect(readShared('{"app":"fuwa-focus","kind":"sound","sound":{"name":"x"},"media":{"snd":"https://x"}}')).rejects.toThrow('no sound');
  });
});

describe('names', () => {
  it('makes plain file names', () => {
    expect(fileName('Kiri-chan ✿')).toBe('kiri-chan.fuwa');
    expect(fileName('Ünï Cörn')).toBe('uni-corn.fuwa');
    expect(fileName('✿✿✿')).toBe('companion.fuwa');
    expect(fileName('../../evil')).toBe('evil.fuwa');
  });

  it('never adds a second companion with the same name', () => {
    expect(uniqueName('Yuzu', ['Kiri'])).toBe('Yuzu');
    expect(uniqueName('Yuzu', ['yuzu'])).toBe('Yuzu 2');
    expect(uniqueName('Yuzu', ['Yuzu', 'Yuzu 2'])).toBe('Yuzu 3');
  });

  it('writes sizes people can read', () => {
    expect(sizeText(500)).toBe('1 KB');
    expect(sizeText(1_400_000)).toBe('1.4 MB');
  });
});

describe('backup files', () => {
  it('clean the data and keep pictures and sounds aside for checking', () => {
    Object.assign(S, sanitize({}));
    const f = readBackupFile(JSON.stringify({ app: 'fuwa-focus', version: 1, data: { petals: 7, mine: { sounds: [{ id: 'u-rain01', name: 'Rain' }] } }, media: { 'snd:u-rain01': 'data:audio/wav;base64,AAAA' } }));
    expect(f?.state.petals).toBe(7);
    expect(f?.state.mine.sounds).toEqual([{ id: 'u-rain01', name: 'Rain' }]);
    expect(Object.keys(f?.media ?? {})).toEqual(['snd:u-rain01']);
    expect(readBackupFile('{"app":"fuwa-focus","kind":"companion"}')).toBeNull();
    expect(readBackupFile('nope')).toBeNull();
  });
});
