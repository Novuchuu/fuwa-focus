import { describe, expect, it } from 'vitest';
import { mount, flushSync } from 'svelte';
import SyncToast from '$lib/SyncToast.svelte';
import { sync } from '$lib/syncRun.svelte';

describe('the line that drops down after a sync', () => {
  it('shows what came and from where, and goes on a tap', async () => {
    const target = document.createElement('div');
    document.body.append(target);
    mount(SyncToast, { target });
    flushSync();
    expect(target.querySelector('.syncToast')).toBeNull();
    sync.came = { from: 'Pixel 8', text: '3 notes · 2 sessions', at: Date.now() };
    flushSync();
    const box = target.querySelector('.syncToast button') as HTMLButtonElement;
    expect(box.textContent).toContain('Synced with Pixel 8');
    expect(box.textContent).toContain('3 notes · 2 sessions');
    box.click();
    flushSync();
    await new Promise((r) => setTimeout(r, 300));
    flushSync();
    expect(target.querySelector('.syncToast')).toBeNull();
  });
});
