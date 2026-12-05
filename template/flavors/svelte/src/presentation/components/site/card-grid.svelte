<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "@/infrastructure/cn";

  /** Explicit tracks at each breakpoint, never `auto-fit`, so columns line up and never orphan. */
  interface Props {
    /** Classes added to the grid. */
    className?: string;
    /** The cards of the grid. */
    children: Snippet;
  }

  const { className, children }: Props = $props();
</script>

<div class={cn("grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3", className)}>
  {@render children()}
</div>
