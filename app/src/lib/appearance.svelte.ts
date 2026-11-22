/*
 * Which theme is showing. S.skin is the light theme and S.skinDark the dark one; S.dark says whether to follow
 * the device ('auto') or always use one. Built-in themes are CSS blocks in app.css (data-skin on <html>);
 * themes people made get data-skin="custom" and their colours set as CSS variables (themes.ts tokens()).
 */
import { S } from './store.svelte';
import { tokens } from './themes';
import { SKINS } from './skins';
import type { MyTheme } from './types';

/** Whether the device is in dark mode right now (kept up to date). */
export const device = $state({ dark: false });

if (typeof window !== 'undefined' && typeof matchMedia === 'function') {
  const mq = matchMedia('(prefers-color-scheme: dark)');
  device.dark = mq.matches;
  mq.addEventListener?.('change', (e) => (device.dark = e.matches));
}

export const nightNow = (): boolean => S.dark === 'dark' || (S.dark === 'auto' && device.dark);
export const activeSkin = (): string => (nightNow() ? S.skinDark : S.skin);

/** Any theme by id, built in or made: its name, whether it's dark, and a swatch to show. */
export function themeInfo(id: string): { name: string; dark: boolean; swatch: string; mine: MyTheme | null } | null {
  const k = SKINS.find((x) => x.id === id);
  if (k) return { name: k.name, dark: k.dark, swatch: k.swatch, mine: null };
  const t = S.mine.themes.find((x) => x.id === id);
  return t ? { name: t.name, dark: t.dark, swatch: swatchOf(t), mine: t } : null;
}
export const swatchOf = (t: Pick<MyTheme, 'bg' | 'card' | 'accent'>): string =>
  `linear-gradient(135deg,${t.bg} 0 45%,${t.card} 45% 70%,${t.accent} 70%)`;

let inlined: string[] = [];

/** Put the active theme on the page. Called from an effect on the page, so it follows every change. */
export function applySkin(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  for (const k of inlined) root.style.removeProperty(k);
  inlined = [];
  const id = activeSkin();
  const mine = S.mine.themes.find((t) => t.id === id);
  if (mine) {
    root.dataset.skin = 'custom';
    for (const [k, v] of Object.entries(tokens(mine))) {
      root.style.setProperty(k, v);
      inlined.push(k);
    }
    root.style.setProperty('color-scheme', mine.dark ? 'dark' : 'light');
    inlined.push('color-scheme');
  } else root.dataset.skin = id;
  /* Marks dark themes, so pictures people added (which may have a white background) can be dimmed a little. */
  const dark = mine ? mine.dark : (SKINS.find((k) => k.id === id)?.dark ?? false);
  if (dark) root.dataset.dark = '';
  else delete root.dataset.dark;
}
