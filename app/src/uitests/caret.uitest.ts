import { describe, expect, it } from 'vitest';
import { mount, flushSync, tick } from 'svelte';
import Harness from './Harness.svelte';

function caret(el: HTMLElement): number {
  const sel = getSelection()!;
  const r = document.createRange();
  r.setStart(el, 0);
  r.setEnd(sel.anchorNode!, sel.anchorOffset);
  return r.toString().length;
}

describe('writing a note', () => {
  it('keeps the caret on the line being edited (it used to jump to the end)', async () => {
    const target = document.createElement('div');
    document.body.append(target);
    const h = mount(Harness, { target, props: { start: 'line one\nline two\nline three' } }) as unknown as { files: () => File[] };
    flushSync();
    await tick();
    const area = target.querySelector('.area') as HTMLElement;
    /* Put the caret after "line o" and type an "x". */
    const walk = document.createTreeWalker(area, NodeFilter.SHOW_TEXT);
    const first = walk.nextNode() as Text;
    getSelection()!.collapse(first, 6);
    first.data = first.data.slice(0, 6) + 'x' + first.data.slice(6);
    getSelection()!.collapse(first, 7);
    area.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    await tick();
    flushSync();
    expect(area.textContent).toContain('line oxne');
    expect(caret(area)).toBe(7);

    /* A pasted picture goes to the note's photos. */
    const file = new File([new Uint8Array([1, 2, 3])], 'pic.png', { type: 'image/png' });
    const ev = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(ev, 'clipboardData', {
      value: { items: [{ kind: 'file', type: 'image/png', getAsFile: () => file }], files: [file], getData: () => '' }
    });
    area.dispatchEvent(ev);
    expect(h.files().map((f) => f.name)).toEqual(['pic.png']);
  });
});
