/*
 * The Markdown notes are written in: a small, safe subset, read into plain data that the page draws itself.
 * Nothing here ever becomes HTML from the person's text except through escape(), so a note can't inject
 * anything into the app.
 *
 * Blocks: headings (#, ##, ###), lists (-, *, +), numbered lists (1. or 1)), checklists (- [ ] and - [x]),
 * quotes (>), a line (---), questions (a line that starts and ends with ?), and paragraphs.
 * Inline: **bold**, *italic* or _italic_, ~~struck~~, `code`, [links](https://…) and bare https:// addresses.
 *
 * Every inline piece keeps its marks as typed, so the editor can show the exact text with the marks faint
 * (highlight()), and joining the pieces back gives the line it came from.
 */
import { questionText, qKey } from './notes';

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'b' | 'i' | 's'; mark: string; c: Inline[] }
  | { t: 'code'; v: string }
  | { t: 'a'; c: Inline[]; url: string; bare: boolean };

export type Block =
  | { t: 'h'; level: 1 | 2 | 3; c: Inline[] }
  | { t: 'p'; lines: Inline[][] }
  | { t: 'ul'; items: { c: Inline[]; check: boolean | null }[] }
  | { t: 'ol'; start: number; items: Inline[][] }
  | { t: 'quote'; lines: Inline[][] }
  | { t: 'hr' }
  | { t: 'q'; text: string; k: string; c: Inline[] };

/* ---------- inline ---------- */

const SAFE_URL = /^https?:\/\/[^\s<>"']+$/i;
export const safeUrl = (u: string): boolean => SAFE_URL.test(u);

/** The patterns, tried at each position; the earliest match wins (ties: the order here). */
const PATTERNS: { re: RegExp; make: (m: RegExpExecArray) => Inline | null }[] = [
  { re: /`([^`\n]+)`/y, make: (m) => ({ t: 'code', v: m[1] }) },
  { re: /\[([^\]\n]+)\]\(([^)\s]+)\)/y, make: (m) => (safeUrl(m[2]) ? { t: 'a', c: inline(m[1]), url: m[2], bare: false } : null) },
  { re: /(\*\*|__)(?=\S)([^\n]*?\S)\1/y, make: (m) => ({ t: 'b', mark: m[1], c: inline(m[2]) }) },
  { re: /~~(?=\S)([^\n]*?\S)~~/y, make: (m) => ({ t: 's', mark: '~~', c: inline(m[1]) }) },
  { re: /\*(?=[^\s*])([^\n*]*?[^\s*])\*/y, make: (m) => ({ t: 'i', mark: '*', c: inline(m[1]) }) },
  { re: /(?<![A-Za-z0-9])_(?=[^\s_])([^\n_]*?[^\s_])_(?![A-Za-z0-9])/y, make: (m) => ({ t: 'i', mark: '_', c: inline(m[1]) }) },
  { re: /https?:\/\/[^\s<>"')\]]+[^\s<>"')\].,;:!?]/y, make: (m) => ({ t: 'a', c: [{ t: 'text', v: m[0] }], url: m[0], bare: true }) }
];

/** One line's inline pieces. */
export function inline(src: string): Inline[] {
  const out: Inline[] = [];
  let text = '';
  let i = 0;
  while (i < src.length) {
    let hit: { tok: Inline; end: number } | null = null;
    /* Only look for marks where one could start. */
    if ('`[*_~h'.includes(src[i])) {
      for (const p of PATTERNS) {
        p.re.lastIndex = i;
        const m = p.re.exec(src);
        if (!m) continue;
        const tok = p.make(m);
        if (tok) {
          hit = { tok, end: i + m[0].length };
          break;
        }
      }
    }
    if (hit) {
      if (text) out.push({ t: 'text', v: text });
      text = '';
      out.push(hit.tok);
      i = hit.end;
    } else text += src[i++];
  }
  if (text) out.push({ t: 'text', v: text });
  return out;
}

/** The plain words of inline pieces, without marks (for exports and previews). */
export function plainOf(c: Inline[]): string {
  return c.map((x) => (x.t === 'text' || x.t === 'code' ? x.v : plainOf(x.c))).join('');
}

/* ---------- blocks ---------- */

const H = /^(#{1,3})\s+(.*)$/;
const HR = /^\s*([-*_])(\s*\1){2,}\s*$/;
const UL = /^\s*[-*+]\s+(?:\[([ xX])\]\s+)?(.*)$/;
const OL = /^\s*(\d{1,4})[.)]\s+(.*)$/;
const QUOTE = /^\s*>\s?(.*)$/;

