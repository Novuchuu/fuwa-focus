import { describe, it, expect } from 'vitest';
import {
  inferOnboarded,
  mayPersistState,
  needsOnboarding,
  focusAppPeers,
  shouldAutoMarkNews,
  shouldBlockSeeding
} from '$lib/onboarding';
import type { SyncPeer } from '$lib/native';

const peer = (id: string, extra: Partial<SyncPeer> = {}): SyncPeer => ({
  id,
  name: id,
  last: 0,
  version: '0.10.3',
  format: 3,
  apk: false,
  ...extra
});

describe('onboarding', () => {
  it('needs onboarding until the flag is set', () => {
    expect(needsOnboarding({ onboarded: false })).toBe(true);
    expect(needsOnboarding({ onboarded: true })).toBe(false);
  });

  it('treats existing data as onboarded upgrades', () => {
    expect(inferOnboarded({})).toBe(false);
    expect(inferOnboarded({ onboarded: true })).toBe(true);
    expect(inferOnboarded({ habits: [{ id: 'a', name: 'Read' }] })).toBe(true);
    expect(inferOnboarded({ sessions: [{ id: 's1' }] })).toBe(true);
    expect(inferOnboarded({ notes: [{ id: 'n1', t: 'hi', d: '2026-01-01' }] })).toBe(true);
    expect(inferOnboarded({ petals: 3 })).toBe(true);
  });

  it('does not persist or seed news before onboarding finishes', () => {
    expect(mayPersistState(false)).toBe(false);
    expect(mayPersistState(true)).toBe(true);
    expect(shouldAutoMarkNews({ onboarded: false, news: '', habits: [] })).toBe(false);
    expect(shouldAutoMarkNews({ onboarded: true, news: '', habits: [] })).toBe(true);
    expect(shouldBlockSeeding(false, true)).toBe(true);
    expect(shouldBlockSeeding(true, true)).toBe(false);
    expect(shouldBlockSeeding(false, false)).toBe(false);
  });

  it('only lists Fuwa Focus peers for first-run sync', () => {
    const me = { version: '0.10.3', format: 3, app_id: 'fuwa-focus' };
    const focus = peer('f1', { app_id: 'fuwa-focus', name: 'Phone' });
    const note = peer('n1', { app_id: 'fuwa-note', name: 'Note PC' });
    expect(focusAppPeers([focus, note], me).map((p) => p.id)).toEqual(['f1']);
  });
});