<script lang="ts">
  import { S, save } from './store.svelte';
  import { SWATCHES, problems, fixReadable, tokens, partner, isDark, paletteFrom, isHex } from './themes';
  import { face } from './mine.svelte';
  import type { MyTheme } from './types';

  /*
   * Make (or edit) a theme: four colours with a live preview. Text colours are picked automatically; if the main
   * colour or the petals colour would be hard to read on the cards, it says so and offers to fix it. A light
   * theme can get a matching night version made with it, which becomes the dark theme.
   */
  let { id = '', ondone }: { id?: string; ondone: () => void } = $props();

  const editing = S.mine.themes.find((t) => t.id === id) ?? null;
  const START = [
    { name: 'White Bouquet', bg: '#f1f2f5', card: '#fbfbfd', accent: '#4c7d67', mark: '#6b5a9c' },
    { name: 'Night Bouquet', bg: '#15171b', card: '#202329', accent: '#8cc4a8', mark: '#c0b1f0' },
    { name: 'Carnation Shadow', bg: '#eceaf2', card: '#f8f7fb', accent: '#6a6596', mark: '#55507f' },
    { name: 'Mosaic Portrait', bg: '#f4f2f1', card: '#fdfcfb', accent: '#4e6e95', mark: '#9a4f67' },
    { name: 'Everscape Dusk', bg: '#2d1620', card: '#2d1620', accent: '#ff9466', mark: '#ffc38f' }
  ];
  let c = $state(editing ? { bg: editing.bg, card: editing.card, accent: editing.accent, mark: editing.mark } : { bg: START[0].bg, card: START[0].card, accent: START[0].accent, mark: START[0].mark });
  let name = $state(editing?.name ?? '');
  let night = $state(!editing);
  let msg = $state('');
  let asking = $state(false);
  let picIn = $state<HTMLInputElement>();

  const ROLES = [
    { key: 'bg', label: 'Background', sub: 'the page' },
    { key: 'card', label: 'Cards', sub: 'boxes on top' },
    { key: 'accent', label: 'Main colour', sub: 'buttons, rings' },
    { key: 'mark', label: 'Petals', sub: 'counts, little marks' }
  ] as const;
  const dark = $derived(isDark(c.card));
  const issues = $derived(problems(c));
  const preview = $derived(Object.entries(tokens(c)).map(([k, v]) => `${k}:${v}`).join(';'));

  function startFrom(i: number) {
    const s = START[i];
    c = { bg: s.bg, card: s.card, accent: s.accent, mark: s.mark };
  }
  function pick(role: (typeof ROLES)[number]['key'], v: string) {
    if (isHex(v)) c[role] = v.toLowerCase();
  }

  /* Colours from a picture: shrunk to 48×48 on a canvas and read there; the picture itself is never kept. */
  async function fromPicture(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const bmp = await createImageBitmap(file);
      const cv = document.createElement('canvas');
      cv.width = cv.height = 48;
      const ctx = cv.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(bmp, 0, 0, 48, 48);
      c = paletteFrom(ctx.getImageData(0, 0, 48, 48).data);
      msg = 'Colours taken from your picture. Change any of them below.';
    } catch {
      msg = "Couldn't read that picture.";
    }
  }

  const newId = () => 'u-' + Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => (b % 36).toString(36)).join('');

  function done() {
    const nm = name.trim().slice(0, 30) || 'My theme';
    const t: MyTheme = { id: editing?.id ?? newId(), name: nm, ...c, dark };
    if (editing) Object.assign(editing, t);
    else S.mine.themes.push(t);
    /* Use it straight away, in the slot it belongs to. */
    if (dark) S.skinDark = t.id;
    else S.skin = t.id;
    if (!editing && night) {
      const p = partner(c);
      const n: MyTheme = { id: newId(), name: (nm + (p.dark ? ' (night)' : ' (day)')).slice(0, 30), bg: p.bg, card: p.card, accent: p.accent, mark: p.mark, dark: p.dark };
      S.mine.themes.push(n);
      if (n.dark) S.skinDark = n.id;
      else S.skin = n.id;
    }
    save();
    ondone();
  }
  function remove() {
    if (!editing) return;
    S.mine.themes = S.mine.themes.filter((t) => t.id !== editing.id);
    if (S.skin === editing.id) S.skin = 'bouquet';
    if (S.skinDark === editing.id) S.skinDark = 'night';
    save();
    ondone();
  }
</script>

