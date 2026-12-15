import { sameAppPeer, type SyncMe } from '@fuwa/core/versions';
import type { SyncPeer } from './native';
import type { AppState } from './types';

/** True while the first-run sheet should cover the main app. */
export function needsOnboarding(s: Pick<AppState, 'onboarded'>): boolean {
  return !s.onboarded;
}

/** Whether saved data implies onboarding is done (upgrades and restored backups). */
export function inferOnboarded(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Record<string, unknown>;
  if (r.onboarded === true) return true;
  if (Array.isArray(r.habits) && r.habits.length > 0) return true;
  if (Array.isArray(r.sessions) && r.sessions.length > 0) return true;
  if (Array.isArray(r.notes) && r.notes.length > 0) return true;
  if (typeof r.petals === 'number' && r.petals > 0) return true;
  return false;
}

/** Auto-mark What's new only after onboarding, never while waiting to sync. */
export function shouldAutoMarkNews(s: Pick<AppState, 'onboarded' | 'news' | 'habits'>): boolean {
  return s.onboarded && !s.news && !s.habits.length;
}

/** Do not write routine state until onboarding finishes (or loaded data was already onboarded). */
export function mayPersistState(onboarded: boolean): boolean {
  return onboarded;
}

/** While syncing on first run, do not seed habits, news, or other defaults. */
export function shouldBlockSeeding(onboarded: boolean, awaitingFirstSync: boolean): boolean {
  return !onboarded && awaitingFirstSync;
}

/** Paired devices that run Fuwa Focus (not other Fuwa apps on the same pairing). */
export function focusAppPeers(peers: SyncPeer[], me: SyncMe): SyncPeer[] {
  return peers.filter((p) => sameAppPeer(p, me));
}