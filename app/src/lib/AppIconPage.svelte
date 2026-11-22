<script lang="ts">
  import { S, save } from './store.svelte';
  import { ICONS, ICON_COMPANIONS, FACE_NAMES, type AppIcon } from './icons';
  import { face } from './mine.svelte';
  import { setAppIcon } from './native';

  /*
   * Settings → App icon (Android): pick a companion and a reaction for the icon on the home screen. These are
   * built into the app, so switching is instant and it's the real app icon. The flower (no character) will
   * join as the usual icon later.
   */
  const current = ICONS.find((x) => x.id === S.icon) ?? null;
  let who = $state(current?.companion ?? 'default');
  let mood = $state<AppIcon['face']>(current?.face ?? 'joy');
  let msg = $state('');

  const chosen = $derived(ICONS.find((x) => x.companion === who && x.face === mood)!);
  const inUse = $derived(S.icon === chosen.id);

  function use(id: string) {
    if (!setAppIcon(id)) {
      msg = "This phone couldn't switch the icon.";
      return;
    }
    S.icon = id;
    save();
    msg = 'Done. If the icon disappears, add Fuwa Focus back from the app list.';
  }
</script>

<div class="ai">
  <!-- A pretend home-screen row, so the icon is seen at the size it will really be. -->
  <div class="home" aria-hidden="true">
    <span class="other" style="background:#a99be0"></span><span class="other" style="background:#8fb5df"></span>
    <span class="me"><span class="tile" style="background:{chosen.bg}"><span class="fc"><img src={face(chosen.companion, chosen.face)} alt="" /></span></span><small>Fuwa Focus</small></span>
    <span class="other" style="background:#e6a4ba"></span>
  </div>

  <div class="pageCard pickBox">
    <span class="lab" id="whoLab">Companion</span>
    <div class="opts" role="radiogroup" aria-labelledby="whoLab">
      {#each ICON_COMPANIONS as c (c.id)}
        <button type="button" role="radio" aria-checked={who === c.id} onclick={() => (who = c.id)}>
          <span class="tile sm" style="background:{c.bg}"><span class="fc"><img src={face(c.id, mood)} alt="" /></span></span>{c.name}
        </button>
      {/each}
      <span class="soon"><span class="tile sm flower" aria-hidden="true">✿</span>Flower<small>soon</small></span>
    </div>
    <span class="lab" id="moodLab">Reaction</span>
    <div class="opts" role="radiogroup" aria-labelledby="moodLab">
      {#each Object.entries(FACE_NAMES) as [f, label] (f)}
        <button type="button" role="radio" aria-checked={mood === f} onclick={() => (mood = f as AppIcon['face'])}>
          <span class="tile sm" style="background:{chosen.bg}"><span class="fc"><img src={face(who, f as AppIcon['face'])} alt="" /></span></span>{label}
        </button>
      {/each}
    </div>
  </div>

  <div class="row">
    <button class="btn go" type="button" disabled={inUse} onclick={() => use(chosen.id)}>{inUse ? 'This is your icon' : 'Use as app icon'}</button>
  </div>
  {#if S.icon}<button class="lnk back2" type="button" onclick={() => use('')}>Go back to the usual icon</button>{/if}
  {#if msg}<p class="sub" role="status">{msg}</p>{/if}
</div>

<style>
  .ai{display:flex;flex-direction:column;gap:12px}
  .home{display:flex;justify-content:space-around;align-items:flex-start;padding:16px 10px;border-radius:22px;background:linear-gradient(160deg,#f6dfe8 0%,#e6eef0 55%,#d8e7dc 100%)}
  .other{width:52px;height:52px;border-radius:16px;opacity:.55;margin-top:6px}
  .me{display:flex;flex-direction:column;align-items:center;gap:5px;color:#2c2b36}
  .me small{font-size:.72rem;font-weight:700}
  .tile{position:relative;overflow:hidden;width:64px;height:64px;border-radius:20px;display:block;box-shadow:0 3px 10px #0002;flex:none}
  /* Same framing as the real icon (icons.py): the cut-out at 89% of the tile, from 5.5% down, body running off the bottom. */
  .fc{position:absolute;left:5.5%;top:5.5%;width:89%;height:89%;display:block}
  .fc img{width:100%;height:100%;display:block}
  .tile.sm{width:54px;height:54px;border-radius:17px}
  .flower{background:#f3f6f4;color:#d48aa6;font-size:1.6rem;opacity:.6}
  .pickBox{padding:12px 12px 14px;display:flex;flex-direction:column;gap:8px}
  .lab{font-size:.85rem;font-weight:700}
  .opts{display:flex;gap:6px;flex-wrap:wrap}
  .opts button,.soon{display:flex;flex-direction:column;align-items:center;gap:4px;padding:4px;border:0;border-radius:18px;background:none;font-size:.78rem;min-width:66px}
  .opts button[aria-checked="true"]{font-weight:700}
  .opts button[aria-checked="true"] .tile{outline:2.5px solid var(--accent);outline-offset:2px}
  .soon{color:var(--ink-soft)}
  .soon small{margin-top:-4px;font-size:.68rem}
  .row .btn.go{flex:1}
  .back2{align-self:center;padding:8px}
</style>
