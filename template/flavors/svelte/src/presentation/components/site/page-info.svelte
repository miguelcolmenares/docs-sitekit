<script module lang="ts">
  /** The day a page last changed: a machine-readable value for `datetime` and the text a reader sees. */
  export interface PageUpdated {
    /** The value of the `datetime` attribute, for example `2026-10-28`. */
    datetime: string;
    /** The date as a reader sees it. */
    text: string;
  }
</script>

<script lang="ts">
  import { Pencil } from "@lucide/svelte";

  /**
   * The line at the foot of a page: a link to edit its source file and the date it last changed.
   * Each part shows only when it is given, and the whole line is left out when neither is.
   * The link is a 44px target, and the date is a `<time>` element.
   */
  interface Props {
    /** The address of the source file on the repository host. Without it the link is left out. */
    editUrl?: string;
    /** The day of the last change. Without it the date is left out. */
    updated?: PageUpdated;
  }

  const { editUrl, updated }: Props = $props();
</script>

<!-- The text sits against the icon and the time against its words: Svelte keeps a space as a text node, React has none. -->
{#if editUrl || updated}
  <div class="mt-12 flex flex-col gap-x-6 sm:flex-row sm:items-center sm:justify-between">
    {#if editUrl}
      <a
        href={editUrl}
        class="inline-flex min-h-11 items-center gap-2 text-sm text-fg-muted underline underline-offset-4 hover:text-fg-bright"
        ><Pencil class="size-3.5" aria-hidden="true" />Edit this page</a
      >
    {:else}
      <span></span>
    {/if}
    {#if updated}
      <p class="min-h-11 content-center text-sm text-fg-muted">
        Last updated <time datetime={updated.datetime}>{updated.text}</time>
      </p>
    {/if}
  </div>
{/if}
