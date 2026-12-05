<script lang="ts">
  import { Check, Copy } from "@lucide/svelte";
  import { cn } from "@/infrastructure/cn";
  import { COPIED_MS, copyLabel, copyToClipboard } from "@/presentation/command-box/copy";

  // A copyable shell command. It shows the text without JavaScript and copies once it hydrates, so it needs a `client:`
  // directive where it is used.
  interface Props {
    /**
     * The command, shown and copied as it is.
     */
    command: string;
    /**
     * The accessible name of the copy button. Without it the name is "Copy command: " and the command.
     */
    label?: string;
    /**
     * Classes added to the box.
     */
    className?: string;
  }

  const { command, label, className }: Props = $props();

  let copied = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  // The effect has no dependency, so it runs once and its cleanup runs when the component is removed.
  $effect(() => () => clearTimeout(timer));

  async function copy() {
    // A refused copy shows nothing: the command stays selectable on the page.
    if (!(await copyToClipboard(command))) return;
    copied = true;
    clearTimeout(timer);
    timer = setTimeout(() => (copied = false), COPIED_MS);
  }
</script>

<!-- No space between the elements of the box: Svelte keeps one as a text node, and the React box has none. -->
<div
  class={cn(
    "flex w-full max-w-xl items-center gap-3 rounded-lg border border-border bg-surface/80 py-2 pr-2 pl-4",
    className,
  )}
  ><span aria-hidden="true" class="font-mono text-sm text-brand">$</span
  ><code
    tabindex="0"
    class="min-w-0 flex-1 overflow-x-auto text-left font-mono text-sm whitespace-nowrap text-fg [scrollbar-width:none]"
    >{command}</code
  ><button
    type="button"
    aria-label={copyLabel(command, label)}
    class="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-fg-muted transition-colors hover:bg-surface-3 hover:text-fg-bright"
    onclick={copy}
    >{#if copied}<Check class="size-4 text-brand" aria-hidden="true" />{:else}<Copy class="size-4" aria-hidden="true" />{/if}<span class="sr-only" aria-live="polite">{copied ? "Copied" : ""}</span
    ></button
  ></div
>
