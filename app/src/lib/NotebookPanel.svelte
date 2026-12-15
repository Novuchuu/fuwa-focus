<script lang="ts">
  import { untrack } from 'svelte';
  import { backStep } from './back.svelte';
  import { hold, held, moveTo, idsOf, putInOrder, type HoldItem, type HoldOpts } from './hold.svelte';
  import { homeTaps, notebookGo } from './nav.svelte';
  import { slide } from 'svelte/transition';
  import { S, save } from './store.svelte';
  import { clock } from './clock.svelte';
  import { face, nameOf } from './mine.svelte';
  import { colorHex } from './colors';
  import { dayDate } from './fmt';
  import { keyOf, addDays } from './together';
  import { day } from './dates';
  import { newNote, bookOf, openQuestions, answered, thisWeek, bookParts, search, pickFor, pickReminderLine, pickNoteLong, PICK_CLAMP_LINES, byDay, NOTE_MAX, KEEP_NOTES, SNOOZE_DAYS, answer, snooze, isAnswered, hasOpenQuestion, questionsOf, type Q } from './notes';
  import { alive } from '@fuwa/core/merge';
  import { plainText } from './md';
  import { dropNoteFiles } from './mine.svelte';
  import { drafts, draftFor, keepDraft } from './drafts.svelte';
  import NoteComposer from './NoteComposer.svelte';
  import MdView from './MdView.svelte';
  import NoteItem from './NoteItem.svelte';
  import { trashNote, restore as restoreTrashed } from './trash';
  import MergeSheet from './MergeSheet.svelte';
  import { chapterOfNote, chapterOn, undoMerge, moveNote, type MergeUndo } from './chapters';
  import ExportNotes from './ExportNotes.svelte';
  import type { Note, NoteMedia } from './types';

  /*
   * The Notebook tab. Home: Hana's pick of the day, open questions, this week's newest notes, and a cover per
   * habit. A cover opens that notebook: this week and last week in full, everything before as one timeline
   * with search. Notes are Markdown with photos and videos; a ?question? line stays open until it is answered,
   * and its answer is kept with the note.
   */
  type View = { kind: 'home' } | { kind: 'book'; b: string; focus: string } | { kind: 'answered' } | { kind: 'hidden' };
  let view = $state<View>({ kind: 'home' });
  /* The phone's back gesture goes up a level: a notebook to the shelf (or to Hidden notebooks, if it's hidden there). */
  backStep(
    () => view.kind !== 'home',
    () => {
      const v = view;
      goHome(v.kind === 'book' && S.habits.find((h) => h.id === v.b)?.hide ? { kind: 'hidden' } : { kind: 'home' });
    }
  );
  let writing = $state<{ b: string } | null>(null);
  /** The notebook a note from the home page goes in. */
  let draftB = $state('');
  let draft = $state('');
  let draftMedia = $state<NoteMedia[]>([]);
  let expanded = $state(false);
  let query = $state('');
  /** Open questions answered while on this page stay in view, as a pair, until the page is left ("noteId|key"). */
  let justAnswered = $state<string[]>([]);
  let answering = $state('');
  let answerText = $state('');
  let pickMode = $state<'' | 'answer'>('');
  let pickText = $state('');
  let pickExpanded = $state(false);
  let undo = $state<{ id: string; n: Note } | null>(null);
  let focusId = $state('');
  let bookMenu = $state(false);
  let merging = $state<string | null>(null);
  let mergeUndo = $state<{ undo: MergeUndo; text: string } | null>(null);
  function mergeDone(r?: { undo: MergeUndo; text: string; to: string }) {
    merging = null;
    if (!r) return;
    undo = null;
    mergeUndo = { undo: r.undo, text: r.text };
    openBook(r.to);
  }
  /* Moving one note (⋯ → Move to…), from NoteItem. */
  function moveOne(n: Note, to: string) {
    moveNote(S, n, to);
    save();
  }
  let topEl = $state<HTMLElement>();

  const td = $derived(clock.day);
  const reduce = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dur = () => (reduce() ? 0 : 200);

  const books = $derived.by(() => {
    /* Archived habits' notebooks stay on the shelf, after the others and softer, so old notes are easy to find. */
    const row = (h: (typeof S.habits)[number]) => ({ b: h.id, name: h.name, color: colorHex(h.color), n: S.notes.filter((x) => bookOf(x, S.habits) === h.id).length, arch: !!h.arch });
    const shown = alive(S.habits).filter((h) => !h.hide);
    const out = [...shown.filter((h) => !h.arch).map(row), ...shown.filter((h) => h.arch).map(row).filter((x) => x.n > 0)];
    const loose = S.notes.filter((x) => bookOf(x, S.habits) === '').length;
    if (loose) out.push({ b: '', name: 'Loose notes', color: '', n: loose, arch: false });
    return out;
  });
  /* Notebooks hidden from the shelf (⋯ → Hide from the shelf). They still open from "Hidden notebooks" and still get notes. */
  const hiddenBooks = $derived(
    alive(S.habits)
      .filter((h) => h.hide)
      .map((h) => ({ b: h.id, name: h.name, color: colorHex(h.color), n: S.notes.filter((x) => bookOf(x, S.habits) === h.id).length, arch: !!h.arch }))
  );
  function setHidden(b: string, hide: boolean) {
    const h = S.habits.find((x) => x.id === b);
    if (!h) return;
    h.hide = hide ? Date.now() : 0;
    bookMenu = false;
    save();
  }
  let exportOpen = $state(false);
  /* What holding a notebook on the shelf offers (the same as the ⋯ inside it). Dragging moves it on the shelf. */
  function bookHold(bk: { b: string; name: string; n: number; arch: boolean }): HoldOpts {
    const items: HoldItem[] = [];
    if (bk.b) items.push({ icon: '👁', label: 'Hide from the shelf', run: () => setHidden(bk.b, true) });
    if (bk.n) items.push({ icon: '⇄', label: 'Move all notes to…', run: () => (merging = bk.b) });
    if (bk.n) items.push({ icon: '⤓', label: `Export ${bk.name}`, run: () => { openBook(bk.b); exportOpen = true; requestAnimationFrame(() => document.getElementById('nbExport')?.scrollIntoView({ block: 'center' })); } });
    return { label: bk.name, items: () => items, drag: bk.b && !bk.arch ? { group: 'books', id: bk.b, name: bk.name, move: (id, to) => moveTo(S.habits, id, to), done: save, order: () => idsOf(S.habits), setOrder: (ids) => putInOrder(S.habits, ids) } : undefined };
  }
  /* Tapping Notebook at the top while already in it comes back here. */
  let taps = homeTaps.notebook;
  $effect(() => {
    if (homeTaps.notebook !== taps) {
      taps = homeTaps.notebook;
      goHome();
    }
  });
  /* The Random note widget opens the notebook at its note. */
  $effect(() => {
    const id = notebookGo.note;
    if (!id) return;
    untrack(() => {
      notebookGo.note = '';
      const n = S.notes.find((x) => x.id === id);
      if (n) openBook(noteBook(n), n.id);
    });
  });
  const bookName = (b: string) => (b ? (S.habits.find((h) => h.id === b)?.name ?? 'Notebook') : 'Loose notes');
  const bookColor = (b: string) => {
    const h = S.habits.find((x) => x.id === b);
    return h ? colorHex(h.color) : 'var(--ink-soft)';
  };
  const noteBook = (n: Note) => bookOf(n, S.habits);
  const linkName = (n: Note) => (noteBook(n) ? bookName(noteBook(n)) : 'Loose notes');

  const qid = (q: Q) => q.n.id + '|' + q.k;
  const open = $derived(openQuestions(S.notes));
  const shownQs = $derived.by(() => {
    const done = answered(S.notes).filter((q) => justAnswered.includes(qid(q)));
    return [...open, ...done].sort((a, b) => a.n.at - b.n.at);
  });
  const doneQs = $derived(answered(S.notes));
  const week = $derived.by(() => {
    void clock.day;
    return thisWeek(S.notes, td);
  });
  const weekDays = $derived(byDay(week));
  const pick = $derived.by(() => {
    void clock.day;
    /* At most one note a day. Questions hide after you answer or snooze; resurfaced notes stay as a reminder. */
    if (S.pickDone.d === td) return null;
    return pickFor(S.notes, td);
  });
  $effect(() => {
    void pick?.note.id;
    pickExpanded = false;
  });
  function togglePickExpand() {
    pickExpanded = !pickExpanded;
  }

  function goHome(v: View = { kind: 'home' }) {
    go(v);
    requestAnimationFrame(() => topEl?.scrollIntoView({ block: 'start' }));
  }
  function go(v: View) {
    view = v;
    bookMenu = false;
    exportOpen = false;
    justAnswered = [];
    answering = '';
    query = '';
    writing = null;
    undo = null;
  }
  function openBook(b: string, focus = '') {
    go({ kind: 'book', b, focus });
    /* Opened at a note: that note scrolls itself into view; otherwise start at the top. */
    if (!focus) requestAnimationFrame(() => topEl?.scrollIntoView({ block: 'start' }));
    if (focus) {
      focusId = focus;
      setTimeout(() => (focusId = ''), 2600);
    }
  }

  /* A new note is kept as it's written (drafts.svelte.ts) and comes back after a crash. A note being edited or
     added to comes back too: its notebook opens at it (NoteItem picks up the words). */
  let restored = false;
  $effect(() => {
    if (!drafts.ready) return;
    if (!restored) {
      restored = true;
      untrack(() => {
        const d = draftFor('new');
        if (d && !writing) {
          const b = d.b && S.habits.some((h) => h.id === d.b) ? d.b : '';
          writing = { b };
          draftB = b;
          draft = d.t;
          draftMedia = d.media;
          return;
        }
        const k = Object.keys(drafts.all).find((x) => x.startsWith('edit:') || x.startsWith('add:'));
        const n = k ? S.notes.find((x) => x.id === k.slice(k.indexOf(':') + 1)) : undefined;
        if (n && S.habits.some((h) => h.id === n.h)) openBook(n.h, n.id);
      });
    }
    const w = writing;
    const t = draft;
    const media = draftMedia;
    const b = draftB;
    untrack(() => keepDraft('new', w ? { t, media, b } : null));
  });

  /* Writing a note from here (not after a session). */
  function startWriting(b: string) {
    writing = { b };
    draftB = b;
    draft = '';
    draftMedia = [];
  }
  function cancelWriting() {
    dropNoteFiles(draftMedia);
    draftMedia = [];
    writing = null;
  }
  function saveDraft() {
    const v = draft.trim();
    if ((!v && !draftMedia.length) || !writing) return;
    const h = S.habits.find((x) => x.id === draftB);
    S.notes.push(newNote(v, { h: h?.id ?? '', hn: h?.name ?? '', media: draftMedia }));
    if (S.notes.length > KEEP_NOTES) S.notes = S.notes.slice(-KEEP_NOTES);
    save();
    draftMedia = [];
    writing = null;
  }

  /* Open questions: answer in place; the pair stays shown until the page is left. */
  function startAnswer(q: Q) {
    answering = qid(q);
    answerText = '';
  }
  function finishAnswer(q: Q, withText: boolean) {
    answer(q.n, q.k, withText ? answerText : '');
    justAnswered = [...justAnswered, qid(q)];
    answering = '';
    save();
  }

  /* Hana's pick: dealt with once, then gone until tomorrow. */
  function pickDone(n: Note) {
    S.pickDone = { d: td, id: n.id };
    pickMode = '';
    pickText = '';
    save();
  }
  function pickNotYet(n: Note, q?: Q) {
    if (q) snooze(n, q.k, day(addDays(keyOf(td), SNOOZE_DAYS)));
    pickDone(n);
  }
  function pickSave(n: Note, q: Q) {
    const v = pickText.trim().slice(0, NOTE_MAX);
    answer(n, q.k, v);
    pickDone(n);
  }

  /* Deleting moves the note to Recently deleted (trash.ts); Undo brings it straight back from there. */
  function del(n: Note) {
    const id = trashNote(S, n.id);
    if (!id) return;
    undo = { id, n: $state.snapshot(n) as Note };
    save();
  }
  function restore() {
    if (!undo) return;
    restoreTrashed(S, undo.id);
    undo = null;
    save();
  }

  /* What "Export" takes: every notebook with notes (habits in their order, then the loose notes), or one. */
  const exportAll = () => books.map((bk) => ({ name: bk.name, notes: S.notes.filter((n) => noteBook(n) === bk.b) }));
  const exportOne = (b: string) => () => [{ name: bookName(b), notes: S.notes.filter((n) => noteBook(n) === b) }];

  /* Chapters (experimental): in a notebook whose habit has chapters, tabs pick one; the current chapter first. */
  let chap = $state<string>('');
  const bookId = $derived(view.kind === 'book' ? view.b : null);
  const bookHabit = $derived(bookId === null ? null : (S.habits.find((h) => h.id === bookId) ?? null));
  const chapters = $derived(S.labs.chapters && bookHabit && bookHabit.ch.length ? alive(bookHabit.ch).slice().reverse() : []);
  $effect(() => {
    /* Opening a notebook starts on its current chapter. */
    void view;
    const focus = view.kind === 'book' ? view.focus : '';
    const focusNote = focus ? S.notes.find((n) => n.id === focus) : undefined;
    if (!bookHabit || !chapters.length) chap = '';
    else if (focusNote) chap = chapterOfNote(bookHabit, focusNote)?.id ?? '';
    else chap = chapterOn(bookHabit, clock.day)?.id ?? '';
  });
  const parts = $derived.by(() => {
    if (view.kind !== 'book') return null;
    const b = view.b;
    const all = S.notes.filter((n) => noteBook(n) === b);
    const mine = chap && bookHabit ? all.filter((n) => chapterOfNote(bookHabit, n)?.id === chap) : all;
    return { all: mine, total: all.length, ...bookParts(mine, td), hits: query.trim() ? search(all, query).sort((a, x) => x.at - a.at) : null };
  });
