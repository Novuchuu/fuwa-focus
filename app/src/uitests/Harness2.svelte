<script lang="ts">
  import NoteComposer from '$lib/NoteComposer.svelte';
  import { untrack } from 'svelte';
  let { start }: { start: string } = $props();
  let text = $state(untrack(() => start));
  let media = $state([]);
</script>

<NoteComposer bind:text bind:media label="Note" autofocus />
