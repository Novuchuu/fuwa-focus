<script lang="ts">
  import { untrack } from 'svelte';
  import MdEditor from './MdEditor.svelte';
  import MediaThumb from './MediaThumb.svelte';
  import { addNoteFile } from './mine.svelte';
  import { MEDIA_MAX, NOTE_MAX } from './notes';
  import { onPhone } from './native';
  import type { NoteMedia } from './types';

  /*
   * Writing a note: Markdown with styles as you type, photos and videos under it. `compact` is the small box
   * after a session (no format bar; ⤢ in the corner opens the full editor). Otherwise the format bar sits under
   * the text: bold, italic, heading, list, checklist, question, quote, link, and 📷.
   */
  let {
    text = $bindable(''),
    media = $bindable([]),
    label = 'Note',
    placeholder = '',
    compact = false,
    autofocus = false,
    onexpand
  }: { text?: string; media?: NoteMedia[]; label?: string; placeholder?: string; compact?: boolean; autofocus?: boolean; onexpand?: () => void } = $props();

  let editor = $state<MdEditor>();
  let picking = $state(false);
  let busy = $state(0);
  let msg = $state('');
  const phone = onPhone();
  let photoIn = $state<HTMLInputElement>();
  let videoIn = $state<HTMLInputElement>();
  let galleryIn = $state<HTMLInputElement>();

  /* Focus once, when the box first appears. untrack: focus() reads the text, and without it every keystroke
     re-ran this and threw the caret to the end of the note. */
  let focusedOnce = false;
  $effect(() => {
    if (!autofocus || !editor || focusedOnce) return;
    focusedOnce = true;
    const ed = editor;
    untrack(() => ed.focus());
  });

  async function add(files: FileList | File[] | null) {
    picking = false;
    msg = '';
    for (const f of Array.from(files ?? [])) {
      if (media.length + busy >= MEDIA_MAX) {
        msg = 'A note holds up to ' + MEDIA_MAX + ' photos and videos.';
        break;
      }
      busy++;
      try {
        const m = await addNoteFile(f);
        media = [...media, m];
      } catch (e) {
        msg = (e as Error).message;
      } finally {
        busy--;
      }
    }
  }
  function camera() {
    msg = '';
    /* A phone offers the camera; a computer goes straight to picking files. */
    if (phone) picking = !picking;
    else galleryIn?.click();
  }
  const keep = (e: Event) => e.preventDefault();
  const tools: { label: string; show: string; cls?: string; run: () => void }[] = [
    { label: 'Bold', show: 'B', cls: 'b', run: () => editor?.wrap('**') },
    { label: 'Italic', show: 'I', cls: 'i', run: () => editor?.wrap('*') },
    { label: 'Heading', show: 'H', cls: 'h', run: () => editor?.prefix('## ') },
    { label: 'List', show: '•', run: () => editor?.prefix('- ') },
    { label: 'Checklist', show: '☐', run: () => editor?.prefix('- [ ] ') },
    { label: 'Question', show: '?', cls: 'q', run: () => editor?.question() },
    { label: 'Quote', show: '❝', run: () => editor?.prefix('> ') },
    { label: 'Link', show: '🔗', run: () => editor?.link() }
  ];
</script>

