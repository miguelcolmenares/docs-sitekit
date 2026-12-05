<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    /** The text of the button. */
    label: string;
    /** The count the island starts at. */
    start?: number;
    /** The named slot `note`: content the page puts above the button. */
    note?: Snippet;
    /** The default slot: content the page puts under the button. */
    children?: Snippet;
  }

  let { label, start = 0, note, children }: Props = $props();

  let clicks = $state(0);
  const count = $derived(start + clicks);
</script>

<div class="flex flex-col gap-4 rounded-lg border border-border bg-surface p-5" data-svelte-counter>
  <p class="text-fg-muted" data-svelte-note>{@render note?.()}</p>
  <div class="flex flex-wrap items-center gap-4">
    <button
      type="button"
      class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-border-strong bg-surface-2 px-4 text-sm font-medium text-fg-bright transition-colors hover:bg-surface-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      data-svelte-button
      onclick={() => clicks++}
    >
      {label}
    </button>
    <output class="font-mono text-sm text-fg" data-svelte-count>Count: {count}</output>
  </div>
  <p class="text-sm text-fg-muted" data-svelte-footer>{@render children?.()}</p>
</div>
