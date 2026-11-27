<script lang="ts">
  import { onMount } from 'svelte';
  import { S, save, storage } from './store.svelte';
  import { mediaSizes, dropFiles, face } from './mine.svelte';
  import { stopAmbient, ambientPlaying } from './audio';
  import { sizeText } from './fmt';

  /*
   * Settings → Storage: what the things you added take up, biggest first, so it's easy to see what to remove.
   * Deleting here frees the space at once (and asks first, since it can't be undone).
   */
  let { ontrash }: { ontrash: () => void } = $props();

  let sizes = $state<Record<string, number>>({});
  let measured = $state(false);
  let asking = $state('');
  let msg = $state('');

  onMount(async () => {
    sizes = await mediaSizes();
    measured = true;
  });

  const sumPrefix = (prefixes: string[]) => Object.entries(sizes).reduce((a, [k, n]) => (prefixes.some((p) => k.startsWith(p)) ? a + n : a), 0);
  const keysOf = (prefixes: string[]) => Object.keys(sizes).filter((k) => prefixes.some((p) => k.startsWith(p)));
  const companionPrefixes = (id: string) => {
    const c = S.mine.companions.find((x) => x.id === id);
    return [`img:${id}:`, `voc:${id}:`, ...(c?.outfits.map((o) => `img:${o.id}:`) ?? [])];
  };

  const sounds = $derived(S.mine.sounds.map((x) => ({ id: x.id, name: x.name, size: sizes['snd:' + x.id] ?? 0 })).sort((a, b) => b.size - a.size));
  const companions = $derived(
    S.mine.companions.map((c) => ({ id: c.id, name: c.name, size: sumPrefix(companionPrefixes(c.id)), pics: c.pics.length, voice: c.voice.length, outfits: c.outfits.length })).sort((a, b) => b.size - a.size)
  );
  const dataSize = $derived(JSON.stringify(S).length);
  const addedTotal = $derived(Object.values(sizes).reduce((a, n) => a + n, 0));
  const notesSize = $derived(JSON.stringify(S.notes).length);
  const trashSize = $derived(JSON.stringify(S.trash).length);

  async function deleteSound(id: string) {
    const x = S.mine.sounds.find((s) => s.id === id);
    if (!x) return;
    if (ambientPlaying() === id) stopAmbient();
    S.mine.sounds = S.mine.sounds.filter((s) => s.id !== id);
    if (S.sound.ambient === id) S.sound.ambient = '';
    save();
    await dropFiles(['snd:' + id]);
    delete sizes['snd:' + id];
    asking = '';
    msg = `"${x.name}" deleted.`;
  }
  async function deleteCompanion(id: string) {
    const c = S.mine.companions.find((x) => x.id === id);
    if (!c) return;
    const keys = keysOf(companionPrefixes(id));
    const ids = new Set([c.id, ...c.outfits.map((o) => o.id)]);
    S.mine.companions = S.mine.companions.filter((x) => x.id !== id);
    if (ids.has(S.look)) S.look = 'default';
    for (const h of S.habits) if (ids.has(h.look)) h.look = '';
    save();
    await dropFiles(keys);
    for (const k of keys) delete sizes[k];
    asking = '';
    msg = `"${c.name}" deleted.`;
  }
</script>

