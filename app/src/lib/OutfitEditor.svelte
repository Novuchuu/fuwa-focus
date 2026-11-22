<script lang="ts">
  /* An outfit for one of your companions: a name and up to four faces. Words, sound and poses stay the companion's. */
  import { onDestroy } from 'svelte';
  import { S } from './store.svelte';
  import { FACES } from './looks';
  import { PICTURE_ACCEPT, checkPicture, deleteOutfit, media, saveOutfit } from './mine.svelte';
  import { SLOT_LABELS } from './labels';
  import PictureCrop from './PictureCrop.svelte';

  type Face = (typeof FACES)[number];
  let { companionId, outfitId = '', ondone }: { companionId: string; outfitId?: string; ondone: (said: string) => void } = $props();

  // svelte-ignore state_referenced_locally
  const c = S.mine.companions.find((x) => x.id === companionId);
  // svelte-ignore state_referenced_locally
  const before = c?.outfits.find((o) => o.id === outfitId);
  let name = $state(before?.name ?? (c ? c.name + ', ' : ''));
  const faces = $state<Partial<Record<Face, Blob | null>>>({});
  const fresh = $state<Partial<Record<Face, string>>>({});
  onDestroy(() => Object.values(fresh).forEach((u) => u && URL.revokeObjectURL(u)));
  let err = $state('');
  let busy = $state(false);
  let asking = $state(false);

  const shown = (f: Face): string => {
    if (faces[f] === null) return '';
    if (faces[f]) return fresh[f] ?? '';
    return before?.pics.includes(f) ? (media.urls[`img:${outfitId}:${f}`] ?? '') : '';
  };

  let cropping = $state<{ face: Face; blob: Blob } | null>(null);
  let pickFor: Face = 'open';
  let fileIn = $state<HTMLInputElement>();
  function choose(f: Face) {
    pickFor = f;
    fileIn?.click();
  }
  function picked(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      cropping = { face: pickFor, blob: checkPicture(file) };
      err = '';
    } catch (x) {
      err = x instanceof Error ? x.message : "That picture couldn't be used.";
    }
  }
  function cropped(b: Blob) {
    if (!cropping) return;
    const f = cropping.face;
    if (fresh[f]) URL.revokeObjectURL(fresh[f]!);
    faces[f] = b;
    fresh[f] = URL.createObjectURL(b);
    cropping = null;
  }
  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (!shown('open')) return void (err = 'Add at least the main face.');
    busy = true;
    try {
      await saveOutfit(companionId, { id: before?.id, name }, $state.snapshot(faces) as Partial<Record<Face, Blob | null>>);
      ondone('Outfit saved.');
    } catch (x) {
      err = x instanceof Error ? x.message : "Couldn't save the outfit.";
    } finally {
      busy = false;
    }
  }
</script>

{#if cropping}
  <PictureCrop source={cropping.blob} title={'Fit the ' + SLOT_LABELS[cropping.face].toLowerCase() + ' face'} onuse={cropped} oncancel={() => (cropping = null)} />
{:else}
  <form class="maker" onsubmit={submit}>
    <div class="makerHead">
      <button class="btn sm" type="button" onclick={() => ondone('')}>Back</button>
      <h2>{before ? 'Edit outfit' : 'New outfit'}</h2>
    </div>
    <label class="f" for="oName">Name<input type="text" id="oName" maxlength="30" bind:value={name} /></label>
    <p class="sub">Four faces of their own. Words, sound and other pictures stay {c?.name ?? 'the companion'}'s.</p>
    <input bind:this={fileIn} type="file" accept={PICTURE_ACCEPT} hidden onchange={picked} />
    <div class="tiles">
      {#each FACES as f (f)}
        {@const src = shown(f)}
        <div class="tile" class:emptyTile={!src}>
          <button type="button" class="tileBtn" aria-label="{src ? 'Change' : 'Add'} the {SLOT_LABELS[f]} face" onclick={() => choose(f)}>
            {#if src}<img {src} alt="" width="72" height="72" />{:else}<span class="pic empty plus" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg></span>{/if}
            <b>{SLOT_LABELS[f]}</b>
            <small>{src ? 'Outfit' : f === 'open' ? 'Needed' : 'Uses main'}</small>
          </button>
          {#if src && f !== 'open'}<button class="lnk" type="button" onclick={() => (faces[f] = null)}>Remove</button>{/if}
        </div>
      {/each}
    </div>
    {#if err}<p class="sub msg" role="alert">{err}</p>{/if}
    <div class="row">
      <button class="btn go" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save outfit'}</button>
      <button class="btn" type="button" onclick={() => ondone('')}>Cancel</button>
    </div>
    {#if before}
      {#if asking}
        <div class="undo ask">
          <span>Delete this outfit?</span>
          <button class="btn sm del" type="button" onclick={() => (deleteOutfit(companionId, before.id), ondone('Outfit deleted.'))}>Delete</button>
          <button class="btn sm" type="button" onclick={() => (asking = false)}>Keep</button>
        </div>
      {:else}
        <button class="lnk" type="button" onclick={() => (asking = true)}>Delete this outfit</button>
      {/if}
    {/if}
  </form>
{/if}