/** A whole note's blocks. */
export function parse(src: string): Block[] {
  const out: Block[] = [];
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  for (const line of lines) {
    const last = out[out.length - 1];
    if (!line.trim()) {
      /* A blank line ends a paragraph, list or quote. */
      out.push({ t: 'p', lines: [] });
      continue;
    }
    const q = questionText(line);
    if (q) {
      out.push({ t: 'q', text: q, k: qKey(q), c: inline(q) });
      continue;
    }
    let m: RegExpExecArray | null;
    if ((m = H.exec(line))) out.push({ t: 'h', level: m[1].length as 1 | 2 | 3, c: inline(m[2]) });
    else if (HR.test(line)) out.push({ t: 'hr' });
    else if ((m = UL.exec(line))) {
      const item = { c: inline(m[2]), check: m[1] === undefined ? null : m[1] !== ' ' };
      if (last?.t === 'ul') last.items.push(item);
      else out.push({ t: 'ul', items: [item] });
    } else if ((m = OL.exec(line))) {
      if (last?.t === 'ol') last.items.push(inline(m[2]));
      else out.push({ t: 'ol', start: Number(m[1]), items: [inline(m[2])] });
    } else if ((m = QUOTE.exec(line))) {
      if (last?.t === 'quote') last.lines.push(inline(m[1]));
      else out.push({ t: 'quote', lines: [inline(m[1])] });
    } else if (last?.t === 'p' && last.lines.length) last.lines.push(inline(line));
    else out.push({ t: 'p', lines: [inline(line)] });
  }
  return out.filter((b) => b.t !== 'p' || b.lines.length);
}

/** A note's text without Markdown marks, for one-line previews and file names. */
export function plainText(src: string): string {
  return parse(src)
    .map((b) => {
      if (b.t === 'h' || b.t === 'q') return plainOf(b.c) + (b.t === 'q' ? '?' : '');
      if (b.t === 'p' || b.t === 'quote') return b.lines.map(plainOf).join(' ');
      if (b.t === 'ul') return b.items.map((x) => plainOf(x.c)).join(', ');
      if (b.t === 'ol') return b.items.map(plainOf).join(', ');
      return '';
    })
    .filter(Boolean)
    .join(' · ');
}

/* ---------- the editor's view: the exact text, styled, with the marks faint ---------- */

export const escape = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const mk = (s: string) => (s ? `<span class="mk">${escape(s)}</span>` : '');

function inlineHtml(c: Inline[]): string {
  return c
    .map((x) => {
      if (x.t === 'text') return escape(x.v);
      if (x.t === 'code') return `${mk('`')}<code>${escape(x.v)}</code>${mk('`')}`;
      if (x.t === 'a') return x.bare ? `<span class="ln">${escape(x.url)}</span>` : `${mk('[')}<span class="ln">${inlineHtml(x.c)}</span>${mk('](' + x.url + ')')}`;
      const tag = x.t === 'b' ? 'b' : x.t === 'i' ? 'i' : 's';
      return `${mk(x.mark)}<${tag}>${inlineHtml(x.c)}</${tag}>${mk(x.mark)}`;
    })
    .join('');
}

/**
 * The editor's HTML for the text: each line as typed (same characters, same order, so the caret maps straight
 * across), with styles applied and the Markdown marks faint. Lines are joined with "\n" inside a pre-wrap box.
 */
export function highlight(src: string): string {
  return src
    .split('\n')
    .map((line) => {
      let m: RegExpExecArray | null;
      if (questionText(line) !== null) {
        const a = /^(\s*[?？]\s*)(.*?)(\s*[?？]\s*)$/.exec(line) as RegExpExecArray;
        return `<span class="lq">${mk(a[1])}${inlineHtml(inline(a[2]))}${mk(a[3])}</span>`;
      }
      if ((m = /^(#{1,3}\s+)(.*)$/.exec(line))) return `<span class="lh lh${m[1].trim().length}">${mk(m[1])}${inlineHtml(inline(m[2]))}</span>`;
      if (HR.test(line)) return mk(line);
      if ((m = /^(\s*[-*+]\s+(?:\[[ xX]\]\s+)?)(.*)$/.exec(line))) return `${mk(m[1])}${inlineHtml(inline(m[2]))}`;
      if ((m = /^(\s*\d{1,4}[.)]\s+)(.*)$/.exec(line))) return `${mk(m[1])}${inlineHtml(inline(m[2]))}`;
      if ((m = /^(\s*>\s?)(.*)$/.exec(line))) return `<span class="lquote">${mk(m[1])}${inlineHtml(inline(m[2]))}</span>`;
      return inlineHtml(inline(line));
    })
    .join('\n');
}
