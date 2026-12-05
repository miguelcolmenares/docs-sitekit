<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLOlAttributes } from "svelte/elements";
  import { cn } from "@/infrastructure/cn";

  interface Props extends Omit<HTMLOlAttributes, "children" | "class"> {
    /**
     * Classes added to the list.
     */
    className?: string;
    /**
     * The items and the separators of the trail.
     */
    children?: Snippet;
  }

  const { className, children, ...rest }: Props = $props();
</script>

<ol
  data-slot="breadcrumb-list"
  class={cn(
    "flex flex-wrap items-center gap-1.5 text-sm break-words text-muted-foreground sm:gap-2.5",
    className,
  )}
  {...rest}
>
  {@render children?.()}
</ol>
