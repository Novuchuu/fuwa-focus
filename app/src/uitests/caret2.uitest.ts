import { describe, expect, it } from 'vitest';
import { mount, flushSync, tick } from 'svelte';
import Harness from './Harness2.svelte';

function caret(el: HTMLElement): number {
  const sel = getSelection()!;
  const r = document.createRange();
  r.setStart(el, 0);
  r.setEnd(sel.anchorNode!, sel.anchorOffset);
  return r.toString().length;
}

describe('writing a note', () => {
  it('NoteComposer keeps the caret on the line being edited (it used to jump to the end)', async () => {
    const target = document.createElement('div');
    document.body.append(target);
    mount(Harness, { target, props: { start: 'line one\nline two\nline three' } });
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

  });
});
