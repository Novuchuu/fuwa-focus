<script lang="ts">
  /*
   * Make or change a companion. Only a name and a main picture are needed; every other picture falls back to the
   * main one, and every moment without lines stays quiet. Advanced (folded away) picks the picture, sound
   * and lines for each moment. Files are only written on Save. Outfits are added once the companion exists.
   */
  import { onDestroy, onMount, tick } from 'svelte';
  import { S, save } from './store.svelte';
  import { COMPANIONS, fullScriptOf } from './looks';
  import { ALL_MOMENTS, FILL_INS, MAX_LINES, type AnyMoment } from './lines';
  import { playClip, playPhrase, stopClip, wake, type Phrase, type Timbre } from './audio';
  import { LIMITS, PICTURE_ACCEPT, DEFAULT_PIC, MOMENT_PHRASE, SLOTS, checkAudio, checkPicture, copyFrom, expand, fileOf, media, saveCompanion, type Changes, type Slot } from './mine.svelte';
  import { MOMENT_LABELS, NEW_MOMENTS, SLOT_LABELS, VOICE_LABELS } from './labels';
  import { uniqueName } from './share';
  import PictureCrop from './PictureCrop.svelte';
  import Recorder from './Recorder.svelte';
  import TryIt from './TryIt.svelte';
  import OutfitEditor from './OutfitEditor.svelte';

  let { id = '', from = null, ondone, ondelete }: { id?: string; from?: string | null; ondone: (said: string) => void; ondelete: (id: string) => void } = $props();

  // svelte-ignore state_referenced_locally
  const before = id ? S.mine.companions.find((c) => c.id === id) : undefined;
  const hana = fullScriptOf('default');
  const LIMIT = 52;

  let name = $state(before?.name ?? '');
  let desc = $state(before?.desc ?? '');
  const KINDS: { id: Timbre['kind']; name: string; len: number; step: number }[] = [
    { id: 'pluck', name: 'Plucked', len: 0.34, step: 0.13 },
    { id: 'flute', name: 'Flute', len: 0.24, step: 0.19 },
    { id: 'mew', name: 'Mew', len: 0.2, step: 0.21 }
  ];
  const PITCHES = [{ name: 'Low', base: 329.63 }, { name: 'Middle', base: 523.25 }, { name: 'High', base: 783.99 }];
  const nearest = (b: number) => PITCHES.reduce((p, q) => (Math.abs(q.base - b) < Math.abs(p.base - b) ? q : p)).base;
  let kind = $state<Timbre['kind']>(before?.sound.kind ?? 'pluck');
  let base = $state(nearest(before?.sound.base ?? 523.25));
  const timbre = $derived.by((): Timbre => {
    const k = KINDS.find((x) => x.id === kind) ?? KINDS[0];
    return { kind: k.id, base, len: k.len, step: k.step };
  });

  /* A moment's lines to edit: its own (any number), shown as at least two boxes; empty boxes are simply left out. */
  const linesToEdit = (l?: string[]) => {
    const a = (l ?? []).slice(0, MAX_LINES);
    while (a.length < 2) a.push('');
    return a;
  };
  const words = $state(Object.fromEntries(ALL_MOMENTS.map((m) => [m, linesToEdit(before?.lines[m])])) as Record<AnyMoment, string[]>);
  const picks = $state<Partial<Record<string, { pic?: string; sound?: string }>>>(before ? $state.snapshot(before.moments) : {});
  let order = $state<'turns' | 'random'>(before?.order ?? 'turns');
  const clipSecs = $state<Partial<Record<string, number>>>({ ...(before?.clipSecs ?? {}) });

  /* Files: new picks wait here until Save. `fresh` holds their preview addresses; `copied` marks the copy's own. */
  const changes: Changes = $state({ pics: {}, voice: {} });
  const fresh = $state<Record<string, string>>({});
  const copied = $state<Record<string, boolean>>({});
  let fromName = $state('');
  // svelte-ignore state_referenced_locally
  let loading = $state(!!from);
  onDestroy(() => {
    Object.values(fresh).forEach((u) => URL.revokeObjectURL(u));
    stopClip();
  });
  function preview(key: string, blob: Blob | null) {
    if (fresh[key]) URL.revokeObjectURL(fresh[key]);
    if (blob) fresh[key] = URL.createObjectURL(blob);
    else delete fresh[key];
  }

  onMount(async () => {
    if (!from) return;
    try {
      const c = await copyFrom(from);
      fromName = c.from;
      name = uniqueName(c.draft.name, [...COMPANIONS.map((x) => x.name), ...S.mine.companions.map((x) => x.name)]);
      desc = c.draft.desc;
      kind = c.draft.sound.kind;
      base = nearest(c.draft.sound.base);
      for (const m of ALL_MOMENTS) words[m] = linesToEdit(c.draft.lines[m]);
      Object.assign(picks, c.draft.moments ?? {});
      order = c.draft.order ?? 'turns';
      Object.assign(clipSecs, c.draft.clipSecs ?? {});
      for (const [slot, b] of Object.entries(c.files.pics)) {
        if (!b) continue;
        changes.pics[slot as Slot] = b;
        preview('img:' + slot, b);
        copied[slot] = true;
      }
      for (const [p, b] of Object.entries(c.files.voice)) {
        if (!b) continue;
        changes.voice[p as Phrase] = b;
        preview('voc:' + p, b);
      }
    } catch {
      err = "Couldn't copy that companion. You can still start from here.";
    } finally {
      loading = false;
    }
  });

  /* ---------- pictures ---------- */

  /** The picture in a slot right now: a new pick, nothing if removed, or what is saved. */
  function own(slot: Slot): string {
    const c = changes.pics[slot];
    if (c === null) return '';
    if (c) return fresh['img:' + slot] ?? '';
    return before?.pics.includes(slot) ? (media.urls[`img:${id}:${slot}`] ?? '') : '';
  }
  /** What shows for a slot, with the same fallbacks as the app: the main picture, then Hana's. */
  const shownPic = (slot: Slot): string => own(slot) || own('open') || '';
  const main = $derived(own('open'));
  const TILES: Slot[] = SLOTS.filter((s) => s !== 'full');

  let cropping = $state<{ slot: Slot; blob: Blob } | null>(null);
  let pickFor: Slot = 'open';
  let picIn = $state<HTMLInputElement>();
  async function tapTile(slot: Slot) {
    err = '';
    const c = changes.pics[slot];
    const blob = c ? c : c === null ? null : before?.pics.includes(slot) ? await fileOf(`img:${id}:${slot}`) : null;
    if (blob) cropping = { slot, blob };
    else {
      pickFor = slot;
      picIn?.click();
    }
  }
  function picked(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      cropping = { slot: pickFor, blob: checkPicture(file) };
    } catch (x) {
      err = x instanceof Error ? x.message : "That picture couldn't be used.";
    }
  }
  function cropped(b: Blob) {
    if (!cropping) return;
    changes.pics[cropping.slot] = b;
    preview('img:' + cropping.slot, b);
    copied[cropping.slot] = false;
    cropping = null;
  }
  function removePic(slot: Slot) {
    changes.pics[slot] = null;
    preview('img:' + slot, null);
  }
  const tileNote = (slot: Slot) => (own(slot) ? (copied[slot] && fromName ? 'From ' + fromName : 'Yours') : slot === 'open' ? 'Needed' : 'Uses main');

  /* ---------- words ---------- */

  let openMoments = $state<Set<AnyMoment>>(new Set(['ready', 'done']));
  const toggleMoment = (m: AnyMoment) => {
    const next = new Set(openMoments);
    if (next.has(m)) next.delete(m);
    else next.add(m);
    openMoments = next;
  };
  const filled = (m: AnyMoment) => words[m].filter((l) => l.trim()).length;
  /* The fill-in buttons put their word where the cursor last was. */
  let lastInput: HTMLInputElement | null = null;
  let lastAt: { m: AnyMoment; i: number } | null = null;
  function insert(word: string) {
    if (!lastAt || !lastInput) return void (err = 'Tap into a line first, then the word to add.');
    const el = lastInput;
    const at = el.selectionStart ?? el.value.length;
    const v = words[lastAt.m][lastAt.i];
    words[lastAt.m][lastAt.i] = (v.slice(0, at) + word + v.slice(el.selectionEnd ?? at)).slice(0, 80);
    err = '';
    tick().then(() => {
      el.focus();
      el.setSelectionRange(at + word.length, at + word.length);
    });
  }
  async function editLines(m: AnyMoment) {
    openMoments = new Set([...openMoments, m]);
    await tick();
    document.getElementById(`w-${m}-0`)?.focus();
  }

  /* ---------- sounds ---------- */

  function clipOf(p: Phrase): string {
    const c = changes.voice[p];
    if (c === null) return '';
    if (c) return fresh['voc:' + p] ?? '';
    return before?.voice.includes(p) ? (media.urls[`voc:${id}:${p}`] ?? '') : '';
  }
  const clips = $derived(Object.fromEntries(VOICE_LABELS.map(([p]) => [p, clipOf(p)]).filter(([, u]) => u)) as Partial<Record<string, string>>);
  const secsText = (n?: number) => (n === undefined ? '' : n < 60 ? Math.round(n * 10) / 10 + ' s' : Math.floor(n / 60) + ' min ' + Math.round(n % 60) + ' s');

  function hear(p?: Phrase) {
    wake();
    const c = p ? clipOf(p) : '';
    if (c) playClip(c, 0, S.sound.voiceVol / 100);
    else playPhrase(timbre, p ?? 'hello', 0, S.sound.voiceVol / 100);
  }
  let recording = $state<Phrase | null>(null);
  let clipFor: Phrase = 'hello';
  let clipIn = $state<HTMLInputElement>();
  let note = $state('');
  async function clipPicked(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const c = await checkAudio(file, LIMITS.voice);
      setClip(clipFor, c.blob, c.secs);
    } catch (x) {
      err = x instanceof Error ? x.message : "That clip couldn't be used.";
    }
  }
  function setClip(p: Phrase, blob: Blob | null, secs?: number) {
    changes.voice[p] = blob;
    preview('voc:' + p, blob);
    if (blob && secs !== undefined) clipSecs[p] = secs;
    if (!blob) delete clipSecs[p];
    const label = VOICE_LABELS.find(([k]) => k === p)?.[1] ?? p;
    note = blob ? `"${label}" clip is ${secsText(secs ?? 0)} long.` : '';
    err = '';
  }

  /* ---------- Advanced ---------- */

  const defaultSound = (m: AnyMoment): string => {
    const p = MOMENT_PHRASE[m];
    return p ? (clipOf(p) ? p : 'notes') : 'silent';
  };
  function setPick(m: AnyMoment, what: 'pic' | 'sound', v: string) {
    const usual = what === 'pic' ? DEFAULT_PIC[m] : defaultSound(m);
    const next = { ...(picks[m] ?? {}) };
    if (v === usual) delete next[what];
    else next[what] = v;
    if (next.pic || next.sound) picks[m] = next;
    else delete picks[m];
  }
  const changedCount = $derived(Object.keys(picks).length);

  /* ---------- sub-screens, saving ---------- */

  let trying = $state(false);
  let outfit = $state<string | null>(null);
  let err = $state('');
  let busy = $state(false);
  let asking = $state(false);

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    err = '';
    if (!name.trim()) return void (err = 'Give them a name.');
    if (!main) return void (err = 'Add a main picture.');
    busy = true;
    try {
      const saved = await saveCompanion(
        { id: before?.id, name, desc, sound: timbre, lines: $state.snapshot(words), moments: $state.snapshot(picks), order, clipSecs: $state.snapshot(clipSecs) },
        $state.snapshot(changes) as Changes
      );
      if (!before) {
        S.look = saved;
        save();
      }
      ondone(before ? 'Saved.' : name.trim() + ' is with you now.');
    } catch {
      err = "Couldn't save on this device. Storage may be full or turned off.";
    } finally {
      busy = false;
    }
  }
