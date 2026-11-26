<script lang="ts">
  import MdEditor from '$lib/MdEditor.svelte';
  import { untrack } from 'svelte';
  let { start }: { start: string } = $props();
  let text = $state(untrack(() => start));
  let editor = $state<MdEditor>();
  let got: File[] = [];
  export const files = () => got;
  /* The same as NoteComposer's autofocus. */
  let once = false;
  $effect(() => {
    if (!editor || once) return;
    once = true;
    const ed = editor;
    untrack(() => ed.focus());
  });
</script>

<MdEditor bind:this={editor} bind:value={text} label="Note" onfiles={(f) => (got = [...got, ...f])} />
