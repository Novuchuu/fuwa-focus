<script lang="ts">
  import { untrack } from 'svelte';
  import { hold, type HoldItem } from './hold.svelte';
  import { drafts, draftFor, keepDraft } from './drafts.svelte';
  import { copyText, onPhone } from './native';
  import { S, save } from './store.svelte';
  import { NOTE_MAX, questionsOf, isAnswered, answer, reopen, type Q } from './notes';
  import { dayDate, timeOf, shortDate } from './fmt';
  import { keyOf } from './together';
  import { alive } from '@fuwa/core/merge';
  import { colorHex } from './colors';
  import { isCard, backOf } from './notesExport';
  import { canSendToAnki, sendToAnki } from './native';
  import { dropNoteFiles } from './mine.svelte';
  import MdView from './MdView.svelte';
  import NoteComposer from './NoteComposer.svelte';
  import MediaThumb from './MediaThumb.svelte';
  import MediaViewer from './MediaViewer.svelte';
  import type { Note, NoteMedia } from './types';

  /*
   * One note, drawn from its Markdown. Each question line shows its answer under it, or an Answer button.
   * Photos and videos sit under the words; tap one to see it full screen. "⋯" opens what else can be done:
   * edit, add to it, delete (which asks first; the notebook offers Undo after).
   */
  let { n, showHabit = false, focus = false, ondelete, onmove }: { n: Note; showHabit?: boolean; focus?: boolean; ondelete: (n: Note) => void; onmove?: (n: Note, to: string) => void } = $props();

  let menu = $state(false);
  /* What holding a note offers (the same as its ⋯, plus copying its words). */
  function holdItems(): HoldItem[] {
    const out: HoldItem[] = [
      { icon: '✎', label: 'Edit', run: () => open('edit') },
      { icon: '＋', label: 'Add to it', run: () => open('add') }
    ];
    if (onmove) out.push({ icon: '⇄', label: 'Move to…', run: () => { menu = false; mode = 'move'; } });
    out.push({ icon: '⧉', label: 'Copy text', run: () => void copyText(n.t).catch(() => {}) });
    out.push({ icon: '🗑', label: 'Delete', danger: true, run: () => { menu = false; mode = 'ask'; } });
    return out;
  }
  let mode = $state<'' | 'edit' | 'add' | 'ask' | 'move'>('');
  let text = $state('');
  let draftMedia = $state<NoteMedia[]>([]);
  /** The question being answered or edited here, by key. */
  let answering = $state('');
  let answerText = $state('');
  let viewing = $state(-1);
  let el = $state<HTMLElement>();
  /* A short line under the note after "Send to Anki" when AnkiDroid couldn't be opened. */
  let ankiMsg = $state('');
  const anki = canSendToAnki();

  const qs = $derived(questionsOf(n));
  const byKey = (k: string): Q | undefined => qs.find((q) => q.k === k);

  function toAnki(q: Q) {
    const back = backOf(q).replace(/<br>/g, '\n');
    const r = sendToAnki(q.text + '?', back);
    ankiMsg = r === 'ok' ? '' : r === 'none' ? "AnkiDroid isn't on this phone. Export → Anki makes a file any Anki can import." : "Couldn't open AnkiDroid.";
  }

  const habit = $derived(S.habits.find((h) => h.id === n.h));
  const habitName = $derived(habit?.name ?? n.hn ?? '');
  const color = $derived(habit ? colorHex(habit.color) : 'var(--ink-soft)');

  /* Editing or adding to this note is kept as it's written (drafts.svelte.ts), and comes back after a crash. */
  let restored = false;
  $effect(() => {
    if (!drafts.ready) return;
    const id = n.id;
    if (!restored) {
      restored = true;
      untrack(() => {
        const e = draftFor('edit:' + id);
        const a = draftFor('add:' + id);
        if (e) {
          mode = 'edit';
          text = e.t;
          draftMedia = e.media;
        } else if (a) {
          mode = 'add';
          text = a.t;
          draftMedia = [];
        }
      });
    }
    const m = mode;
    const t = text;
    const media = draftMedia;
    untrack(() => {
      keepDraft('edit:' + id, m === 'edit' ? { t, media } : null);
      keepDraft('add:' + id, m === 'add' ? { t, media: [] } : null);
    });
  });

  function open(m: typeof mode) {
    mode = m;
    menu = false;
    text = m === 'edit' ? n.t : '';
    draftMedia = m === 'edit' ? n.media.slice() : [];
  }
  function close() {
    /* Photos added while editing but not kept are thrown away. */
    if (mode === 'edit') dropNoteFiles(draftMedia.filter((x) => !n.media.some((y) => y.id === x.id)));
    mode = '';
    text = '';
  }
  function saveEdit() {
    const v = text.trim();
    if (!v && !draftMedia.length) return;
    const gone = n.media.filter((x) => !draftMedia.some((y) => y.id === x.id));
    n.t = v.slice(0, NOTE_MAX);
    n.media = draftMedia;
    save();
    dropNoteFiles(gone);
    mode = '';
  }
  function saveAdd() {
    const v = text.trim();
    if (!v) return;
    n.adds.push({ t: v.slice(0, NOTE_MAX), at: Date.now() });
    save();
    close();
  }
  function startAnswer(q: Q) {
    answering = q.k;
    answerText = q.ans?.a ?? '';
    menu = false;
  }
  function saveAnswer() {
    const q = byKey(answering);
    if (q) answer(n, q.k, answerText);
    answering = '';
    save();
  }
  function notAnswered(q: Q) {
    reopen(n, q.k);
    save();
  }
  /* Opened at this note from elsewhere: bring it into view and mark it for a moment. */
  $effect(() => {
    if (focus && el) el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  const when = $derived(n.s ? timeOf(new Date(n.s - n.m * 60_000)) : timeOf(new Date(n.at)));
</script>

{#snippet question(b: { text: string; k: string })}
  {@const q = byKey(b.k)}
  {#if q}
    <div class="q" class:done={isAnswered(q)}>
      <div class="qTop">
        <span class="qWords">{q.text}?</span>
        {#if !isAnswered(q) && answering !== q.k}<button type="button" class="btn sm ansBtn" onclick={() => startAnswer(q)}>Answer</button>{/if}
      </div>
      {#if answering === q.k}
        <textarea class="noteBox" aria-label="The answer to {q.text}" maxlength={NOTE_MAX} bind:value={answerText}></textarea>
        <div class="row">
          <button type="button" class="btn sm primary" onclick={saveAnswer}>{answerText.trim() ? 'Save answer' : 'Just mark answered'}</button>
          <button type="button" class="btn sm" onclick={() => (answering = '')}>Cancel</button>
        </div>
      {:else if isAnswered(q)}
        {#if q.ans?.a}<p class="qAns">↳ {q.ans.a}</p>{/if}
        <div class="qActs">
          <span>Answered {q.ans?.ad ? shortDate(new Date(q.ans.ad)) : ''}</span>
          <button type="button" class="linkBtn" onclick={() => startAnswer(q)}>{q.ans?.a ? 'Edit' : 'Add the answer'}</button>
          <button type="button" class="linkBtn" onclick={() => notAnswered(q)}>Not answered</button>
          {#if anki && isCard(q)}<button type="button" class="linkBtn" onclick={() => toAnki(q)}>Send to Anki</button>{/if}
        </div>
      {/if}
    </div>
  {/if}
{/snippet}

<article class="nItem" class:focus class:noSelect={onPhone() && !S.labs.select} bind:this={el} id="note-{n.id}" use:hold={{ label: 'Note', items: holdItems, text: true }}>
  <div class="meta">
    {#if showHabit && habitName}<span class="hab"><i style="background:{color}"></i>{habitName}</span>{/if}
    {#if n.from}<span class="fromTag">from {n.from}</span>{/if}
    <span class="right"><span class="when">{dayDate(keyOf(n.d))} · {when}{n.m ? ` · ${n.m} min` : ''}</span>
    <button type="button" class="nMore" aria-expanded={menu} aria-label="More for this note" onclick={() => { menu = !menu; if (mode === 'ask') mode = ''; }}>⋯</button></span>
  </div>

  {#if mode === 'edit'}
    <NoteComposer bind:text bind:media={draftMedia} label="Note" />
    <div class="row">
      <button type="button" class="btn sm primary" disabled={!text.trim() && !draftMedia.length} onclick={saveEdit}>Save</button>
      <button type="button" class="btn sm" onclick={close}>Cancel</button>
    </div>
  {:else}
    {#if n.t}<MdView text={n.t} {question} />{/if}
    {#if n.media.length}
      <div class="grid" class:one={n.media.length === 1}>
        {#each n.media as m, i (m.id)}<MediaThumb {m} wide onopen={() => (viewing = i)} />{/each}
      </div>
    {/if}
  {/if}

  {#each n.adds as x (x.at)}
    <div class="add"><span class="lab">Added {shortDate(new Date(x.at))}</span><p>{x.t}</p></div>
  {/each}

  {#if mode === 'add'}
    <textarea class="noteBox" aria-label="Add to this note" maxlength={NOTE_MAX} bind:value={text}></textarea>
    <div class="row"><button type="button" class="btn sm primary" disabled={!text.trim()} onclick={saveAdd}>Add</button><button type="button" class="btn sm" onclick={close}>Cancel</button></div>
  {:else if mode === 'ask'}
    <div class="undo ask">
      <span>Delete this note{qs.some((q) => q.ans?.a) ? ' and its answers' : ''}{n.media.length ? ', its photos' : ''}{n.adds.length ? ' and what you added' : ''}?</span>
      <button class="btn sm del" type="button" onclick={() => { mode = ''; ondelete(n); }}>Delete</button>
      <button class="btn sm" type="button" onclick={() => (mode = '')}>Keep it</button>
    </div>
  {/if}

  {#if menu}
    <div class="row acts">
      <button type="button" class="btn sm" onclick={() => open('edit')}>Edit</button>
      <button type="button" class="btn sm" onclick={() => open('add')}>Add to it</button>
      {#if onmove}<button type="button" class="btn sm" onclick={() => { menu = false; mode = 'move'; }}>Move to…</button>{/if}
      <button type="button" class="btn sm" onclick={() => { menu = false; mode = 'ask'; }}>Delete</button>
    </div>
  {/if}
  {#if mode === 'move' && onmove}
    <div class="row moveTo">
      <label class="sub small" for="mv-{n.id}">Move to</label>
      <select id="mv-{n.id}" onchange={(e) => { onmove(n, e.currentTarget.value); mode = ''; }}>
        <option value="" disabled selected>Pick a notebook</option>
        {#each alive(S.habits).filter((x) => !x.arch && x.id !== n.h) as x (x.id)}<option value={x.id}>{x.name}</option>{/each}
        {#if n.h}<option value="">Loose notes</option>{/if}
      </select>
      <button type="button" class="btn sm" onclick={() => (mode = '')}>Cancel</button>
    </div>
  {/if}
  {#if ankiMsg}<p class="sub ankiMsg" role="status">{ankiMsg}</p>{/if}
  {#if viewing >= 0}<MediaViewer items={n.media} start={viewing} onclose={() => (viewing = -1)} />{/if}
</article>

<style>
  .fromTag{font-size:.68rem;padding:1px 8px;border-radius:999px;background:color-mix(in srgb,var(--mark) 14%,transparent);color:var(--mark);font-weight:700}
  .moveTo{align-items:center}
  .ankiMsg{margin:0;font-size:.82rem}
  .nItem{display:flex;flex-direction:column;gap:6px;padding:10px 0;scroll-margin:90px 0 24px;border-radius:12px;transition:box-shadow .3s,background .3s}
  .nItem.focus{background:var(--accent-soft);box-shadow:0 0 0 6px var(--accent-soft)}
  .meta{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-height:28px}
  .lab{font-size:.7rem;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--ink-soft)}
  .hab{display:inline-flex;align-items:center;gap:5px;font-size:.76rem;color:var(--ink-soft)}
  .hab i{width:8px;height:8px;border-radius:50%}
  .right{margin-left:auto;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
  .when{font-size:.76rem;color:var(--ink-soft)}
  .nMore{width:36px;height:32px;margin:-4px -6px -4px 0;border:0;border-radius:8px;background:none;color:var(--ink-soft);font-size:1.1rem;line-height:1}
  .nMore:hover,.nMore[aria-expanded="true"]{background:var(--accent-soft)}
  .add p{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.55}
  .add{display:flex;flex-direction:column;gap:2px;padding:6px 10px;border-radius:10px;background:var(--accent-soft)}
  .add .lab{color:var(--accent)}
  .q{display:flex;flex-direction:column;gap:6px;padding:9px 12px;border-radius:12px;background:color-mix(in srgb,var(--mark) 9%,var(--card-solid));border:1px solid color-mix(in srgb,var(--mark) 22%,transparent)}
  .qTop{display:flex;align-items:center;gap:10px}
  .qWords{flex:1;min-width:0;color:var(--mark);line-height:1.45;overflow-wrap:anywhere}
  .ansBtn{flex:none;background:var(--card-solid)}
  .qAns{margin:0;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}
  .qActs{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;font-size:.78rem;color:var(--ink-soft)}
  .linkBtn{display:inline-flex;align-items:center;min-height:30px;padding:0;border:0;background:none;color:var(--accent);font:inherit;font-size:.78rem;font-weight:500}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:6px}
  .grid.one{grid-template-columns:1fr}
  .row{flex-wrap:wrap}
  .acts{gap:6px}
  @media (prefers-reduced-motion:reduce){.nItem{transition:none}}
</style>
