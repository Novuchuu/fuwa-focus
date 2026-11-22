import { describe, expect, it } from 'vitest';
import { parse, inline, highlight, plainText, safeUrl } from '$lib/md';

/** What the editor shows, as text: tags dropped and entities read back. Must be the exact text typed. */
const textOf = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

describe('markdown', () => {
  it('reads headings, lists, checklists, quotes, lines and paragraphs', () => {
    const b = parse('## Octaves\n**Relax** the wrist\nbetween each one.\n\n- thumb\n- [x] pinky\n1. one\n2. two\n> quoted\n---');
    expect(b.map((x) => x.t)).toEqual(['h', 'p', 'ul', 'ol', 'quote', 'hr']);
    expect(b[1]).toMatchObject({ t: 'p', lines: [[{ t: 'b' }, { t: 'text', v: ' the wrist' }], [{ t: 'text', v: 'between each one.' }]] });
    expect(b[2]).toMatchObject({ t: 'ul', items: [{ check: null }, { check: true }] });
    expect(b[3]).toMatchObject({ t: 'ol', start: 1 });
  });

  it('turns lines that start and end with ? into questions, and nothing else', () => {
    const b = parse('?Why does my wrist hurt?\nDoes this count? No.\n？は vs が？\n??');
    expect(b.filter((x) => x.t === 'q').map((x) => (x.t === 'q' ? x.text : ''))).toEqual(['Why does my wrist hurt', 'は vs が']);
  });

  it('keeps links safe: only http and https', () => {
    expect(inline('[a](javascript:alert(1))')).toEqual([{ t: 'text', v: '[a](javascript:alert(1))' }]);
    expect(inline('[site](https://example.com)')[0]).toMatchObject({ t: 'a', url: 'https://example.com' });
    expect(inline('see https://example.com/x.')[1]).toMatchObject({ t: 'a', url: 'https://example.com/x' });
    expect(safeUrl('data:text/html,hi')).toBe(false);
  });

  it('leaves snake_case and lone marks alone', () => {
    expect(inline('my_file_name and 2 * 3 * 4')).toEqual([{ t: 'text', v: 'my_file_name and 2 * 3 * 4' }]);
  });

  it('the editor view is the exact text typed, with HTML escaped', () => {
    for (const src of ['## Octaves', '**bold** and *it* and `code`', '- [ ] task <b>not html</b>', '?Is it 80 bpm?', '> said & done', '1) first', '[x](https://a.b) ~~no~~', '***', '']) {
      const h = highlight(src);
      expect(textOf(h)).toBe(src);
      expect(h).not.toMatch(/<b>not html/);
    }
    expect(highlight('**hi**')).toBe('<span class="mk">**</span><b>hi</b><span class="mk">**</span>');
  });

  it('gives a plain preview without marks', () => {
    expect(plainText('## Octaves\n**Relax** the wrist\n- thumb\n?Why?')).toBe('Octaves · Relax the wrist · thumb · Why?');
  });
});
