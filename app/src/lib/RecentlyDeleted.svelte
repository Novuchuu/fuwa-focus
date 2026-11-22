<script lang="ts">
  import { S, save } from './store.svelte';
  import { restore, forget, emptyTrash, daysLeft } from './trash';
  import { colorHex } from './colors';
  import { dayDate } from './fmt';
  import type { Trashed } from './types';

  /* Settings → Recently deleted: everything deleted in the last 30 days, newest first, each with Restore. */
  type Kind = 'all' | Trashed['kind'];
  let show = $state<Kind>('all');
  let asking = $state<'' | 'all' | string>('');
  let msg = $state('');

  const items = $derived(S.trash.slice().reverse());
  const shown = $derived(show === 'all' ? items : items.filter((t) => t.kind === show));
  const count = (k: Trashed['kind']) => items.filter((t) => t.kind === k).length;
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

  function title(t: Trashed): string {
    if (t.kind === 'note') return t.note.t.split('\n')[0];
    if (t.kind === 'habit') return t.habit.name;
    const h = S.habits.find((x) => x.id === t.session.h);
    return `${h?.name ?? (t.session.h ? 'A deleted habit' : 'Misc')} · ${t.session.m} min`;
  }
  function about(t: Trashed): string {
    if (t.kind === 'note') {
      const book = S.habits.find((h) => h.id === t.note.h)?.name ?? t.note.hn;
      const extra = [Object.values(t.note.qa).some((x) => x.a) ? 'answers' : '', t.note.media.length ? 'photos' : ''].filter(Boolean).join(' and ');
      return `Note${book ? ' in ' + book : ''}${extra ? ' · with its ' + extra : ''}`;
    }
    if (t.kind === 'habit') {
      const sessions = S.sessions.filter((s) => s.h === t.habit.id).length;
      const notes = S.notes.filter((n) => n.h === t.habit.id).length;
      return `Habit${sessions || notes ? ` · with ${[sessions ? plural(sessions, 'session') : '', notes ? plural(notes, 'note') : ''].filter(Boolean).join(' and ')}` : ''}`;
    }
    return `Session from ${dayDate(new Date(t.session.at))}${t.session.added ? ' · added afterwards' : ''}`;
  }
  const icon = (t: Trashed) => (t.kind === 'note' ? '▤' : t.kind === 'habit' ? '❀' : '◷');
  const tint = (t: Trashed) => (t.kind === 'habit' ? colorHex(t.habit.color) : t.kind === 'session' ? colorHex(S.habits.find((h) => h.id === t.session.h)?.color ?? '') : '');

  function back(t: Trashed) {
    const name = title(t);
    restore(S, t.id);
    save();
    msg = `"${name}" is back where it was.`;
  }
  function gone(t: Trashed) {
    forget(S, t.id);
    asking = '';
    save();
  }
  function emptyAll() {
    emptyTrash(S);
    asking = '';
    show = 'all';
    save();
    msg = 'Recently deleted is empty.';
  }
</script>

<div class="rd">
  <p class="sub">Kept for 30 days, then gone for good.</p>
  {#if items.length}
    <div class="pickChips" role="group" aria-label="Show">
      <button type="button" aria-pressed={show === 'all'} onclick={() => (show = 'all')}>All · {items.length}</button>
      {#if count('note')}<button type="button" aria-pressed={show === 'note'} onclick={() => (show = 'note')}>Notes · {count('note')}</button>{/if}
      {#if count('habit')}<button type="button" aria-pressed={show === 'habit'} onclick={() => (show = 'habit')}>Habits · {count('habit')}</button>{/if}
      {#if count('session')}<button type="button" aria-pressed={show === 'session'} onclick={() => (show = 'session')}>Sessions · {count('session')}</button>{/if}
    </div>
    <ul class="pageCard list">
      {#each shown as t (t.id)}
        <li>
          <span class="ic" aria-hidden="true" style={tint(t) ? `background:color-mix(in srgb,${tint(t)} 22%,var(--card))` : ''}>{icon(t)}</span>
          <span class="what">
            <span class="t">{title(t)}</span>
            <small class="sub">{about(t)} · {daysLeft(t) === 1 ? 'gone tomorrow' : `${daysLeft(t)} days left`}</small>
            {#if asking === t.id}
              <span class="ask">Delete it for good? This can't be undone.
                <button class="btn sm danger fill" type="button" onclick={() => gone(t)}>Delete for good</button>
                <button class="btn sm" type="button" onclick={() => (asking = '')}>Keep</button>
              </span>
            {/if}
          </span>
          <span class="acts">
            <button class="btn sm restore" type="button" onclick={() => back(t)}>Restore</button>
            {#if asking !== t.id}<button class="x" type="button" aria-label="Delete {title(t)} for good" onclick={() => (asking = t.id)}>×</button>{/if}
          </span>
        </li>
      {/each}
    </ul>
    {#if asking === 'all'}
      <div class="pageCard confirm">
        <b>Delete these {items.length} things for good?</b>
        <p class="sub">{[count('habit') ? plural(count('habit'), 'habit') : '', count('note') ? plural(count('note'), 'note') : '', count('session') ? plural(count('session'), 'session') : ''].filter(Boolean).join(', ')}. This can't be undone.</p>
        <div class="row">
          <button class="btn danger fill" type="button" onclick={emptyAll}>Delete for good</button>
          <button class="btn" type="button" onclick={() => (asking = '')}>Cancel</button>
        </div>
      </div>
    {:else}
      <button class="lnk emptyAll" type="button" onclick={() => (asking = 'all')}>Delete everything here now…</button>
    {/if}
  {:else}
    <p class="empty sub">Nothing here.</p>
  {/if}
  {#if msg}<p class="sub" role="status">{msg}</p>{/if}
</div>

<style>
  .rd{display:flex;flex-direction:column;gap:12px}
  .list{list-style:none;margin:0}
  .list li{display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid var(--rule)}
  .list li:first-child{border-top:0}
  .ic{width:36px;height:36px;border-radius:50%;background:var(--accent-soft);display:flex;align-items:center;justify-content:center;flex:none}
  .what{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
  .t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .acts{display:flex;align-items:center;gap:2px;flex:none}
  .restore{border-color:var(--accent);color:var(--accent);font-weight:700;min-height:36px}
  .ask{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:.84rem;margin-top:6px}
  .confirm{padding:14px;display:flex;flex-direction:column;gap:8px}
  .emptyAll{align-self:center;color:#b4534a;padding:10px}
  .empty{padding:24px 0;text-align:center}
</style>