<div class="st">
  <div class="pageCard sum">
    <div class="line"><span>Pictures and sounds you added</span><b>{measured ? sizeText(addedTotal) || '0 KB' : '…'}</b></div>
    <div class="line"><span>Habits, sessions and notes</span><b>{sizeText(dataSize)}</b></div>
    {#if storage.room !== null}<div class="line"><span>Free on this device</span><b>{sizeText(storage.room)}</b></div>{/if}
  </div>

  <h3 class="h">Your sounds</h3>
  {#if sounds.length}
    <ul class="pageCard items">
      {#each sounds as x (x.id)}
        <li>
          <span class="ic" aria-hidden="true">♪</span>
          <span class="what"><span>{x.name}</span><small class="sub">{measured ? sizeText(x.size) : '…'}{S.sound.ambient === x.id ? ' · playing while you focus' : ''}</small>
            {#if asking === x.id}
              <span class="ask">Delete it for good?
                <button class="btn sm danger fill" type="button" onclick={() => deleteSound(x.id)}>Delete</button>
                <button class="btn sm" type="button" onclick={() => (asking = '')}>Keep</button>
              </span>
            {/if}
          </span>
          {#if asking !== x.id}<button class="btn sm" type="button" aria-label="Delete {x.name}" onclick={() => (asking = x.id)}>Delete</button>{/if}
        </li>
      {/each}
    </ul>
  {:else}
    <p class="sub">None yet. Add them in Personalize, from a file or a link.</p>
  {/if}

  <h3 class="h">Your companions</h3>
  {#if companions.length}
    <ul class="pageCard items">
      {#each companions as c (c.id)}
        <li>
          <img class="ic" src={face(c.id, 'open')} alt="" width="36" height="36" />
          <span class="what"><span>{c.name}</span><small class="sub">{measured ? sizeText(c.size) || '0 KB' : '…'} · {c.pics} picture{c.pics === 1 ? '' : 's'}{c.voice ? `, ${c.voice} voice clip${c.voice === 1 ? '' : 's'}` : ''}{c.outfits ? `, ${c.outfits} outfit${c.outfits === 1 ? '' : 's'}` : ''}</small>
            {#if asking === c.id}
              <span class="ask">Delete {c.name} and their pictures and voice for good?
                <button class="btn sm danger fill" type="button" onclick={() => deleteCompanion(c.id)}>Delete</button>
                <button class="btn sm" type="button" onclick={() => (asking = '')}>Keep</button>
              </span>
            {/if}
          </span>
          {#if asking !== c.id}<button class="btn sm" type="button" aria-label="Delete {c.name}" onclick={() => (asking = c.id)}>Delete</button>{/if}
        </li>
      {/each}
    </ul>
  {:else}
    <p class="sub">None yet. Make one in Personalize.</p>
  {/if}

  <h3 class="h">Everything else</h3>
  <ul class="pageCard items">
    <li><span class="ic" aria-hidden="true">▤</span><span class="what"><span>Notes</span><small class="sub">{S.notes.length} note{S.notes.length === 1 ? '' : 's'} · {sizeText(notesSize)}. Export or delete them in the Notebook.</small></span></li>
    <li><span class="ic" aria-hidden="true">◐</span><span class="what"><span>Your themes</span><small class="sub">{S.mine.themes.length} · almost no space</small></span></li>
    <li><span class="ic" aria-hidden="true">🗑</span><span class="what"><span>Recently deleted</span><small class="sub">{S.trash.length} thing{S.trash.length === 1 ? '' : 's'} · {sizeText(trashSize)}</small></span><button class="btn sm" type="button" onclick={ontrash}>Open</button></li>
  </ul>
  {#if msg}<p class="sub" role="status">{msg}</p>{/if}
</div>

<style>
  .st{display:flex;flex-direction:column;gap:12px}
  .sum{padding:10px 14px;display:flex;flex-direction:column;gap:8px}
  .line{display:flex;justify-content:space-between;gap:10px;font-size:.92rem}
  .line b{font-variant-numeric:tabular-nums}
  .h{margin:6px 0 0;font-family:var(--display);font-weight:500;font-size:1rem}
  .items{list-style:none;margin:0}
  .items li{display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid var(--rule)}
  .items li:first-child{border-top:0}
  .ic{width:36px;height:36px;border-radius:50%;background:var(--accent-soft);display:flex;align-items:center;justify-content:center;flex:none;object-fit:cover}
  .what{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
  .ask{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:.84rem;margin-top:6px}
</style>