<div class="composer" class:compact>
  <div class="paper">
    <MdEditor bind:this={editor} bind:value={text} {label} {placeholder} max={NOTE_MAX} minHeight={compact ? 72 : 160} onfiles={(f) => add(f)} />
    {#if compact && onexpand}
      <button type="button" class="expand" aria-label="Open the full editor" title="Full editor" onpointerdown={keep} onclick={onexpand}>⤢</button>
    {/if}
  </div>

  {#if media.length || busy || compact}
    <div class="thumbs">
      {#each media as m (m.id)}
        <MediaThumb {m} size={compact ? 52 : 76} onremove={() => (media = media.filter((x) => x.id !== m.id))} />
      {/each}
      {#each { length: busy } as _, i (i)}<span class="adding" style="--s:{compact ? 52 : 76}px" aria-label="Adding">…</span>{/each}
      {#if compact}<button type="button" class="cam" aria-label="Add a photo or video" aria-expanded={phone ? picking : undefined} onclick={camera}>📷</button>{/if}
    </div>
  {/if}

  {#if !compact}
    <div class="fmtBar" role="toolbar" aria-label="Formatting">
      {#each tools as t (t.label)}
        <button type="button" class="tool {t.cls ?? ''}" aria-label={t.label} title={t.label} onpointerdown={keep} onclick={t.run}>{t.show}</button>
      {/each}
      <span class="sp"></span>
      <button type="button" class="tool cam2" aria-label="Add a photo or video" aria-expanded={phone ? picking : undefined} onpointerdown={keep} onclick={camera}>＋ 📷</button>
    </div>
  {/if}

  {#if picking}
    <div class="pick" role="group" aria-label="Add to the note">
      <button type="button" onclick={() => photoIn?.click()}><span>📷</span>Photo</button>
      <button type="button" onclick={() => videoIn?.click()}><span>🎥</span>Video</button>
      <button type="button" onclick={() => galleryIn?.click()}><span>🖼</span>Gallery</button>
    </div>
  {/if}
  {#if msg}<p class="sub msg" role="status">{msg}</p>{/if}

  <input bind:this={photoIn} type="file" accept="image/*" capture="environment" hidden onchange={(e) => add(e.currentTarget.files)} />
  <input bind:this={videoIn} type="file" accept="video/*" capture="environment" hidden onchange={(e) => add(e.currentTarget.files)} />
  <input bind:this={galleryIn} type="file" accept="image/*,video/*" multiple hidden onchange={(e) => add(e.currentTarget.files)} />
</div>

<style>
  .composer{display:flex;flex-direction:column;gap:8px;min-width:0}
  .paper{position:relative;display:flex;padding:12px 14px;border:1px solid var(--rule);border-radius:14px;background:var(--card-solid,var(--card))}
  .compact .paper{padding:10px 44px 10px 12px;border-radius:12px}
  .paper:focus-within{border-color:var(--accent)}
  .expand{position:absolute;top:6px;right:6px;width:32px;height:32px;border-radius:9px;border:1px solid var(--rule);background:var(--card);color:var(--ink-soft);font-size:1rem;line-height:1}
  .thumbs{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
  .adding{width:var(--s);height:var(--s);border-radius:12px;border:1.5px dashed var(--rule);display:inline-flex;align-items:center;justify-content:center;color:var(--ink-soft)}
  .cam{width:44px;height:44px;border:0;border-radius:12px;background:none;font-size:1.25rem}
  .fmtBar{display:flex;flex-direction:row;flex-wrap:wrap;align-items:center;gap:0;padding:3px;border:1px solid var(--rule);border-radius:14px;background:var(--card)}
  .tool{flex:none;min-width:34px;height:38px;padding:0 4px;border:0;border-radius:10px;background:none;color:var(--ink);font-size:1rem}
  .tool:active,.tool:hover{background:var(--accent-soft)}
  .tool.b{font-weight:800}
  .tool.i{font-style:italic;font-family:serif}
  .tool.h{font-family:var(--display)}
  .tool.q{color:var(--mark);font-weight:800}
  .sp{flex:1}
  .cam2{padding:0 10px;border-radius:999px;background:var(--accent-soft);color:var(--accent);font-weight:700;font-size:.9rem}
  .pick{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
  .pick button{display:flex;flex-direction:column;align-items:center;gap:4px;padding:12px 6px;border:1px solid var(--rule);border-radius:14px;background:var(--card);font:inherit;font-size:.88rem;color:var(--ink)}
  .pick span{font-size:1.4rem}
  .msg{margin:0}
</style>
