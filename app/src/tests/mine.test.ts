import { describe, expect, it } from 'vitest';
import { S, sanitize } from '$lib/store.svelte';
import { face, linesOf, loadMine, media, nameFromFile, pose, timbreOf } from '$lib/mine.svelte';
import { faceSrc, poseSrc, scriptOf, soundOf, fullScriptOf } from '$lib/looks';
import { EXTRA_LINES, fill } from '$lib/lines';
import { activeLook, slotFor, myCompanion } from '$lib/mine.svelte';

const kiri = {
  id: 'u-kiri01',
  name: 'Kiri',
  desc: '',
  sound: { kind: 'flute', base: 783.99, len: 0.24, step: 0.19 },
  lines: { ready: ['Hi!'], focus: ['One', 'Two'] },
  pics: ['open'],
  voice: []
};

describe('companions made in the app', () => {
  it('say their own lines, three per moment, and Hana\'s where they have none', () => {
    Object.assign(S, sanitize({ mine: { companions: [kiri], sounds: [] }, look: 'u-kiri01' }));
    const said = linesOf('u-kiri01');
    expect(said.ready).toEqual(['Hi!', 'Hi!', 'Hi!']);
    expect(said.focus).toEqual(['One', 'Two', 'One']);
    expect(said.break).toEqual(scriptOf('default').break);
    expect(timbreOf('u-kiri01').kind).toBe('flute');
  });

  it('show their main picture everywhere, then Hana\'s once storage turns out to have none', async () => {
    Object.assign(S, sanitize({ mine: { companions: [kiri], sounds: [] } }));
    media.urls['img:u-kiri01:open'] = 'blob:main';
    expect(face('u-kiri01', 'joy')).toBe('blob:main');
    expect(pose('u-kiri01', 'cheer')).toBe('blob:main');
    delete media.urls['img:u-kiri01:open'];
    media.ready = false;
    expect(face('u-kiri01', 'open')).toMatch(/^data:image\/gif/);
    await loadMine();
    expect(media.ready).toBe(true);
    expect(face('u-kiri01', 'open')).toBe(faceSrc('default', 'open'));
    expect(pose('u-kiri01', 'reading')).toBe(poseSrc('default', 'reading'));
  });

  it('leave the built-in companions as they were', () => {
    expect(face('mochi', 'open')).toBe(faceSrc('mochi', 'open'));
    expect(linesOf('aoi')).toEqual(fullScriptOf('aoi'));
    expect(linesOf('aoi').ready).toEqual(scriptOf('aoi').ready);
    expect(timbreOf('default')).toBe(soundOf('default'));
  });
});

describe('added sounds', () => {
  it('are named after their file', () => {
    expect(nameFromFile('soft_rain-loop.mp3')).toBe('soft rain loop');
    expect(nameFromFile('.mp3')).toBe('My sound');
  });
});

describe('fill-in words', () => {
  const f = { habit: 'Piano', minutes: 25, you: 'Ama', today: 70 };
  it('puts in the habit, minutes, name and today', () => {
    expect(fill('Nice work on {habit}!', f)).toBe('Nice work on Piano!');
    expect(fill('{minutes} minutes, {today} today, {you}.', f)).toBe('25 minutes, 70 today, Ama.');
    expect(fill('Hi {habit}', { ...f, habit: '' })).toBe('Hi your focus');
  });
  it('leaves out {you} gracefully when no name is set', () => {
    const n = { ...f, you: '' };
    expect(fill('Ready when you are, {you}.', n)).toBe('Ready when you are.');
    expect(fill("{you}, let's go!", n)).toBe("Let's go!");
    expect(fill('Keep {going}', n)).toBe('Keep {going}');
  });
});

describe('who keeps you company', () => {
  it("is the habit's companion while that habit is picked, else your usual one", () => {
    Object.assign(S, sanitize({ look: 'aoi', habits: [{ id: 'h1', name: 'Piano', look: 'mochi' }, { id: 'h2', name: 'Read' }], link: 'h1' }));
    expect(activeLook()).toBe('mochi');
    S.link = 'h2';
    expect(activeLook()).toBe('aoi');
    S.link = '';
    expect(activeLook()).toBe('aoi');
  });

  it("uses an outfit's own faces and the companion for the rest", () => {
    Object.assign(S, sanitize({ mine: { companions: [{ ...kiri, outfits: [{ id: 'u-glass1', name: 'Glasses', pics: ['open'] }] }], sounds: [] } }));
    media.urls['img:u-kiri01:open'] = 'blob:kiri';
    media.urls['img:u-kiri01:cheer'] = 'blob:kiri-cheer';
    media.urls['img:u-glass1:open'] = 'blob:glasses';
    expect(myCompanion('u-glass1')?.id).toBe('u-kiri01');
    expect(face('u-glass1', 'joy')).toBe('blob:glasses');
    expect(pose('u-glass1', 'cheer')).toBe('blob:kiri-cheer');
    expect(linesOf('u-glass1').ready).toEqual(['Hi!', 'Hi!', 'Hi!']);
  });

  it('shows the picture chosen for a moment in Advanced, else the usual one', () => {
    Object.assign(S, sanitize({ mine: { companions: [{ ...kiri, moments: { done: { pic: 'cheer' } } }], sounds: [] } }));
    expect(slotFor('u-kiri01', 'done')).toBe('cheer');
    expect(slotFor('u-kiri01', 'break')).toBe('joy');
    expect(slotFor('aoi', 'lateNight')).toBe('calm');
  });

  it('has words for the newer moments for every built-in companion', () => {
    for (const id of ['default', 'aoi', 'mochi']) expect(linesOf(id).weekGoal).toEqual(EXTRA_LINES.weekGoal);
    for (const l of Object.values(EXTRA_LINES).flat()) expect(l.length).toBeLessThanOrEqual(52);
  });
});