</script>

<input bind:this={picIn} type="file" accept={PICTURE_ACCEPT} hidden onchange={picked} />
<input bind:this={clipIn} type="file" accept="audio/*" hidden onchange={clipPicked} />

{#if cropping}
  <PictureCrop source={cropping.blob} title={cropping.slot === 'open' ? 'Fit the main picture' : 'Fit the ' + SLOT_LABELS[cropping.slot].toLowerCase() + ' picture'} onuse={cropped} oncancel={() => (cropping = null)} />
{:else if trying}
  <TryIt {name} picOf={(s) => shownPic(s) || ''} lines={expand(words)} moments={picks} {timbre} {clips} ondone={() => (trying = false)} />
{:else if outfit !== null && before}
  <OutfitEditor companionId={before.id} outfitId={outfit} ondone={(said) => ((outfit = null), (note = said))} />
{:else}
  <form class="maker" onsubmit={submit}>
    <div class="makerHead">
      <button class="btn sm" type="button" onclick={() => ondone('')}>Back</button>
      <h2>{before ? 'Edit ' + before.name : 'New companion'}</h2>
      <button class="btn sm tryBtn" type="button" disabled={!main} onclick={() => (trying = true)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>Try it
      </button>
    </div>

    {#if loading}<p class="sub">Copying {from ? 'that companion' : ''}…</p>{/if}

    <div class="buddy">
      {#if main}<img src={main} alt="" width="64" height="64" />{:else}<span class="pic empty" aria-hidden="true"></span>{/if}
      <p class="say">{(words.ready.find((l) => l.trim()) || hana.ready[0]).replace(/\{you\}/g, S.you || '…')}{#if fromName}<small>Started from a copy of {fromName}</small>{/if}</p>
    </div>

    <div class="set">
      <label class="f" for="cName">Name<input type="text" id="cName" maxlength="30" bind:value={name} /></label>
      <label class="f" for="cDesc">Short description (optional)<input type="text" id="cDesc" maxlength="80" bind:value={desc} /></label>
    </div>

    <div class="set">
      <h3>Pictures</h3>
      <p class="sub">Tap a picture to adjust it.</p>
      <div class="tiles">
        {#each TILES as slot (slot)}
          {@const src = own(slot)}
          <div class="tile" class:emptyTile={!src} class:mainTile={slot === 'open'}>
            <button type="button" class="tileBtn" aria-label="{src ? 'Adjust' : 'Add'} the {SLOT_LABELS[slot]} picture" onclick={() => tapTile(slot)}>
              {#if src}<img {src} alt="" width="72" height="72" />{:else}<span class="pic empty plus" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg></span>{/if}
              <b>{SLOT_LABELS[slot]}</b>
              <small>{tileNote(slot)}</small>
            </button>
            {#if src && slot !== 'open'}<button class="lnk" type="button" onclick={() => removePic(slot)}>Remove</button>{/if}
          </div>
        {/each}
      </div>
    </div>

    <div class="set">
      <h3>What they say</h3>
      <div class="fillIns">
        <span>Fill-in words:</span>
        <div class="row">
          {#each FILL_INS as w (w)}<button class="btn sm" type="button" onmousedown={(e) => e.preventDefault()} onclick={() => insert(w)}>{w}</button>{/each}
        </div>
        <small>"Nice work on {'{habit}'}!" plays as "Nice work on {S.habits[0]?.name ?? 'Piano'}!"{#if !S.you}. Set a name for {'{you}'} in Settings, Sound.{/if}</small>
      </div>
      <div class="moments">
        {#each MOMENT_LABELS as [m, label] (m)}
          {@const n = filled(m)}
          {#if openMoments.has(m)}
            <div class="momentOpen">
              <button type="button" class="momentHead" aria-expanded="true" onclick={() => toggleMoment(m)}>
                <span>{label}{#if NEW_MOMENTS.has(m)}<i class="newTag">New</i>{/if}</span>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6" /></svg>
              </button>
              {#each words[m] as _, i (i)}
                {@const len = words[m][i].length}
                <div class="lineRow">
                  <input
                    type="text"
                    id="w-{m}-{i}"
                    maxlength="80"
                    aria-label="{label}, line {i + 1}"
                    placeholder={i === 0 ? 'Nothing (they stay quiet)' : ''}
                    class:tooLong={len > LIMIT}
                    bind:value={words[m][i]}
                    onfocus={(e) => ((lastInput = e.currentTarget), (lastAt = { m, i }))}
                  />
                  <span class="count" class:over={len > LIMIT}>{len ? len + '/' + LIMIT : ''}</span>
                  {#if words[m].length > 1}
                    <button class="lineX" type="button" aria-label="Remove {label}, line {i + 1}" onclick={() => words[m].splice(i, 1)}>×</button>
                  {/if}
                </div>
              {/each}
              {#if words[m].length < MAX_LINES}
                <button class="lnk addLine" type="button" onclick={() => { words[m].push(''); tick().then(() => document.getElementById(`w-${m}-${words[m].length - 1}`)?.focus()); }}>+ Add a line</button>
              {/if}
              {#if words[m].some((l) => l.length > LIMIT)}<small class="overNote">A line over {LIMIT} may not fit beside their picture.</small>{/if}
            </div>
          {:else}
            <button type="button" class="momentRow" aria-expanded="false" onclick={() => toggleMoment(m)}>
              <span>{label}{#if NEW_MOMENTS.has(m)}<i class="newTag">New</i>{/if}</span>
              <small>{n ? n + (n === 1 ? ' line' : ' lines') : 'Quiet'}</small>
            </button>
          {/if}
        {/each}
      </div>
    </div>

    <div class="set">
      <h3>Their sound</h3>
      <div class="seg" role="group" aria-label="Kind of sound">
        {#each KINDS as k (k.id)}<button type="button" aria-pressed={kind === k.id} onclick={() => (kind = k.id)}>{k.name}</button>{/each}
      </div>
      <div class="row">
        <div class="seg grow" role="group" aria-label="Pitch">
          {#each PITCHES as p (p.base)}<button type="button" aria-pressed={base === p.base} onclick={() => (base = p.base)}>{p.name}</button>{/each}
        </div>
        <button class="btn sm" type="button" onclick={() => hear()}>Listen</button>
      </div>
      <p class="sub">Voice clips play instead of their notes.</p>
      <div class="clipList">
        {#each VOICE_LABELS as [p, label] (p)}
          {@const c = clipOf(p)}
          <div class="clip">
            <span>{label}{#if c}<small>{secsText(clipSecs[p]) || 'Voice clip'}</small>{/if}</span>
            <div class="row">
              {#if c}
                <button class="btn sm" type="button" onclick={() => hear(p)}>Play</button>
                <button class="btn sm" type="button" onclick={() => setClip(p, null)}>Remove</button>
              {:else}
                <button class="btn sm rec" type="button" onclick={() => (recording = p)}><i aria-hidden="true"></i>Record</button>
                <button class="btn sm" type="button" onclick={() => ((clipFor = p), clipIn?.click())}>File</button>
              {/if}
            </div>
          </div>
        {/each}
      </div>
    </div>

    <div class="set">
      <h3>Outfits</h3>
      {#if before}
        {#each before.outfits as o (o.id)}
          <div class="outfitRow">
            <img src={media.urls[`img:${o.id}:open`] ?? main} alt="" width="52" height="52" />
            <span><b>{o.name}</b><small>{o.pics.length} {o.pics.length === 1 ? 'face' : 'faces'} · same words and sound</small></span>
            <button class="btn sm" type="button" onclick={() => (outfit = o.id)}>Edit</button>
          </div>
        {/each}
        {#if before.outfits.length < 6}<button class="btn sm dashed" type="button" onclick={() => (outfit = '')}>Add an outfit</button>{/if}
      {:else}
        <p class="sub">Save first, then come back here to add outfits.</p>
      {/if}
    </div>

    <details class="advanced">
      <summary>
        <span><b>Advanced</b><small>Pick the picture, sound and lines for each moment{changedCount ? ' · ' + changedCount + ' changed' : ''}</small></span>
      </summary>
      <div class="orderBox">
        <span class="sub">When a moment has several lines</span>
        <div class="seg" role="group" aria-label="Line order">
          <button type="button" aria-pressed={order === 'turns'} onclick={() => (order = 'turns')}>Take turns</button>
          <button type="button" aria-pressed={order === 'random'} onclick={() => (order = 'random')}>Pick at random</button>
        </div>
      </div>
      {#each MOMENT_LABELS as [m, label] (m)}
        {@const p = picks[m]}
        {@const picVal = p?.pic ?? DEFAULT_PIC[m]}
        <div class="pickCard" class:changed={!!p}>
          <div class="pickHead">
            <b>{label}</b>
            {#if p}<i class="newTag">Changed</i><button class="lnk" type="button" onclick={() => delete picks[m]}>Reset</button>{/if}
          </div>
          <div class="pickRow">
            {#if shownPic(picVal as Slot)}<img src={shownPic(picVal as Slot)} alt="" width="40" height="40" />{:else}<span class="pic empty small" aria-hidden="true"></span>{/if}
            <label for="pp-{m}">Picture</label>
            <select id="pp-{m}" value={picVal} onchange={(e) => setPick(m, 'pic', e.currentTarget.value)}>
              {#each TILES as s (s)}<option value={s}>{SLOT_LABELS[s]}{own(s) ? '' : ' (uses main)'}</option>{/each}
            </select>
          </div>
          <div class="pickRow">
            <span class="soundIcon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4V5zM16 9a4 4 0 0 1 0 6" /></svg></span>
            <label for="ps-{m}">Sound</label>
            <select id="ps-{m}" value={p?.sound ?? defaultSound(m)} onchange={(e) => setPick(m, 'sound', e.currentTarget.value)}>
              <option value="notes">Their notes</option>
              {#each VOICE_LABELS as [vp, vl] (vp)}{#if clipOf(vp)}<option value={vp}>Voice clip: {vl}</option>{/if}{/each}
              <option value="silent">Silent</option>
            </select>
          </div>
          <div class="pickLines">
            <span>Lines: {filled(m) ? filled(m) + ' of yours' : 'none (quiet)'}</span>
            <button class="lnk" type="button" onclick={() => editLines(m)}>Edit lines</button>
          </div>
        </div>
      {/each}
    </details>

    {#if note}<p class="sub msg" aria-live="polite">{note}</p>{/if}
    {#if err}<p class="sub msg" role="alert">{err}</p>{/if}
    <div class="row">
      <button class="btn go" type="submit" disabled={busy || loading}>{busy ? 'Saving…' : before ? 'Save' : 'Make companion'}</button>
      <button class="btn" type="button" onclick={() => ondone('')}>Cancel</button>
    </div>
    {#if before}
      {#if asking}
        <div class="undo ask">
          <span>Delete {before.name}?</span>
          <button class="btn sm del" type="button" onclick={() => ondelete(before.id)}>Delete</button>
          <button class="btn sm" type="button" onclick={() => (asking = false)}>Keep</button>
        </div>
      {:else}
        <button class="lnk" type="button" onclick={() => (asking = true)}>Delete this companion</button>
      {/if}
    {/if}
  </form>
{/if}

{#if recording}
  {@const p = recording}
  <Recorder label={VOICE_LABELS.find(([k]) => k === p)?.[1] ?? p} onuse={(b, secs) => (setClip(p, b, secs), (recording = null))} oncancel={() => (recording = null)} />
{/if}
