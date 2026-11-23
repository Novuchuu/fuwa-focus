<script lang="ts">
  import { S, save } from './store.svelte';
  import { face } from './mine.svelte';

  /*
   * Settings → Experimental features. New ideas start here, switched off, and move into the app for everyone
   * once they feel right. Switching one off only hides it: nothing made with it is deleted.
   */
  const LABS = [
    { key: 'chapters', name: 'Chapters', about: 'Split a habit into chapters, like Book 1 and Book 2. Shows on the habit page and as tabs in its notebook.' },
    { key: 'hold', name: 'Hold for a menu on the phone', about: 'Press and hold a habit, notebook or note for its menu. (On a computer it always works, and so does right-click. Holding and sliding to move things works without this.)' },
    { key: 'select', name: 'Select words in notes on the phone', about: 'Press on the words of a note to select and copy part of it. (On a computer this always works.)' }
  ] as const;
  const SOON = [
    { name: 'Habit groups', about: 'Put habits together, like "Study", and see the group\'s week at a glance.' },
    { name: 'Link a habit to an Anki deck', about: 'See cards due and open the deck after a session (AnkiDroid).' }
  ];
</script>

<div class="labs">
  <div class="intro pageCard">
    <img src={face(S.look, 'open')} alt="" width="46" height="46" />
    <p>New ideas that may change. Turning one off deletes nothing.</p>
  </div>
  <div class="pageCard">
    {#each LABS as l (l.key)}
      <label class="switchRow" for="lab-{l.key}">
        <span class="what"><b>{l.name}<span class="tag">Experimental</span></b><span class="sub">{l.about}</span></span>
        <input class="switch" type="checkbox" role="switch" id="lab-{l.key}" bind:checked={S.labs[l.key]} onchange={save} />
      </label>
    {/each}
    {#each SOON as l (l.name)}
      <div class="switchRow soon">
        <span class="what"><b>{l.name}<span class="tag">Soon</span></b><span class="sub">{l.about}</span></span>
        <input class="switch" type="checkbox" role="switch" disabled aria-label="{l.name} (coming soon)" />
      </div>
    {/each}
  </div>
</div>

<style>
  .labs{display:flex;flex-direction:column;gap:12px}
  .intro{display:flex;gap:12px;align-items:center;padding:12px 14px}
  .intro img{width:46px;height:46px;border-radius:50%;object-fit:cover;background:var(--accent-soft);flex:none}
  .intro p{margin:0;font-size:.9rem}
  .soon .what{opacity:.7}
</style>
