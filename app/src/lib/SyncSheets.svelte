<script lang="ts">
  import { syncReadLink, syncPair } from './native';
  import { sync, firstSync, answerPair, refreshPeers, syncWith } from './syncRun.svelte';
  import { compact } from './fmt';

  /*
   * The pairing questions, over whichever screen is open.
   * PC: "Pair with <phone>?" when a phone has the right code.
   * Phone: after the camera opened a pairing link, "Pair with <PC>?", then waiting for the PC, then paired.
   */
  let { link = $bindable('') }: { link?: string } = $props();

  let pcName = $state('');
  /** The code came from another phone rather than a PC. */
  let fromPhone = $state(false);
  let step = $state<'ask' | 'wait' | 'done' | 'fail'>('ask');
  let msg = $state('');

  $effect(() => {
    if (!link) return;
    step = 'ask';
    msg = '';
    syncReadLink(link).then((r) => {
      if (r) {
        pcName = r.name;
        fromPhone = r.kind === 'phone';
      }
      else link = '';
    });
  });

  async function pair() {
    step = 'wait';
    try {
      const p = await syncPair({ link });
      pcName = p.name;
      step = 'done';
      await refreshPeers();
      syncWith(p.id).catch(() => {});
    } catch (e) {
      msg = (e as Error).message;
      step = 'fail';
    }
  }
  const close = () => (link = '');

  /* First sync: which same-named habits become one. All ticked to start with. */
  let keepApart = $state<string[]>([]);
  let combineMsg = $state('');
  async function combineAndSync() {
    const c = firstSync.combine;
    if (!c) return;
    const pairs = Object.fromEntries(c.rows.filter((r) => !keepApart.includes(r.theirs)).map((r) => [r.theirs, r.mine]));
    combineMsg = '';
    try {
      firstSync.combine = null;
      await syncWith(c.id, { combine: pairs });
      keepApart = [];
    } catch (e) {
      combineMsg = (e as Error).message;
      firstSync.combine = c;
    }
  }
  const toCombine = $derived(firstSync.combine ? firstSync.combine.rows.filter((r) => !keepApart.includes(r.theirs)).length : 0);
</script>

{#if firstSync.combine}
  <div class="eSheetBack" role="presentation">
    <div class="eSheet sy left" role="dialog" aria-modal="true" aria-labelledby="syComb">
      <b id="syComb" class="big">These look like the same habit</b>
      {#each firstSync.combine.rows as r (r.theirs)}
        <label class="pair">
          <span class="pTop"><input type="checkbox" checked={!keepApart.includes(r.theirs)} onchange={(e) => (keepApart = e.currentTarget.checked ? keepApart.filter((x) => x !== r.theirs) : [...keepApart, r.theirs])} /><b>{r.name}</b><span class="what">{keepApart.includes(r.theirs) ? 'Keep both' : 'Combine'}</span></span>
          <span class="sides"><span><small>This device</small>{r.mineSays}</span><span><small>Other device</small>{r.theirsSays}</span></span>
        </label>
      {/each}
      {#if combineMsg}<p class="sub msg">{combineMsg}</p>{/if}
      <button class="btn primary" type="button" disabled={!!sync.busy} onclick={combineAndSync}>{toCombine ? `Combine ${toCombine} and sync` : 'Sync'}</button>
      <p class="sub small">Combined habits keep every session, note and chapter.</p>
    </div>
  </div>
{:else if firstSync.result}
  <div class="eSheetBack" role="presentation">
    <div class="eSheet sy" role="dialog" aria-modal="true" aria-labelledby="syDone">
      <span class="ic" aria-hidden="true">✿</span>
      <b id="syDone" class="big">All synced</b>
      <div class="rows">
        <div><span>Petals</span><span><b>{compact(firstSync.result.petals)}</b><small>{compact(firstSync.result.mine)} + {compact(firstSync.result.theirs)}</small></span></div>
        {#each firstSync.result.combined as name (name)}<div><span>{name}</span><span>combined</span></div>{/each}
        {#each firstSync.result.apart as name (name)}<div><span>{name}</span><span>kept as two habits</span></div>{/each}
      </div>
      <button class="btn primary" type="button" onclick={() => (firstSync.result = null)}>Done</button>
    </div>
  </div>
{/if}

{#if sync.ask}
  <div class="eSheetBack" role="presentation">
    <div class="eSheet sy" role="alertdialog" aria-modal="true" aria-labelledby="syAsk">
      <span class="ic" aria-hidden="true">📱</span>
      <b id="syAsk">Pair with {sync.ask.name}?</b>
      <div class="row">
        <button class="btn sm" type="button" onclick={() => answerPair(false)}>Not this one</button>
        <button class="btn" type="button" onclick={() => answerPair(true)}>Pair</button>
      </div>
    </div>
  </div>
{/if}

{#if link && pcName}
  <div class="eSheetBack" role="presentation" onclick={(e) => e.target === e.currentTarget && step !== 'wait' && close()}>
    <div class="eSheet sy" role="dialog" aria-modal="true" aria-labelledby="syLink">
      <span class="ic" aria-hidden="true">{fromPhone ? '📱' : '🖥'}</span>
      {#if step === 'ask'}
        <b id="syLink">Pair with {pcName}?</b>
        <div class="row">
          <button class="btn sm" type="button" onclick={close}>Cancel</button>
          <button class="btn" type="button" onclick={pair}>Pair</button>
        </div>
      {:else if step === 'wait'}
        <b id="syLink">Connecting to {pcName}</b>
        <p class="sub">Press <b>Pair</b> on {pcName}.</p>
      {:else if step === 'done'}
        <b id="syLink">Paired!</b>
        <p class="sub">They sync whenever both are open on this Wi-Fi.</p>
        <button class="btn" type="button" onclick={close}>Done</button>
      {:else}
        <b id="syLink">Didn't pair</b>
        <p class="sub msg">{msg}</p>
        <button class="btn" type="button" onclick={close}>Okay</button>
      {/if}
    </div>
  </div>
{/if}

<style>
  .sy {
    align-items: center;
    text-align: center;
  }
  .sy .ic {
    font-size: 2rem;
  }
  .sy .row {
    display: flex;
    gap: 10px;
    justify-content: center;
  }
  .sy.left{align-items:stretch;text-align:left}
  .big{font-family:var(--display);font-weight:500;font-size:1.2rem}
  .pair{display:flex;flex-direction:column;gap:8px;padding:10px 0;border-top:1px solid var(--rule)}
  .pTop{display:flex;align-items:center;gap:10px}
  .pTop input{width:22px;height:22px;accent-color:var(--accent)}
  .pTop b{flex:1}
  .what{font-size:.8rem;font-weight:700;color:var(--accent)}
  .sides{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .sides span{display:flex;flex-direction:column;padding:8px 10px;border:1px solid var(--rule);border-radius:12px;font-size:.85rem}
  .sides small{color:var(--ink-soft);font-size:.72rem}
  .rows{align-self:stretch;display:flex;flex-direction:column}
  .rows div{display:flex;justify-content:space-between;align-items:center;padding:9px 0;border-top:1px solid var(--rule);text-align:left}
  .rows span:last-child{display:flex;flex-direction:column;align-items:flex-end;font-size:.9rem}
  .rows small{color:var(--ink-soft);font-size:.75rem}
  .small{font-size:.82rem;margin:0}
</style>
