<script lang="ts">
  import type { Snippet } from 'svelte';
  import { parse, type Block, type Inline } from './md';
  import { openLink } from './native';

  /*
   * A note's Markdown, drawn from md.ts's parsed pieces (never as HTML from the text). Questions are drawn by
   * the parent through `question`, so it can put the answer and the Answer button right there.
   */
  let { text, question, clamp = 0 }: { text: string; question?: Snippet<[Extract<Block, { t: 'q' }>]>; clamp?: number } = $props();
  const blocks = $derived(parse(text));
</script>

{#snippet inl(c: Inline[])}{#each c as x, i (i)}{#if x.t === 'text'}{x.v}{:else if x.t === 'b'}<b>{@render inl(x.c)}</b>{:else if x.t === 'i'}<i>{@render inl(x.c)}</i>{:else if x.t === 's'}<s>{@render inl(x.c)}</s>{:else if x.t === 'code'}<code>{x.v}</code>{:else if x.t === 'a'}<a href={x.url} rel="noopener noreferrer" target="_blank" onclick={(e) => { e.preventDefault(); openLink(x.url); }}>{@render inl(x.c)}</a>{/if}{/each}{/snippet}

<div class="md" class:clamp={clamp > 0} style={clamp ? `--clamp:${clamp}` : ''}>
  {#each blocks as b, i (i)}
    {#if b.t === 'h'}
      <div class="h h{b.level}" role="heading" aria-level={b.level + 2}>{@render inl(b.c)}</div>
    {:else if b.t === 'p'}
      <p>{#each b.lines as l, j (j)}{#if j}<br />{/if}{@render inl(l)}{/each}</p>
    {:else if b.t === 'ul'}
      <ul class:checks={b.items.some((x) => x.check !== null)}>
        {#each b.items as it, j (j)}<li class:check={it.check !== null}>{#if it.check !== null}<span class="cbox" class:on={it.check} aria-label={it.check ? 'done' : 'not done'}>{it.check ? '✓' : ''}</span>{/if}{@render inl(it.c)}</li>{/each}
      </ul>
    {:else if b.t === 'ol'}
      <ol start={b.start}>{#each b.items as it, j (j)}<li>{@render inl(it)}</li>{/each}</ol>
    {:else if b.t === 'quote'}
      <blockquote>{#each b.lines as l, j (j)}{#if j}<br />{/if}{@render inl(l)}{/each}</blockquote>
    {:else if b.t === 'hr'}
      <hr />
    {:else if b.t === 'q'}
      {#if question}{@render question(b)}{:else}<p class="qPlain"><span class="qm">?</span> {@render inl(b.c)}</p>{/if}
    {/if}
  {/each}
</div>

<style>
  .md{display:flex;flex-direction:column;gap:6px;line-height:1.55;overflow-wrap:anywhere;min-width:0}
  .md.clamp{display:-webkit-box;-webkit-line-clamp:var(--clamp);line-clamp:var(--clamp);-webkit-box-orient:vertical;overflow:hidden}
  .md.clamp>*{display:inline}
  p,ul,ol,blockquote{margin:0}
  ul,ol{padding-left:1.3em}
  ul.checks{list-style:none;padding-left:0}
  li.check{display:flex;gap:8px;align-items:flex-start}
  .cbox{flex:none;width:18px;height:18px;margin-top:3px;border-radius:5px;border:1.5px solid var(--rule);display:inline-flex;align-items:center;justify-content:center;font-size:.75rem;color:var(--accent-ink)}
  .cbox.on{background:var(--accent);border-color:var(--accent)}
  .h{font-family:var(--display);line-height:1.3}
  .h1{font-size:1.35rem}
  .h2{font-size:1.2rem}
  .h3{font-size:1.05rem;font-weight:700;font-family:inherit}
  blockquote{padding-left:10px;border-left:3px solid var(--rule);color:var(--ink-soft)}
  hr{width:100%;border:0;border-top:1px solid var(--rule);margin:4px 0}
  code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.88em;padding:1px 5px;border-radius:6px;background:var(--accent-soft)}
  a{color:var(--accent);text-decoration:underline;text-underline-offset:2px}
  .qPlain{color:var(--mark)}
  .qm{font-weight:700}
</style>
