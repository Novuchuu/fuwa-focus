<script lang="ts">
  import { S, exportBackup, parseBackup, restoreBackup, allowPersistFlush, pausePersist, saveNow } from './store.svelte';
  import { setMode } from './timer.svelte';
  import { copyText, fileWays, saveFile, sendFile, showSaved, onDesktopApp } from './native';
  import { packBackup, mediaSize, videoSize, readBackupFile, restoreMedia, sizeText, BACKUP_MEDIA_MAX } from './share';
  import type { AppState } from './types';

  /*
   * A backup is a file: send it or save it, then choose it on the other device. It can carry the pictures and
   * sounds people added. The older copy-and-paste text (without them) is still there for anyone who wants it.
   * Restoring always goes through sanitize() and share.ts, so a damaged or tampered backup cannot break the app.
   */
  const ways = fileWays();
  const photos = $derived(S.notes.reduce((k, n) => k + n.media.filter((m) => m.k === 'p').length, 0));
  const hasMedia = $derived(S.mine.companions.length + S.mine.sounds.length + photos > 0);
  let withMedia = $state(true);
  let size = $state(0);
  /* Notes' videos: off unless ticked, and only offered when they fit in one backup file. */
  let withVideos = $state(false);
  let videos = $state({ n: 0, bytes: 0 });
  const videosFit = $derived(videos.bytes + (withMedia ? size : 0) <= BACKUP_MEDIA_MAX);
  /* The sizes follow what has been added, edited or deleted since the app opened. */
  $effect(() => {
    void $state.snapshot(S.mine);
    void S.notes.length;
    mediaSize().then((n) => (size = n)).catch(() => {});
    videoSize().then((v) => (videos = v)).catch(() => {});
  });
  const added = $derived(
    [
      S.mine.companions.length ? `${S.mine.companions.length} ${S.mine.companions.length === 1 ? 'companion' : 'companions'}` : '',
      S.mine.sounds.length ? `${S.mine.sounds.length} ${S.mine.sounds.length === 1 ? 'sound' : 'sounds'}` : '',
      photos ? `${photos} ${photos === 1 ? 'photo' : 'photos'}` : ''
    ]
      .filter(Boolean)
      .join(', ')
  );

  let msg = $state('');
  let busy = $state(false);
  let saved = $state(false);

  async function make(how: 'send' | 'save') {
    busy = true;
    msg = 'Getting the backup ready…';
    saved = false;
    try {
      const b = await packBackup(hasMedia && withMedia, videos.n > 0 && withVideos && videosFit);
      if (how === 'send') msg = sendFile(b.file, b.text) ? '' : "Couldn't open the share menu. Try Save to files.";
      else {
        const where = await saveFile(b.file, b.text);
        saved = !!where;
        msg = where ? 'Saved ' + b.file + ' to ' + where + '.' : "Couldn't save the backup.";
      }
    } catch {
      msg = "Couldn't make the backup.";
    } finally {
      busy = false;
    }
  }

  /* Restoring: from a file (with or without pictures and sounds), or from pasted text. */
  let found = $state<{ state: AppState; media: Record<string, unknown> } | null>(null);
  async function pick(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    found = readBackupFile(await f.text());
    msg = found ? '' : "That isn't a Fuwa Focus backup.";
  }
  async function restore() {
    if (!found) return;
    const { state, media } = found;
    found = null;
    const endPersist = pausePersist();
    try {
      restoreBackup(state);
      setMode('focus');
      const n = Object.keys(media).length ? await restoreMedia(media) : 0;
      allowPersistFlush();
      msg = 'Restored.' + (n ? ' ' + n + (n === 1 ? ' picture or sound' : ' pictures and sounds') + ' came back too.' : '');
    } finally {
      endPersist();
      await saveNow();
    }
  }
  const mediaIn = (f: { media: Record<string, unknown> }) => Object.keys(f.media).length;

  /* Text, the old way. */
  let made = $state('');
  let pasted = $state('');
  let out = $state<HTMLTextAreaElement>();
  async function copy() {
    made = exportBackup();
    try {
      await copyText(made);
      msg = 'Copied. Paste it somewhere safe, like a note or a message to yourself.';
    } catch {
      out?.select();
      msg = 'Select the text and copy it.';
    }
  }
  function checkPasted() {
    const state = parseBackup(pasted.trim());
    found = state ? { state, media: {} } : null;
    msg = found ? '' : "That isn't a Fuwa Focus backup.";
  }
</script>

<div class="backup">
  <div class="dataCard">
    <h4>Make a backup</h4>
    {#if hasMedia}
      <label class="c" for="withMedia">
        <input type="checkbox" id="withMedia" bind:checked={withMedia} />
        <span>Include pictures and sounds you added<small>{added}{size ? ' · ' + sizeText(size) : ''}</small></span>
      </label>
    {/if}
    {#if videos.n}
      <label class="c" for="withVideos" style:opacity={videosFit ? null : 0.55}>
        <input type="checkbox" id="withVideos" bind:checked={withVideos} disabled={!videosFit} />
        <span>Include videos from notes<small>{videos.n} {videos.n === 1 ? 'video' : 'videos'} · {sizeText(videos.bytes)}{videosFit ? '. Makes the file much bigger.' : ': too big for one file. Sync copies them to your other device.'}</small></span>
      </label>
    {/if}
    <div class="row">
      {#if ways.send}
        <button class="btn go" type="button" disabled={busy} onclick={() => make('send')}>Send…</button>
        {#if ways.save}<button class="btn" type="button" disabled={busy} onclick={() => make('save')}>Save to files</button>{/if}
      {:else}
        <button class="btn go" type="button" disabled={busy} onclick={() => make('save')}>{onDesktopApp() ? 'Save to Downloads' : 'Download a backup'}</button>
        {#if saved && onDesktopApp()}<button class="btn" type="button" onclick={showSaved}>Show in folder</button>{/if}
      {/if}
    </div>
  </div>

  <div class="dataCard">
    <h4>Restore</h4>
    <p class="sub">Replaces everything on this device with the backup.</p>
    <label class="btn fileBtn">Choose a backup file<input type="file" onchange={pick} /></label>
  </div>

  {#if found}
    <div class="undo ask">
      <span>This backup has {found.state.habits.length} {found.state.habits.length === 1 ? 'habit' : 'habits'}{mediaIn(found) ? ' and ' + mediaIn(found) + ' pictures and sounds' : ''}. Restoring replaces everything on this device.</span>
      <button class="btn sm del" type="button" onclick={restore}>Restore</button>
      <button class="btn sm" type="button" onclick={() => (found = null)}>Cancel</button>
    </div>
  {/if}
  {#if msg}<p class="sub msg" aria-live="polite">{msg}</p>{/if}

  <details class="asText">
    <summary>Copy as text instead</summary>
    <p class="sub">Text backups leave out pictures and sounds.</p>
    <button class="btn sm" type="button" onclick={copy}>Copy backup text</button>
    {#if made}<textarea readonly rows="3" aria-label="Your backup" bind:this={out} value={made}></textarea>{/if}
    <label class="f" for="restoreIn">Restore: paste a backup here
      <textarea id="restoreIn" rows="2" bind:value={pasted}></textarea>
    </label>
    <button class="btn sm" type="button" disabled={!pasted.trim()} onclick={checkPasted}>Check backup</button>
  </details>
</div>