<div class="maker">
  <div class="subTop">
    <button class="back" type="button" onclick={ondone}>‹ Themes</button>
    <h2>{editing ? 'Edit theme' : 'Make a theme'}</h2>
  </div>

  <!-- The preview uses the same colour tokens the app will, so what you see is what you get. -->
  <div class="pv" style={preview} aria-label="Preview">
    <div class="pvCard">
      <img src={face(S.look, 'joy')} alt="" width="50" height="50" />
      <div class="pvText"><span class="pvClock">25:00</span><span class="pvSub">Piano · <b>✿ 1.4k</b></span></div>
      <span class="pvGo" aria-hidden="true">▶</span>
    </div>
    <div class="pvRow"><span class="pvChip">This week</span><span class="pvLink">See all ›</span></div>
  </div>

  {#if !editing}
    <div class="from">
      <label class="f">Start from
        <select onchange={(e) => startFrom(+e.currentTarget.value)}>
          {#each START as s, i (s.name)}<option value={i}>{s.name}</option>{/each}
        </select>
      </label>
      <input bind:this={picIn} type="file" accept="image/*" hidden onchange={fromPicture} />
      <button class="btn sm" type="button" onclick={() => picIn?.click()}>🖼 Colours from a picture</button>
    </div>
  {/if}

  <div class="pageCard roles">
    {#each ROLES as r (r.key)}
      <div class="role">
        <div class="rTop"><b>{r.label}</b><span class="sub">{r.sub}</span></div>
        <div class="sws" role="group" aria-label={r.label}>
          {#each SWATCHES[r.key] as v (v)}
            <button type="button" class="sw" style="background:{v}" aria-label="{r.label} {v}" aria-pressed={c[r.key] === v} onclick={() => pick(r.key, v)}></button>
          {/each}
          <label class="sw own" title="Any colour" style="background:{c[r.key]}">
            <input type="color" value={c[r.key]} aria-label="{r.label}: any colour" oninput={(e) => pick(r.key, e.currentTarget.value)} />
            <span aria-hidden="true">＋</span>
          </label>
        </div>
      </div>
    {/each}
  </div>

  {#if issues.length}
    <div class="warn" role="status">
      <span>{issues.includes('accent') ? 'The main colour' : 'The petals colour'}{issues.length > 1 ? ' and the petals colour' : ''} would be hard to read on these cards.</span>
      <div class="row">
        <button class="btn sm fix" type="button" onclick={() => (c = fixReadable(c))}>Make it readable</button>
      </div>
    </div>
  {:else}
    <p class="ok" role="status">✓ Easy to read.</p>
  {/if}

  <label class="f">Name
    <input type="text" maxlength="30" placeholder="My theme" bind:value={name} />
  </label>
  {#if !editing}
    <label class="c"><input type="checkbox" bind:checked={night} /> Also make a {dark ? 'day' : 'night'} version to match</label>
  {/if}
  <p class="sub">It becomes your {dark ? 'dark' : 'light'} theme{night && !editing ? `, and the matching one your ${dark ? 'light' : 'dark'} theme` : ''}.</p>
  {#if msg}<p class="sub" role="status">{msg}</p>{/if}

  <div class="row end">
    <button class="btn go" type="button" onclick={done}>{editing ? 'Save' : 'Save and use it'}</button>
  </div>
  {#if editing}
    {#if asking}
      <div class="undo ask">
        <span>Delete "{editing.name}"? This can't be undone.</span>
        <button class="btn sm danger fill" type="button" onclick={remove}>Delete</button>
        <button class="btn sm" type="button" onclick={() => (asking = false)}>Keep</button>
      </div>
    {:else}
      <button class="lnk delT" type="button" onclick={() => (asking = true)}>Delete this theme…</button>
    {/if}
  {/if}
</div>

<style>
  .maker{display:flex;flex-direction:column;gap:14px}
  .pv{border-radius:22px;padding:14px;background:var(--bg);border:1px solid var(--rule);display:flex;flex-direction:column;gap:10px;color:var(--ink)}
  .pvCard{display:flex;align-items:center;gap:12px;padding:12px;border-radius:16px;background:var(--card-solid);border:1px solid var(--rule)}
  .pvCard img{width:50px;height:50px;border-radius:50%;object-fit:cover;background:var(--accent-soft)}
  .pvText{flex:1;display:flex;flex-direction:column}
  .pvClock{font-family:var(--display);font-size:1.8rem;line-height:1}
  .pvSub{font-size:.8rem;color:var(--ink-soft)}
  .pvSub b{color:var(--mark)}
  .pvGo{width:44px;height:44px;border-radius:50%;background:var(--accent);color:var(--accent-ink);display:flex;align-items:center;justify-content:center}
  .pvRow{display:flex;justify-content:space-between;align-items:center}
  .pvChip{padding:5px 12px;border-radius:999px;background:var(--accent-soft);font-size:.8rem;font-weight:700}
  .pvLink{color:var(--accent);font-size:.85rem}
  .from{display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap}
  .roles{display:flex;flex-direction:column;gap:14px;padding:14px}
  .rTop{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:7px}
  .sws{display:flex;flex-wrap:wrap;gap:8px}
  .sw{width:36px;height:36px;border-radius:50%;border:1px solid #0002;padding:0;position:relative}
  .sw[aria-pressed="true"]{outline:2.5px solid var(--ink);outline-offset:2px}
  .own{display:flex;align-items:center;justify-content:center;cursor:pointer;color:#0008;font-size:.9rem}
  .own input{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%;height:100%}
  .own span{background:#fffc;border-radius:50%;width:20px;height:20px;display:flex;align-items:center;justify-content:center}
  .warn{display:flex;flex-direction:column;gap:8px;padding:12px 14px;border-radius:14px;background:color-mix(in srgb,#d0603a 14%,var(--card-solid));font-size:.9rem}
  .fix{border-color:#a2502a;color:#a2502a;font-weight:700}
  .ok{margin:0;padding:10px 14px;border-radius:14px;background:color-mix(in srgb,#3c9a6a 14%,var(--card-solid));font-size:.88rem}
  .end{justify-content:stretch}
  .end .btn{flex:1}
  .delT{align-self:center;color:#b4534a;padding:10px}
</style>