</script>

<section class="panel" id="p-notebook" aria-label="Notebook">
  <div class="topMark" bind:this={topEl}></div>

  {#snippet writer(fixed: boolean)}
    <div class="card writer">
      {#if !fixed}
        <label class="sub small" for="nbHabit">Which notebook</label>
        <select id="nbHabit" bind:value={draftB}>
          {#each alive(S.habits) as h (h.id)}<option value={h.id}>{h.name}</option>{/each}
          <option value="">Loose notes (no habit)</option>
        </select>
      {/if}
      <NoteComposer bind:text={draft} bind:media={draftMedia} label="Your note" autofocus />
      <div class="row">
        <button type="button" class="btn sm primary" disabled={!draft.trim() && !draftMedia.length} onclick={saveDraft}>Save note</button>
        <button type="button" class="btn sm" onclick={cancelWriting}>Cancel</button>
      </div>
    </div>
  {/snippet}

  {#snippet undoBar()}
    <div class="undo nbUndo" aria-live="polite">
      {#if undo}
        <span>Deleted a note.</span>
        <button class="btn sm" type="button" onclick={restore}>Undo</button>
      {:else if mergeUndo}
        <span>{mergeUndo.text}</span>
        <button class="btn sm" type="button" onclick={() => { if (mergeUndo) undoMerge(S, mergeUndo.undo); mergeUndo = null; save(); }}>Undo</button>
      {/if}
    </div>
  {/snippet}

  {#if view.kind === 'book' && parts}
    {@const b = view.b}
    {@const hidden = !!S.habits.find((h) => h.id === b)?.hide}
    <div class="topRow">
      <button type="button" class="back" onclick={() => goHome(hidden ? { kind: 'hidden' } : { kind: 'home' })}>‹ {hidden ? 'Hidden notebooks' : 'Notebook'}</button>
      <button type="button" class="moreBook" aria-label="More for {bookName(b)}" aria-expanded={bookMenu} onclick={() => (bookMenu = !bookMenu)}>⋯</button>
      {#if bookMenu}
        <div class="bookMenu">
          {#if b}<button type="button" onclick={() => setHidden(b, !hidden)}><span aria-hidden="true">👁</span>{hidden ? 'Show on the shelf' : 'Hide from the shelf'}</button>{/if}
          {#if parts.total}<button type="button" onclick={() => { bookMenu = false; merging = b; }}><span aria-hidden="true">⇄</span>Move all notes to…</button>{/if}
          {#if parts.all.length}<button type="button" onclick={() => { bookMenu = false; exportOpen = true; requestAnimationFrame(() => document.getElementById('nbExport')?.scrollIntoView({ block: 'center' })); }}><span aria-hidden="true">⤓</span>Export {bookName(b)}</button>{/if}
        </div>
      {/if}
    </div>
    <div class="bookHead">
      <i class="cdot" style="background:{bookColor(b)}"></i>
      <h2>{bookName(b)}</h2>
      <button type="button" class="btn sm primary" onclick={() => startWriting(b)}>＋ Write</button>
    </div>
    {@const openHere = openQuestions(parts.all).length}
    <p class="sub small headSub">
      {parts.all.length === 1 ? '1 note' : parts.all.length + ' notes'}{#if openHere} · {openHere} open {openHere === 1 ? 'question' : 'questions'}{/if}
    </p>
    {#if writing}{@render writer(true)}{/if}
    {@render undoBar()}
    {#if chapters.length}
      <div class="pickChips chapTabs" role="group" aria-label="Chapters">
        {#each chapters as c (c.id)}
          <button type="button" aria-pressed={chap === c.id} onclick={() => (chap = c.id)}>{c.name}{bookHabit && chapterOn(bookHabit, clock.day)?.id === c.id ? ' · now' : ''}</button>
        {/each}
        <button type="button" aria-pressed={chap === ''} onclick={() => (chap = '')}>All</button>
      </div>
    {/if}

    {#if !parts.all.length && chap}
      <p class="sub small">No notes in this chapter yet.</p>
    {:else if !parts.all.length}
      <div class="empty">
        <img src={face(S.look, 'calm')} alt="" width="120" height="120" />
        <p class="sub">Nothing in {bookName(b)} yet. A note you write after a {b ? bookName(b) : ''} session lands here.</p>
      </div>
    {:else}
      <input type="search" class="find" placeholder="Search {bookName(b)}" aria-label="Search {bookName(b)}" bind:value={query} />
      {#if parts.hits}
        <div class="card">
          <h3 class="cardTitle">{parts.hits.length ? (parts.hits.length === 1 ? '1 note' : parts.hits.length + ' notes') : 'Nothing matches'}</h3>
          {#each parts.hits as n (n.id)}<NoteItem {n} ondelete={del} onmove={moveOne} />{/each}
        </div>
      {:else}
        {#each [{ title: 'This week', list: parts.now }, { title: 'Last week', list: parts.last }] as sec (sec.title)}
          {#if sec.list.length}
            <div class="card">
              <h3 class="cardTitle">{sec.title}</h3>
              {#each sec.list as n (n.id)}<NoteItem {n} focus={focusId === n.id} ondelete={del} onmove={moveOne} />{/each}
            </div>
          {/if}
        {/each}
        {#if parts.before.length}
          <div class="card">
            <h3 class="cardTitle">Everything before</h3>
            <div class="timeline">
              {#each parts.before as n (n.id)}
                <div class="tl" class:q={hasOpenQuestion(n)} class:a={!hasOpenQuestion(n) && questionsOf(n).length > 0}><NoteItem {n} focus={focusId === n.id} ondelete={del} onmove={moveOne} /></div>
              {/each}
            </div>
          </div>
        {/if}
      {/if}
      <div id="nbExport"><ExportNotes books={exportOne(b)} all={false} name={bookName(b)} bind:open={exportOpen} /></div>
    {/if}
  {:else if view.kind === 'hidden'}
    <button type="button" class="back" onclick={() => goHome()}>‹ Notebook</button>
    <h2>Hidden notebooks</h2>
    {#if hiddenBooks.length}
      <div class="covers">
        {#each hiddenBooks as bk (bk.b)}
          <button type="button" class="cover" class:arch={bk.arch} style="--c:{bk.color}" onclick={() => openBook(bk.b)}>
            <span class="cName">{bk.name}</span>
            <span class="cCount">{bk.n === 0 ? 'No notes yet' : bk.n === 1 ? '1 note' : bk.n + ' notes'}</span>
          </button>
        {/each}
      </div>
      <p class="sub small">Notes still land in them after a session. ⋯ → Show on the shelf to bring one back.</p>
    {:else}
      <p class="sub small">None hidden.</p>
    {/if}
  {:else if view.kind === 'answered'}
    <button type="button" class="back" onclick={() => goHome()}>‹ Notebook</button>
    <h2>Answered questions</h2>
    {@render undoBar()}
    <div class="card">
      {#each doneQs as q (qid(q))}
        <div class="qa">
          <p class="qText"><b class="qMark">?&nbsp;</b>{q.text}</p>
          {#if q.ans?.a}<div class="answer"><p>{q.ans.a}</p></div>{/if}
          <button type="button" class="linkBtn" onclick={() => openBook(noteBook(q.n), q.n.id)}><i style="background:{bookColor(noteBook(q.n))}"></i>See it in {linkName(q.n)} ›</button>
        </div>
      {:else}
        <p class="sub">No answered questions yet.</p>
      {/each}
    </div>
  {:else}
    <div class="bookHead">
      <h2>Notebook</h2>
      {#if !writing}<button type="button" class="btn sm primary" onclick={() => startWriting(S.link && S.habits.some((h) => h.id === S.link) ? S.link : (S.habits[0]?.id ?? ''))}>＋ New note</button>{/if}
    </div>
    {#if writing}{@render writer(false)}{/if}
    {@render undoBar()}

    {#if pick}
      {@const n = pick.note}
      {@const pickBody = pick.q ? pick.q.text + '?' : n.t}
      {@const pickLong = pickNoteLong(pickBody)}
      <div class="card pick">
        <div class="hanaHead">
          <img src={face(S.look, 'joy')} alt="" width="44" height="44" />
          <p>
            <b>{pickReminderLine(pick.kind, pick.ago, n.d)}</b>{#if pick.kind === 'question'} Did you find out?{/if}
            <small>{nameOf(S.look)}</small>
          </p>
        </div>
        <div class="pickNoteWrap" class:expanded={pickExpanded || !pickLong}>
          {#if pickLong}
            <button type="button" class="pickNoteHit" aria-expanded={pickExpanded} onclick={togglePickExpand}>
              <blockquote class="pickNote" style="border-color:{bookColor(noteBook(n))}">
                {#if pick.q}<span class="pickQ" class:clamp={!pickExpanded}>{pick.q.text}?</span>{:else}<MdView text={n.t} clamp={pickExpanded ? 0 : PICK_CLAMP_LINES} />{/if}
              </blockquote>
            </button>
          {:else}
            <blockquote class="pickNote" style="border-color:{bookColor(noteBook(n))}">
              {#if pick.q}{pick.q.text}?{:else}<MdView text={n.t} />{/if}
            </blockquote>
          {/if}
        </div>
        {#if pickLong}
          <button type="button" class="pickToggle" aria-expanded={pickExpanded} onclick={togglePickExpand}>{pickExpanded ? 'Show less ⌃' : 'Read all ⌄'}</button>
        {/if}
        {#if pickMode}
          <label class="sub small" for="pickIn">What's the answer?</label>
          <textarea id="pickIn" class="noteBox" maxlength={NOTE_MAX} bind:value={pickText}></textarea>
          <div class="row">
            <button type="button" class="btn sm primary" onclick={() => pick.q && pickSave(n, pick.q)}>{pickText.trim() ? 'Save answer' : 'Just mark answered'}</button>
            <button type="button" class="btn sm" onclick={() => (pickMode = '')}>Cancel</button>
          </div>
        {:else if pick.kind === 'question'}
          <div class="row">
            <button type="button" class="btn sm primary" onclick={() => { pickMode = 'answer'; pickText = ''; }}>Yes, add the answer</button>
            <button type="button" class="btn sm" onclick={() => pickNotYet(n, pick.q)}>Not yet</button>
            <button type="button" class="linkBtn push" onclick={() => openBook(noteBook(n), n.id)}>In {linkName(n)} ›</button>
          </div>
        {:else}
          <button type="button" class="linkBtn" onclick={() => openBook(noteBook(n), n.id)}>In {linkName(n)} ›</button>
        {/if}
      </div>
    {/if}

    {#if shownQs.length}
      <div class="card qs">
        <div class="qsHead">
          <h3 class="cardTitle q">Open questions · {open.length}</h3>
          {#if doneQs.length}<button type="button" class="linkBtn" onclick={() => goHome({ kind: 'answered' })}>Answered · {doneQs.length} ›</button>{/if}
        </div>
        {#each shownQs as q (qid(q))}
          <div class="qRow" transition:slide={{ duration: dur() }}>
            {#if isAnswered(q)}
              <span class="lab ans">Answered</span>
              <p class="qText">{q.text}?</p>
              {#if q.ans?.a}<div class="answer"><p>{q.ans.a}</p></div>{/if}
              <div class="row between">
                <button type="button" class="linkBtn" onclick={() => openBook(noteBook(q.n), q.n.id)}>See it in {linkName(q.n)} ›</button>
              </div>
            {:else}
              <div class="qLine">
                <div class="qMain">
                  <p class="qText clamp">{q.text}?</p>
                  <button type="button" class="linkBtn" onclick={() => openBook(noteBook(q.n), q.n.id)}><i style="background:{bookColor(noteBook(q.n))}"></i>In {linkName(q.n)} ›</button>
                </div>
                {#if answering !== qid(q)}<button type="button" class="btn sm" onclick={() => startAnswer(q)}>Answer</button>{/if}
              </div>
              {#if answering === qid(q)}
                <div class="ansBox" transition:slide={{ duration: dur() }}>
                  <label class="sub small" for="qa-{qid(q)}">What's the answer? <span class="soft">(optional)</span></label>
                  <textarea id="qa-{qid(q)}" class="noteBox" maxlength={NOTE_MAX} bind:value={answerText}></textarea>
                  <div class="row">
                    <button type="button" class="btn sm primary" disabled={!answerText.trim()} onclick={() => finishAnswer(q, true)}>Save</button>
                    <button type="button" class="btn sm" onclick={() => finishAnswer(q, false)}>No answer, just done</button>
                    <button type="button" class="btn sm" onclick={() => (answering = '')}>Cancel</button>
                  </div>
                </div>
              {/if}
            {/if}
          </div>
        {/each}
      </div>
    {:else if doneQs.length}
      <button type="button" class="linkBtn alone" onclick={() => goHome({ kind: 'answered' })}>Answered questions · {doneQs.length} ›</button>
    {/if}

    <div class="secHead">
      <h3>This week</h3>
      <span class="sub small">{week.length ? (week.length === 1 ? '1 note' : week.length + ' notes') : ''}</span>
    </div>
    {#if !week.length}
      <p class="sub small none">Nothing written this week yet.</p>
    {:else}
      <div class="card weekList">
        {#each weekDays as g (g.d)}
          {#if expanded}
            <div class="dayHead" transition:slide={{ duration: dur() }}>{g.d === td ? dayDate(keyOf(g.d)) + ' · today' : dayDate(keyOf(g.d))}</div>
          {/if}
          {#each g.notes as n (n.id)}
            {#if expanded || week.indexOf(n) < 3}
              <button type="button" class="wRow" transition:slide={{ duration: dur() }} onclick={() => openBook(noteBook(n), n.id)}>
                <i style="background:{bookColor(noteBook(n))}"></i>
                <span class="wText">{#if hasOpenQuestion(n)}<b class="qMark">?&nbsp;</b>{/if}{#if n.media.length}<span class="wPic" aria-label="with photos">📷&nbsp;</span>{/if}{plainText(n.t)}</span>
                {#if !expanded}<span class="wDay">{g.d === td ? 'Today' : dayDate(keyOf(g.d)).slice(0, 3)}</span>{/if}
              </button>
            {/if}
          {/each}
        {/each}
      </div>
      {#if week.length > 3}
        <button type="button" class="btn sm showAll" aria-expanded={expanded} onclick={() => (expanded = !expanded)}>{expanded ? 'Show less ⌃' : `Show all ${week.length}, by day ⌄`}</button>
      {/if}
    {/if}

    <div class="secHead"><h3>Your notebooks</h3>{#if books.filter((b) => b.b && !b.arch).length > 1}<button class="lnk" type="button" onclick={() => { held.arranging = 'books'; held.done = save; }}>Rearrange</button>{/if}</div>
    {#if books.length}
      <div class="covers">
        {#each books as bk (bk.b || 'loose')}
          <button type="button" class="cover" class:loose={!bk.b} class:arch={bk.arch} style={bk.b ? `--c:${bk.color}` : ''} onclick={() => openBook(bk.b)} use:hold={bookHold(bk)}>
            <span class="cName">{bk.name}{#if bk.arch}<small class="cArch">archived</small>{/if}</span>
            <span class="cCount">{bk.n === 0 ? 'No notes yet' : bk.n === 1 ? '1 note' : bk.n + ' notes'}</span>
          </button>
        {/each}
      </div>
    {:else if !hiddenBooks.length}
      <p class="sub small">Add a habit under Habits › Edit, and it gets a notebook here.</p>
    {/if}
    {#if hiddenBooks.length}<button type="button" class="linkBtn alone" onclick={() => goHome({ kind: 'hidden' })}>Hidden notebooks · {hiddenBooks.length} ›</button>{/if}
    {#if S.notes.length}<ExportNotes books={exportAll} all={true} name="All notes" />{/if}
  {/if}
  {#if merging !== null}<MergeSheet from={merging} onclose={mergeDone} />{/if}
</section>

<style>
  .topMark{height:0;margin-bottom:-16px;scroll-margin-top:90px}
  .nbUndo:empty{min-height:0;margin-top:-16px}
  .bookHead{display:flex;align-items:center;gap:10px}
  .bookHead h2{flex:1;margin:0}
  .headSub{margin:-10px 0 0}
  .cdot{width:14px;height:14px;border-radius:50%;flex:none}
  .back{align-self:flex-start;min-height:44px;margin:-6px 0 -10px -8px;padding:0 8px;border:0;background:none;color:var(--accent);font:inherit;font-size:.92rem}
  .card{display:flex;flex-direction:column;gap:4px;padding:12px 14px;border:1px solid var(--rule);border-radius:16px;background:var(--card)}
  .writer{gap:8px}
  .cardTitle{margin:0;font-size:.92rem;font-weight:700}
  .cardTitle.q{color:var(--mark)}
  .small{font-size:.84rem}
  .soft{color:var(--ink-soft)}
  .find{width:100%;box-sizing:border-box;min-height:44px;padding:0 14px;border:1px solid var(--rule);border-radius:999px;background:var(--card-solid);color:var(--ink);font:inherit}
  .timeline{display:flex;flex-direction:column}
  .tl{position:relative;padding-left:22px}
  .tl::before{content:'';position:absolute;left:5px;top:0;bottom:0;width:2px;background:var(--rule)}
  .tl:last-child::before{bottom:auto;height:22px}
  .tl::after{content:'';position:absolute;left:0;top:16px;width:12px;height:12px;border-radius:50%;background:var(--card-solid);border:2px solid var(--rule);box-sizing:border-box}
  .tl.q::after{background:var(--mark);border-color:var(--mark)}
  .tl.a::after{background:var(--accent);border-color:var(--accent)}
  .qa{display:flex;flex-direction:column;padding-bottom:6px}
  .qa + .qa{border-top:1px solid var(--rule)}
  .linkBtn{display:inline-flex;align-items:center;gap:6px;align-self:flex-start;min-height:32px;padding:0;border:0;background:none;color:var(--accent);font:inherit;font-size:.84rem;font-weight:500}
  .linkBtn i{width:8px;height:8px;border-radius:50%}
  .linkBtn.push{margin-left:auto;align-self:center}
  .linkBtn.alone{min-height:40px}
  .pick{gap:10px}
  .hanaHead{display:flex;gap:10px;align-items:center}
  .hanaHead img{width:44px;height:44px;flex:none;border-radius:50%;object-fit:cover;background:var(--accent-soft);border:1px solid var(--rule)}
  .hanaHead p{margin:0;font-size:.9rem;line-height:1.45}
  .hanaHead small{display:block;color:var(--ink-soft);font-size:.74rem}
  blockquote{margin:0;padding-left:12px;border-left:3px solid;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere}
  .pickNoteWrap{--pick-clamp:6;overflow:hidden;max-height:calc(1.55em * var(--pick-clamp) + 4px);transition:max-height var(--pick-dur,.22s) ease}
  .pickQ{display:block;white-space:pre-wrap;overflow-wrap:anywhere}
  .pickQ.clamp{display:-webkit-box;-webkit-line-clamp:6;line-clamp:6;-webkit-box-orient:vertical;overflow:hidden;white-space:normal}
  .pickNoteWrap.expanded{max-height:min(70vh,4000px)}
  @media (prefers-reduced-motion:reduce){.pickNoteWrap{transition:none}}
  .pickNoteHit{display:block;width:100%;margin:0;padding:0;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}
  .pickNoteHit:focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-radius:4px}
  .pickNoteHit .pickNote{margin:0}
  .pickToggle{align-self:flex-start;min-height:36px;padding:0 6px;border:0;background:none;color:var(--accent);font:inherit;font-size:.84rem;font-weight:500;cursor:pointer}
  .pickToggle:focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-radius:6px}
  .qsHead{display:flex;justify-content:space-between;align-items:center;gap:8px;padding-bottom:4px}
  .qRow{display:flex;flex-direction:column;gap:6px;padding:10px 0;border-top:1px solid var(--rule)}
  .qLine{display:flex;align-items:center;gap:10px}
  .qMain{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
  .qText{margin:0;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere}
  .clamp{display:-webkit-box;-webkit-line-clamp:2;line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .ansBox{display:flex;flex-direction:column;gap:8px}
  .lab{font-size:.7rem;font-weight:700;letter-spacing:.05em;text-transform:uppercase}
  .lab.ans{color:var(--accent)}
  .answer{padding:8px 10px 8px 12px;border-left:3px solid var(--accent);border-radius:0 10px 10px 0;background:var(--accent-soft)}
  .answer p{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
  .between{justify-content:space-between;align-items:center;flex-wrap:wrap}
  .row{flex-wrap:wrap}
  .secHead{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:-6px}
  .secHead h3{margin:0;font-family:var(--display);font-weight:500;font-size:1.1rem}
  .none{margin:0}
  .weekList{padding:2px 14px}
  .dayHead{padding:10px 0 2px;font-size:.72rem;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--ink-soft)}
  .wRow{display:flex;align-items:center;gap:10px;width:100%;min-height:44px;padding:0;border:0;border-top:1px solid var(--rule);background:none;color:inherit;font:inherit;font-size:.9rem;text-align:left}
  .weekList > .wRow:first-child,.dayHead + .wRow{border-top:0}
  .wRow i{width:9px;height:9px;border-radius:50%;flex:none}
  .wText{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .qMark{color:var(--mark)}
  .wDay{flex:none;font-size:.76rem;color:var(--ink-soft)}
  .showAll{align-self:center;margin-top:-6px}
  .covers{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}
  .cover{display:flex;flex-direction:column;justify-content:space-between;align-items:flex-start;gap:10px;min-height:112px;padding:12px 12px 12px 18px;border:0;border-radius:6px 14px 14px 6px;background:var(--c);color:#fff;font:inherit;text-align:left;box-shadow:inset 6px 0 0 rgba(0,0,0,.14),0 3px 0 rgba(0,0,0,.08)}
  .cName{font-family:var(--display);font-size:1.15rem;line-height:1.25;text-shadow:0 1px 2px rgba(0,0,0,.25);overflow-wrap:anywhere}
  .cCount{padding:3px 9px;border-radius:999px;background:rgba(255,255,255,.92);color:#2c2b36;font-size:.76rem}
  .cover.arch{opacity:.55}
  .cArch{display:block;font-size:.7rem;font-weight:400;opacity:.9}
  .topRow{position:relative;display:flex;align-items:center;justify-content:space-between}
  .topRow .back{margin-bottom:-6px}
  .moreBook{width:44px;height:44px;margin:-6px -8px -6px 0;border:0;border-radius:50%;background:none;color:var(--ink-soft);font-size:1.35rem;line-height:1}
  .bookMenu{position:absolute;right:0;top:42px;z-index:5;min-width:230px;display:flex;flex-direction:column;padding:6px;border:1px solid var(--rule);border-radius:14px;background:var(--card-solid);box-shadow:0 8px 24px rgba(0,0,0,.15)}
  .bookMenu button{display:flex;align-items:center;gap:10px;min-height:44px;padding:0 12px;border:0;border-radius:9px;background:none;text-align:left;font:inherit;color:var(--ink)}
  .bookMenu button span{width:1.2em;text-align:center;color:var(--ink-soft)}
  .chapTabs{margin:2px 0}
  .cover.loose{background:var(--card);color:var(--ink);border:1.5px dashed var(--rule);box-shadow:none}
  .cover.loose .cName{text-shadow:none}
  .cover.loose .cCount{background:var(--accent-soft)}
  .cover:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
</style>
