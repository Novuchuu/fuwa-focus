<script lang="ts">
  import { S, save } from './store.svelte';
  import { SKINS } from './skins';
  import { swatchOf, nightNow } from './appearance.svelte';
  import ThemeMaker from './ThemeMaker.svelte';
  import SoundFromLink from './SoundFromLink.svelte';
  import { canDownload, onPhone } from './native';
  import { sizeText } from './fmt';
  import { AMBIENTS } from './sounds';
  import { LOOKS } from './looks';
  import { startAmbient, stopAmbient, ambientPlaying, wake } from './audio';
  import { addSound, face, soundFile, speak } from './mine.svelte';
  import CompanionMaker from './CompanionMaker.svelte';
  import StartFrom from './StartFrom.svelte';
  import ImportView from './ImportView.svelte';
  import ShareSheet from './ShareSheet.svelte';
  import { readShared, SHARE_MAX, type Incoming } from './share';
  import type { MyCompanion, MySound } from './types';

  /* Feedback after adding, saving or deleting something. */
  let msg = $state('');
  /* The companion maker: null when closed; a new one (maybe a copy of another) or one being changed (id). */
  let making = $state<{ id?: string; from?: string | null } | null>(null);
  /* "New companion" first asks what to start from. */
  let starting = $state(false);
  /* The last thing deleted, so it can be brought back. Its files stay on the device until the app is next opened. */
  let undo = $state<{ c: MyCompanion; i: number; was: boolean } | { s: MySound; i: number; was: boolean } | null>(null);
  /* The added sound waiting for "Delete?" to be answered. */
  let asking = $state('');

  /* A theme goes in the slot it belongs to (light or dark). If that slot isn't showing now, switch to it, so the
     choice is seen at once; with "Follow device" it simply waits for night (or day). */
  function chooseTheme(id: string, dark: boolean) {
    if (dark) S.skinDark = id;
    else S.skin = id;
    if (S.dark !== 'auto') S.dark = dark ? 'dark' : 'light';
    save();
  }
  let makingTheme = $state<{ id: string } | null>(null);
  const lightThemes = $derived([...SKINS.filter((k) => !k.dark).map((k) => ({ id: k.id, name: k.name, desc: k.desc, swatch: k.swatch, mine: false })), ...S.mine.themes.filter((t) => !t.dark).map((t) => ({ id: t.id, name: t.name, desc: 'Made by you.', swatch: swatchOf(t), mine: true }))]);
  const darkThemes = $derived([...SKINS.filter((k) => k.dark).map((k) => ({ id: k.id, name: k.name, desc: k.desc, swatch: k.swatch, mine: false })), ...S.mine.themes.filter((t) => t.dark).map((t) => ({ id: t.id, name: t.name, desc: 'Made by you.', swatch: swatchOf(t), mine: true }))]);

  function chooseLook(id: string) {
    S.look = id;
    save();
    /* The new companion says hello in their own sound. */
    if (S.sound.voice) {
      wake();
      speak(id, 'hello');
    }
  }

  function toggleSound(id: string) {
    S.sound.ambient = S.sound.ambient === id ? '' : id;
    save();
  }

  /* A short sample, so a sound can be heard without starting a session. */
  let sampling = $state('');
  let sampleTimer: ReturnType<typeof setTimeout> | undefined;
  function sample(id: string) {
    clearTimeout(sampleTimer);
    if (sampling === id) {
      stopAmbient();
      sampling = '';
      return;
    }
    wake();
    startAmbient(id, S.sound.volume, soundFile(id));
    sampling = id;
    sampleTimer = setTimeout(() => {
      if (ambientPlaying() === id) stopAmbient();
      sampling = '';
    }, 6000);
  }

  /* Adding a sound: the button opens the file picker, and the file is checked and stored. */
  let soundIn = $state<HTMLInputElement>();
  let adding = $state(false);
  let fromLink = $state(false);
  async function pickSound(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    adding = true;
    msg = '';
    try {
      const id = await addSound(file);
      undo = null;
      msg = '"' + (S.mine.sounds.find((x) => x.id === id)?.name ?? 'Your sound') + `" added (${sizeText(file.size)}). Rename it below if you like.`;
    } catch (err) {
      msg = err instanceof Error && err.message.length < 120 ? err.message : "That sound couldn't be added.";
    } finally {
      adding = false;
    }
  }

  function deleteSound(x: MySound) {
    asking = '';
    const i = S.mine.sounds.findIndex((s) => s.id === x.id);
    if (i < 0) return;
    if (sampling === x.id || ambientPlaying() === x.id) stopAmbient();
    const was = S.sound.ambient === x.id;
    S.mine.sounds.splice(i, 1);
    if (was) S.sound.ambient = '';
    undo = { s: $state.snapshot(x) as MySound, i, was };
    msg = '';
    save();
  }

  function deleteCompanion(id: string) {
    making = null;
    const i = S.mine.companions.findIndex((c) => c.id === id);
    if (i < 0) return;
    const was = S.look === id;
    undo = { c: $state.snapshot(S.mine.companions[i]) as MyCompanion, i, was };
    S.mine.companions.splice(i, 1);
    if (was) S.look = 'default';
    msg = '';
    save();
  }

  function restore() {
    if (!undo) return;
    if ('c' in undo) {
      S.mine.companions.splice(undo.i, 0, undo.c);
      if (undo.was) S.look = undo.c.id;
    } else {
      S.mine.sounds.splice(undo.i, 0, undo.s);
      if (undo.was) S.sound.ambient = undo.s.id;
    }
    undo = null;
    save();
  }

  /* Opening a shared file (a companion or a sound): checked first, then shown before anything is added. */
  let openIn = $state<HTMLInputElement>();
  let opening = $state(false);
  let importing = $state<Incoming | null>(null);
  async function openFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    msg = '';
    if (file.size > SHARE_MAX * 1.4) {
      msg = 'That file is too large to be a Fuwa Focus companion.';
      return;
    }
    opening = true;
    try {
      importing = await readShared(await file.text());
      undo = null;
    } catch (err) {
      msg = err instanceof Error && err.message.length < 120 ? err.message : "That file couldn't be opened.";
    } finally {
      opening = false;
    }
  }
  function closeImport(said: string) {
    importing = null;
    msg = said;
  }

  /* The share sheet for one of your own companions or sounds. */
  let sharing = $state<{ kind: 'companion' | 'sound'; id: string } | null>(null);

  function closeMaker(said: string) {
    making = null;
    msg = said;
    if (said) undo = null;
  }
