<script lang="ts">
  import { onMount } from 'svelte';
  import { highlight } from './md';

  /*
   * Writing Markdown with the styles showing as you type: headings grow, bold is bold, and the marks (##, **, ?)
   * stay in the text, faint. It's an editable box holding exactly the text typed, redrawn from md.ts highlight()
   * after each change (never while the keyboard is still composing a word), with the caret put back where it was.
   * The text is always plain: Enter and pasting are handled here, so nothing but text gets in.
   */
  let {
    value = $bindable(''),
    label,
    placeholder = '',
    max = 10_000,
    minHeight = 96,
    onfocus,
    onfiles
  }: { value?: string; label: string; placeholder?: string; max?: number; minHeight?: number; onfocus?: () => void; onfiles?: (files: File[]) => void } = $props();

  let el = $state<HTMLDivElement>();
  let composing = false;
  /** What is drawn in the box now, so a change from outside (a new note) redraws and typing doesn't loop. */
  let drawn = '';
  const history: string[] = [];

  /* ---------- the caret, as a position in the text ---------- */

  function offsetOf(node: Node, offset: number): number {
    if (!el) return 0;
    const r = document.createRange();
    r.setStart(el, 0);
    try {
      r.setEnd(node, offset);
    } catch {
      return value.length;
    }
    return r.toString().length;
  }
  function selection(): [number, number] {
    const sel = getSelection();
    if (!el || !sel || !sel.rangeCount || !el.contains(sel.anchorNode)) return [value.length, value.length];
    const r = sel.getRangeAt(0);
    const a = offsetOf(r.startContainer, r.startOffset);
    const b = offsetOf(r.endContainer, r.endOffset);
    return [Math.min(a, b), Math.max(a, b)];
  }
  function place(start: number, end = start) {
    if (!el) return;
    const find = (pos: number): [Node, number] => {
      const walk = document.createTreeWalker(el as HTMLDivElement, NodeFilter.SHOW_TEXT);
      let left = pos;
      let last: Text | null = null;
      for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
        if (left <= n.length) return [n, left];
        left -= n.length;
        last = n;
      }
      return last ? [last, last.length] : [el as HTMLDivElement, 0];
    };
    const sel = getSelection();
    if (!sel) return;
    const r = document.createRange();
    const [an, ao] = find(start);
    const [bn, bo] = find(end);
    r.setStart(an, ao);
    r.setEnd(bn, bo);
    sel.removeAllRanges();
    sel.addRange(r);
  }

  /* ---------- drawing ---------- */

  function draw(caret?: [number, number]) {
    if (!el) return;
    /* The <br> at the end lets the caret sit on a last empty line; it adds no text. */
    el.innerHTML = highlight(value) + '<br>';
    drawn = value;
    if (caret) place(caret[0], caret[1]);
  }
  function remember() {
    if (history[history.length - 1] !== value) history.push(value);
    if (history.length > 100) history.shift();
  }

  /** Read what the keyboard typed, and redraw with styles. */
  function sync() {
    if (!el || composing) return;
    const text = (el.textContent ?? '').slice(0, max);
    const caret = selection();
    remember();
    value = text;
    draw(caret);
  }

  /** Put text in place of the selection (Enter, paste, and the format bar use this). */
  export function insert(text: string, select: [number, number] | null = null) {
    const [a, b] = selection();
    remember();
    value = (value.slice(0, a) + text + value.slice(b)).slice(0, max);
    draw(select ? [a + select[0], a + select[1]] : [a + text.length, a + text.length]);
  }

  /** Bold, italic, code: wrap the selection in a mark, or put an empty pair with the caret between. */
  export function wrap(mark: string) {
    el?.focus();
    const [a, b] = selection();
    const inner = value.slice(a, b);
    if (inner) insert(mark + inner + mark, [mark.length, mark.length + inner.length]);
    else insert(mark + mark, [mark.length, mark.length]);
  }

  /** The line the caret is on: where it starts and ends. */
  function line(): [number, number] {
    const [a] = selection();
    const start = value.lastIndexOf('\n', a - 1) + 1;
    const end = value.indexOf('\n', a);
    return [start, end === -1 ? value.length : end];
  }
  function setLine(next: (l: string) => string) {
    el?.focus();
    const [s, e] = line();
    const [a] = selection();
    const old = value.slice(s, e);
    const nu = next(old);
    remember();
    value = (value.slice(0, s) + nu + value.slice(e)).slice(0, max);
    const at = Math.max(s, Math.min(s + nu.length, a + nu.length - old.length));
    draw([at, at]);
  }

  /** Headings, lists, checklists, quotes: add the start-of-line mark, or take it off if it's there. */
  export function prefix(mark: string) {
    setLine((l) => {
      const bare = l.replace(/^(#{1,3}\s+|\s*[-*+]\s+(\[[ xX]\]\s+)?|\s*>\s?)/, '');
      return l.startsWith(mark) ? bare : mark + bare;
    });
  }
  /** Make the line a question (?…?), or back into a plain line. */
  export function question() {
    setLine((l) => {
      const m = /^\s*[?？]\s*(.*?)\s*[?？]\s*$/.exec(l);
      if (m) return m[1];
      const words = l.trim().replace(/[?？]+$/, '');
      return '?' + words + '?';
    });
    /* An empty line becomes "??": put the caret between the marks. */
    const [s] = line();
    if (value.slice(s, s + 2) === '??') place(s + 1);
  }
  export function link() {
    el?.focus();
    const [a, b] = selection();
    const words = value.slice(a, b) || 'link';
    insert('[' + words + '](https://)', [words.length + 3, words.length + 11]);
  }
  export function focus() {
    el?.focus();
    place(value.length);
  }

  /* ---------- typing ---------- */

  function beforeinput(e: InputEvent) {
    if ((e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop' || e.inputType === 'insertReplacementText') && e.dataTransfer && onfiles) {
      /* A keyboard inserting a picture (e.g. from its clipboard) rather than a real paste event. */
      const files = pastedFiles(e.dataTransfer);
      if (files.length) {
        e.preventDefault();
        onfiles(files);
        return;
      }
    }
    if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') {
      e.preventDefault();
      insert('\n');
    } else if (e.inputType === 'historyUndo') {
      e.preventDefault();
      const prev = history.pop();
      if (prev !== undefined) {
        value = prev;
        draw([prev.length, prev.length]);
      }
    } else if (e.inputType === 'historyRedo') e.preventDefault();
  }
  function keydown(e: KeyboardEvent) {
    /* Some keyboards send Enter without a beforeinput. */
    if (e.key === 'Enter' && !e.isComposing && !composing) {
      e.preventDefault();
      insert('\n');
    } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'b' || e.key === 'i')) {
      e.preventDefault();
      wrap(e.key === 'b' ? '**' : '*');
    }
  }
  /** Photos and videos in what was pasted (a copied picture, or files copied in a file manager). */
  function pastedFiles(d: DataTransfer | null): File[] {
    if (!d) return [];
    const out: File[] = [];
    for (const it of Array.from(d.items ?? [])) {
      if (it.kind !== 'file' || !/^(image|video)\//.test(it.type)) continue;
      const f = it.getAsFile();
      if (f) out.push(f);
    }
    if (!out.length) for (const f of Array.from(d.files ?? [])) if (/^(image|video)\//.test(f.type)) out.push(f);
    return out;
  }
  function paste(e: ClipboardEvent) {
    e.preventDefault();
    const files = onfiles ? pastedFiles(e.clipboardData) : [];
    if (files.length) onfiles?.(files);
    const t = e.clipboardData?.getData('text/plain') ?? '';
    /* A copied picture often comes with its address as text: the picture is what was meant. */
    if (t && !(files.length && /^\s*(https?:|file:|content:)\S*\s*$/i.test(t))) insert(t.replace(/\r\n?/g, '\n'));
  }
  /* Some phone keyboards (Gboard's clipboard and stickers) put a picture in this way instead of a paste. */
  function dropped(e: DragEvent) {
    const files = onfiles ? pastedFiles(e.dataTransfer) : [];
    if (!files.length) return;
    e.preventDefault();
    onfiles?.(files);
  }

  onMount(() => draw());
  /* A new value from outside (a note opened for editing, the box cleared after saving): draw it. */
  $effect(() => {
    if (value !== drawn && !composing) draw();
  });
</script>

<div class="mdEdit" style="--min:{minHeight}px">
  {#if !value}<span class="ph" aria-hidden="true">{placeholder}</span>{/if}
  <div
    bind:this={el}
    class="area"
    role="textbox"
    aria-multiline="true"
    aria-label={label}
    tabindex="0"
    contenteditable="plaintext-only"
    spellcheck="true"
    onbeforeinput={beforeinput}
    oninput={sync}
    onkeydown={keydown}
    onpaste={paste}
    ondrop={dropped}
    ondragover={(e) => onfiles && e.dataTransfer?.types.includes('Files') && e.preventDefault()}
    oncompositionstart={() => (composing = true)}
    oncompositionend={() => {
      composing = false;
      sync();
    }}
    onfocus={() => onfocus?.()}
  ></div>
</div>

<style>
  .mdEdit{position:relative;flex:1;display:flex;min-height:var(--min)}
  .area{flex:1;min-height:var(--min);outline:none;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.65;font-size:1rem;color:var(--ink);caret-color:var(--accent);-webkit-user-modify:read-write-plaintext-only}
  .ph{position:absolute;left:0;top:0;color:var(--ink-soft);pointer-events:none;line-height:1.65}
  .area :global(.mk){color:color-mix(in srgb,var(--ink-soft) 55%,transparent);font-weight:400;font-style:normal}
  .area :global(.lh){font-family:var(--display)}
  .area :global(.lh1){font-size:1.4rem}
  .area :global(.lh2){font-size:1.22rem}
  .area :global(.lh3){font-size:1.06rem;font-weight:700;font-family:inherit}
  .area :global(.lq){color:var(--mark);background:color-mix(in srgb,var(--mark) 10%,transparent);border-radius:8px;padding:2px 6px;-webkit-box-decoration-break:clone;box-decoration-break:clone}
  .area :global(.lquote){color:var(--ink-soft)}
  .area :global(code){font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.88em;background:var(--accent-soft);border-radius:5px;padding:0 3px}
  .area :global(.ln){color:var(--accent);text-decoration:underline}
</style>
