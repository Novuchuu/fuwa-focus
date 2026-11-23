<script lang="ts">
  import { S, save } from './store.svelte';
  import { colorHex } from './colors';
  import { plural } from './fmt';
  import { mergeHabit, mergeSummary, sameName } from './habitMerge';
  import { hx } from './habitUi.svelte';
  import { backStep } from './back.svelte';

  /* Merge one habit into another: pick which one (unless it's already known), then see what comes over and merge. */
  const req = $derived(hx.merge);
  let to = $state('');
  let keep = $state<'to' | 'from'>('to');
  let step = $state<1 | 2>(1);
  $effect(() => {
    if (!req) return;
    to = req.to ?? '';
    keep = req.keep ?? 'to';
    step = req.to ? 2 : 1;
  });
  const from = $derived(req ? S.habits.find((h) => h.id === req.from) : undefined);
  const target = $derived(S.habits.find((h) => h.id === to));
  const others = $derived(S.habits.filter((h) => h.id !== req?.from).sort((a, b) => Number(!!a.arch) - Number(!!b.arch)));
  const sum = $derived(from && target ? mergeSummary(S, from, target) : null);
  const close = () => (hx.merge = null);
  backStep(() => !!hx.merge, close);

  const hours = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`);
  const total = (h: { days: Record<string, number>; min: Record<string, number> }) =>
    `${plural(Object.keys(h.days).length, 'day')} · ${hours(Object.values(h.min ?? {}).reduce((a, b) => a + b, 0))}`;

  function go() {
    if (!from || !target) return;
    const names = { from: from.name, to: target.name };
    const kept = keep === 'from' ? names.from : names.to;
    const trash = mergeHabit(S, from.id, target.id, keep);
    if (!trash) return;
    hx.merged = { trash, text: `Merged ${names.from} into ${kept}.` };
    close();
    save();
  }
</script>

{#if req && from}
  <div class="eSheetBack" role="presentation" onclick={(e) => e.target === e.currentTarget && close()}>
    <div class="eSheet" role="dialog" aria-modal="true" aria-labelledby="hmTitle">
      <span class="grab" aria-hidden="true"></span>
      {#if step === 1}
        <div class="sheetTop"><b id="hmTitle">Merge {from.name} into…</b><button class="close" type="button" aria-label="Close" onclick={close}>×</button></div>
        {#if others.length}
          <p class="sub">Pick the habit {from.name} is really the same as.</p>
          <div class="tg" role="radiogroup" aria-labelledby="hmTitle">
            {#each others as h (h.id)}
              <button type="button" role="radio" aria-checked={to === h.id} onclick={() => (to = h.id)}>
                <span class="dot" style="background:{colorHex(h.color)}"></span>
                <span class="tw"><b>{h.name}</b><small class="sub">{total(h)}{h.arch ? ' · archived' : ''}</small></span>
                {#if to === h.id}<span class="ck" aria-hidden="true">✓</span>{/if}
              </button>
            {/each}
          </div>
          <div class="row"><button class="btn go" type="button" disabled={!target} onclick={() => (step = 2)}>Next</button></div>
        {:else}
          <p class="sub">There's no other habit to merge it into.</p>
        {/if}
      {:else if target && sum}
        <div class="sheetTop"><b id="hmTitle">Merge {from.name} into {target.name}?</b><button class="close" type="button" aria-label="Close" onclick={close}>×</button></div>
        <div class="pair" aria-hidden="true">
          <span class="pill" style="--c:{colorHex(from.color)}">{from.name}</span><span class="arrow">→</span><span class="pill" style="--c:{colorHex(target.color)}">{target.name}</span>
        </div>
        <ul class="gets">
          <li>{plural(sum.days, 'ticked day')} (now {sum.total} in total)</li>
          {#if sum.min}<li>{hours(sum.min)} focused</li>{/if}
          {#if sum.sessions}<li>{plural(sum.sessions, 'session')}</li>{/if}
          {#if sum.notes}<li>{plural(sum.notes, 'note')}, tagged “from {from.name}”</li>{/if}
        </ul>
        {#if !sameName(from.name, target.name)}
          <div>
            <span class="lab" id="hmName">Name to keep</span>
            <div class="seg" role="group" aria-labelledby="hmName">
              <button type="button" aria-pressed={keep === 'to'} onclick={() => (keep = 'to')}>{target.name}</button>
              <button type="button" aria-pressed={keep === 'from'} onclick={() => (keep = 'from')}>{from.name}</button>
            </div>
          </div>
        {/if}
        <p class="sub">Goal, colour and companion stay as {target.name}'s.</p>
        <div class="row">
          <button class="btn go" type="button" onclick={go}>Merge into {keep === 'from' ? from.name : target.name}</button>
          {#if !req.to}<button class="btn" type="button" onclick={() => (step = 1)}>Back</button>{/if}
        </div>
        <p class="sub center">{from.name} goes to Recently deleted. Your other devices merge it on the next sync. You can undo right after.</p>
      {/if}
    </div>
  </div>
{/if}

<style>
  .tg{display:flex;flex-direction:column;gap:8px}
  .tg button{display:flex;align-items:center;gap:12px;padding:12px;border-radius:14px;border:1px solid var(--rule);background:var(--card);text-align:left;font:inherit;color:var(--ink)}
  .tg button[aria-checked="true"]{border:2px solid var(--accent);background:var(--accent-soft)}
  .dot{width:14px;height:14px;border-radius:50%;flex:none}
  .tw{flex:1;display:flex;flex-direction:column;min-width:0}
  .tw b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .ck{color:var(--accent);font-weight:700}
  .pair{display:flex;align-items:center;justify-content:center;gap:12px;padding:6px 0;flex-wrap:wrap}
  .pill{padding:8px 16px;border-radius:999px;color:#fff;font-weight:700;background:var(--c);max-width:40%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .arrow{font-size:1.4rem;color:var(--ink-soft)}
  .gets{list-style:none;margin:0;padding:12px 14px;border-radius:14px;border:1px solid var(--rule);display:flex;flex-direction:column;gap:8px;font-size:.92rem}
  .gets li::before{content:'✓ ';color:var(--accent);font-weight:700}
  .lab{display:block;font-size:.85rem;font-weight:700;margin-bottom:6px}
  .center{text-align:center}
  .row .btn.go{flex:1}
</style>
