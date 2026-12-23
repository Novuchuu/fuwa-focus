import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { flushSync, mount, tick } from 'svelte';
import Page from '../routes/+page.svelte';
import { S, storage, sanitize } from '$lib/store.svelte';

const KEY = 'fuwa-focus-v1';

function clickNamed(root: ParentNode, name: string, exact = false): void {
  const buttons = [...root.querySelectorAll('button')];
  const btn = buttons.find((b) => {
    const t = (b.textContent ?? '').trim();
    return exact ? t === name : t.includes(name);
  });
  expect(btn, `button ${name}`).toBeTruthy();
  btn!.click();
}

describe('first-run onboarding', () => {
  let target: HTMLDivElement;

  beforeEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: query.includes('prefers-reduced-motion'),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {}
      })
    });
    Element.prototype.animate = () =>
      ({
        onfinish: null,
        finished: Promise.resolve(),
        cancel: () => {},
        finish: () => {}
      }) as unknown as Animation;
    HTMLImageElement.prototype.decode = async () => {};
    localStorage.removeItem(KEY);
    Object.assign(S, sanitize({ onboarded: false }));
    storage.ready = true;
    storage.mayPersist = false;
    storage.failed = false;
    target = document.createElement('div');
    document.body.append(target);
  });

  afterEach(() => {
    target.remove();
  });

  async function waitForButton(name: string, exact = false, tries = 40): Promise<void> {
    for (let i = 0; i < tries; i++) {
      const buttons = [...target.querySelectorAll('button')];
      const found = buttons.some((b) => {
        const t = (b.textContent ?? '').trim();
        return exact ? t === name : t.includes(name);
      });
      if (found) return;
      await new Promise((r) => setTimeout(r, 25));
      flushSync();
    }
    expect.fail(`timed out waiting for button ${name}`);
  }

  it('completes Start fresh without an infinite effect loop', async () => {
    mount(Page, { target });
    await tick();
    flushSync();
    await waitForButton('Start fresh', true);

    clickNamed(target, 'Start fresh', true);
    flushSync();
    clickNamed(target, 'Next without a name', true);
    flushSync();
    clickNamed(target, 'Hana it is!', true);
    flushSync();
    clickNamed(target, 'Reading');
    flushSync();
    clickNamed(target, 'Add Reading', true);
    flushSync();
    clickNamed(target, 'Got it', true);
    flushSync();
    clickNamed(target, 'Look around first', true);
    flushSync();
    await tick();
    flushSync();

    expect(S.onboarded).toBe(true);
    expect(target.querySelector('nav.tabs')).toBeTruthy();
    expect(target.querySelector('.ob')).toBeNull();
  });
});