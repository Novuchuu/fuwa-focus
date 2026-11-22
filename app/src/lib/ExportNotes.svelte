<script lang="ts">
  import { slide } from 'svelte/transition';
  import { copyText, fileWays, saveFile, sendFile, showSaved, onDesktopApp } from './native';
  import { exportNotes, exportName, cardCount, FORMATS, type ExportBook, type ExportFormat } from './notesExport';

  /* "Export notes": one notebook or all of them, as Markdown, plain text or Org mode, saved, shared or copied. */
  let { books, all, name, open = $bindable(false) }: { books: () => ExportBook[]; all: boolean; name: string; open?: boolean } = $props();

  let format = $state<ExportFormat>('md');
  let msg = $state('');
  let saved = $state(false);
  const ways = fileWays();
  const reduce = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Anki only takes answered questions; with none, there is nothing to export in that format. */
  const cards = $derived(open && format === 'anki' ? cardCount(books()) : 0);
  const empty = $derived(format === 'anki' && cards === 0);

  const file = () => ({ name: exportName(all ? 'all' : name, format), text: exportNotes(format, books(), { all }) });

  async function save() {
    const f = file();
    const where = await saveFile(f.name, f.text);
    saved = !!where && onDesktopApp();
    msg = where ? `Saved ${f.name} to ${where}.` : "Couldn't save the file.";
  }
  function send() {
    const f = file();
    msg = sendFile(f.name, f.text) ? '' : "Couldn't open the share menu. Try Save to files.";
  }
  async function copy() {
    try {
      await copyText(file().text);
      msg = 'Copied. Paste it wherever you like.';
    } catch {
      msg = "Couldn't copy here. Try Save to files.";
    }
  }
</script>

<div class="exp">
  <button type="button" class="linkBtn" aria-expanded={open} onclick={() => { open = !open; msg = ''; }}>{open ? 'Close export' : all ? 'Export all notes' : `Export ${name}`}</button>
  {#if open}
    <div class="box" transition:slide={{ duration: reduce() ? 0 : 180 }}>
      <div class="seg" role="group" aria-label="File type">
        {#each FORMATS as f (f.id)}
          <button type="button" aria-pressed={format === f.id} onclick={() => { format = f.id; msg = ''; }}>{f.name}</button>
        {/each}
      </div>
      {#if format === 'anki'}
        <p class="sub small">
          {cards ? `${cards === 1 ? '1 answered question becomes a card' : cards + ' answered questions become cards'}` : 'No answered questions yet.'}
          {#if cards}In Anki: File → Import. Importing again updates the same cards.{/if}
        </p>
      {:else}
        <p class="sub small">
          {format === 'md' ? 'Opens in most notes apps (Obsidian, Joplin, GitHub…).' : format === 'txt' ? 'Opens anywhere, no formatting.' : 'For Emacs: questions become TODO / DONE headings.'}
          Oldest first, by month{all ? ', one section per notebook' : ''}.
        </p>
      {/if}
      <div class="row">
        <button type="button" class="btn sm primary" disabled={empty} onclick={save}>Save to files</button>
        {#if ways.send}<button type="button" class="btn sm" disabled={empty} onclick={send}>Share…</button>{/if}
        <button type="button" class="btn sm" disabled={empty} onclick={copy}>Copy</button>
      </div>
      {#if msg}
        <p class="sub small" role="status">{msg}{#if saved} <button type="button" class="linkBtn inline" onclick={showSaved}>Show it</button>{/if}</p>
      {/if}
    </div>
  {/if}
</div>

<style>
  .exp{display:flex;flex-direction:column;gap:8px}
  .box{display:flex;flex-direction:column;gap:10px;padding:12px 14px;border:1px solid var(--rule);border-radius:16px;background:var(--card)}
  .small{margin:0;font-size:.82rem}
  .row{flex-wrap:wrap}
  .linkBtn{align-self:flex-start;min-height:40px;padding:0;border:0;background:none;color:var(--accent);font:inherit;font-size:.88rem}
  .linkBtn.inline{min-height:0;font-size:inherit}
</style>
