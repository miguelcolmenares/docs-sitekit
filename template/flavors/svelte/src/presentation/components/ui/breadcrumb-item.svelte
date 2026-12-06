<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLLiAttributes } from "svelte/elements";
  import { cn } from "@/infrastructure/cn";

  interface Props extends Omit<HTMLLiAttributes, "children" | "class"> {
    /**
     * Classes added to the item.
     */
    className?: string;
    /**
     * A link or the current page.
     */
    children?: Snippet;
  }

  const { className, children, ...rest }: Props = $props();
</script>

<li data-slot="breadcrumb-item" class={cn("inline-flex items-center gap-1.5", className)} {...rest}>
  {@render children?.()}
</li>