</script>

<!-- Settings → Personalize: themes, companions and sounds. -->
<div class="personalize">
  <input bind:this={openIn} type="file" hidden onchange={openFile} />
  {#if makingTheme}
    <ThemeMaker id={makingTheme.id} ondone={() => (makingTheme = null)} />
  {:else if starting}
    <StartFrom onpick={(from) => ((starting = false), (making = { from }))} onback={() => (starting = false)} />
  {:else if making !== null}
    <CompanionMaker id={making.id} from={making.from} ondone={closeMaker} ondelete={deleteCompanion} />
  {:else if importing}
    <ImportView inc={importing} ondone={closeImport} />
  {:else}
    {#if msg || undo}
      <div class="undo" aria-live="polite">
        {#if undo}
          <span>Deleted "{'c' in undo ? undo.c.name : undo.s.name}".</span>
          <button class="btn sm" type="button" onclick={restore}>Undo</button>
        {:else}
          <span class="msg">{msg}</span>
        {/if}
      </div>
    {/if}

    <h2 id="gThemes">Themes</h2>
    <div class="darkPick">
      <span class="lab" id="darkLab">Dark mode</span>
      <div class="seg" role="group" aria-labelledby="darkLab">
        <button type="button" aria-pressed={S.dark === 'auto'} onclick={() => { S.dark = 'auto'; save(); }}>Follow {onPhone() ? 'phone' : 'device'}</button>
        <button type="button" aria-pressed={S.dark === 'light'} onclick={() => { S.dark = 'light'; save(); }}>Light</button>
        <button type="button" aria-pressed={S.dark === 'dark'} onclick={() => { S.dark = 'dark'; save(); }}>Dark</button>
      </div>
      {#if S.dark === 'auto'}<p class="sub">Follows your device. Showing the {nightNow() ? 'dark' : 'light'} one now.</p>{/if}
    </div>
    {#each [{ label: 'Light themes', list: lightThemes, dark: false }, { label: 'Dark themes', list: darkThemes, dark: true }] as group (group.label)}
      <h3 class="tgroup">{group.label}</h3>
      <div class="skins">
        {#each group.list as k (k.id)}
          {@const on = group.dark ? S.skinDark === k.id : S.skin === k.id}
          <div class="skin" data-on={on ? 1 : 0}>
            <div class="sw" style="background:{k.swatch}"></div>
            <h3>{k.name}</h3>
            <p>{k.desc}</p>
            <div class="row">
              <button class="btn sm" disabled={on} onclick={() => chooseTheme(k.id, group.dark)}>{on ? (group.dark ? 'Your dark theme' : 'Your light theme') : 'Use theme'}</button>
              {#if k.mine}<button class="btn sm" type="button" aria-label="Edit {k.name}" onclick={() => (makingTheme = { id: k.id })}>Edit</button>{/if}
            </div>
          </div>
        {/each}
      </div>
    {/each}
    <div class="skins">
      <div class="skin make">
        <h3>Make a theme</h3>
        <p>Pick four colours, or take them from a picture.</p>
        <button class="btn sm" type="button" onclick={() => (makingTheme = { id: '' })}>＋ Make a theme</button>
      </div>
    </div>

    <h2>Companions</h2>
    <div class="skins">
      {#each LOOKS as l (l.id)}
        {@const on = S.look === l.id}
        <div class="skin" data-on={on ? 1 : 0}>
          <img class="lookFace" src={face(l.id, 'open')} alt="" width="72" height="72" />
          <h3>{l.name}</h3>
          <p>{l.desc}</p>
          <button class="btn sm" disabled={on} onclick={() => chooseLook(l.id)}>{on ? 'With you now' : 'Choose'}</button>
        </div>
      {/each}
      {#each S.mine.companions as c (c.id)}
        {@const on = S.look === c.id}
        <div class="skin" data-on={on ? 1 : 0}>
          <img class="lookFace" src={face(c.id, 'open')} alt="" width="72" height="72" />
          <h3>{c.name}</h3>
          <p>{c.desc || 'Made by you.'}</p>
          <div class="row">
            <button class="btn sm" disabled={on} onclick={() => chooseLook(c.id)}>{on ? 'With you now' : 'Choose'}</button>
            <button class="btn sm" type="button" aria-label="Edit {c.name}" onclick={() => (making = { id: c.id })}>Edit</button>
            <button class="btn sm" type="button" aria-label="Share {c.name}" onclick={() => (sharing = { kind: 'companion', id: c.id })}>Share</button>
          </div>
        </div>
        {#each c.outfits as o (o.id)}
          {@const onO = S.look === o.id}
          <div class="skin" data-on={onO ? 1 : 0}>
            <img class="lookFace" src={face(o.id, 'open')} alt="" width="72" height="72" />
            <h3>{o.name}</h3>
            <p>An outfit for {c.name}.</p>
            <button class="btn sm" disabled={onO} onclick={() => chooseLook(o.id)}>{onO ? 'With you now' : 'Choose'}</button>
          </div>
        {/each}
      {/each}
      <div class="skin make">
        <h3>Make your own</h3>
        <p>Draw them yourself, with their own lines and voice.</p>
        <div class="row">
          <button class="btn sm" type="button" onclick={() => ((starting = true), (msg = ''))}>New companion</button>
        </div>
      </div>
    </div>

    <h2>Sounds</h2>
    <div class="skins">
      {#each AMBIENTS as a (a.id)}
        {@const on = S.sound.ambient === a.id}
        <div class="skin" data-on={on ? 1 : 0}>
          <h3>{a.name}</h3>
          <p>{a.desc}</p>
          <div class="row">
            <button class="btn sm" onclick={() => sample(a.id)}>{sampling === a.id ? 'Stop' : 'Listen'}</button>
            <button class="btn sm" onclick={() => toggleSound(a.id)}>{on ? 'Turn off' : 'Use sound'}</button>
          </div>
        </div>
      {/each}
      {#each S.mine.sounds as x (x.id)}
        {@const on = S.sound.ambient === x.id}
        <div class="skin" data-on={on ? 1 : 0}>
          <input type="text" class="nameIn" maxlength="40" aria-label="Sound name" bind:value={x.name} onchange={() => { x.name = x.name.trim() || 'My sound'; save(); }} />
          <p>Added by you.</p>
          {#if asking === x.id}
            <div class="undo ask">
              <span>Delete this sound?</span>
              <button class="btn sm del" type="button" onclick={() => deleteSound(x)}>Delete</button>
              <button class="btn sm" type="button" onclick={() => (asking = '')}>Keep</button>
            </div>
          {:else}
            <div class="row">
              <button class="btn sm" onclick={() => sample(x.id)}>{sampling === x.id ? 'Stop' : 'Listen'}</button>
              <button class="btn sm" onclick={() => toggleSound(x.id)}>{on ? 'Turn off' : 'Use sound'}</button>
              <button class="btn sm" type="button" aria-label="Share {x.name}" onclick={() => (sharing = { kind: 'sound', id: x.id })}>Share</button>
              <button class="btn sm" type="button" aria-label="Delete {x.name}" onclick={() => (asking = x.id)}>Delete</button>
            </div>
          {/if}
        </div>
      {/each}
      <div class="skin make">
        <h3>Add your own</h3>
        <p>Any sound file, like rain or a café. It loops while you focus.</p>
        <input bind:this={soundIn} type="file" accept="audio/*" hidden onchange={pickSound} />
        {#if fromLink}
          <SoundFromLink ondone={(m) => { fromLink = false; if (m) { msg = m; undo = null; } }} />
        {:else}
          <div class="row">
            <button class="btn sm" type="button" disabled={adding} onclick={() => soundIn?.click()}>{adding ? 'Adding…' : 'From a file'}</button>
            {#if canDownload()}<button class="btn sm" type="button" onclick={() => ((fromLink = true), (msg = ''))}>From a link</button>{/if}
          </div>
        {/if}
      </div>
    </div>

    <!-- One place to bring in anything shared from Fuwa Focus (a companion or a sound); sharing is by each one's Share. -->
    <h2>Shared with you</h2>
    <div class="skin make importSpot">
      <p>Open a companion or a sound someone shared from their Fuwa Focus. To share one of yours, tap Share next to it.</p>
      <div class="row">
        <button class="btn sm" type="button" disabled={opening} onclick={() => openIn?.click()}>{opening ? 'Opening…' : 'Open a shared file'}</button>
      </div>
    </div>
  {/if}
  {#if sharing}
    <ShareSheet kind={sharing.kind} id={sharing.id} onclose={() => (sharing = null)} />
  {/if}
</div>

<style>
  .personalize{display:flex;flex-direction:column;gap:16px}
</style>
