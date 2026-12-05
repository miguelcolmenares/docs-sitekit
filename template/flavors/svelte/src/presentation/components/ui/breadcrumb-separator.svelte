<script lang="ts">
  import { ChevronRight } from "@lucide/svelte";
  import type { Snippet } from "svelte";
  import type { HTMLLiAttributes } from "svelte/elements";
  import { cn } from "@/infrastructure/cn";

  interface Props extends Omit<HTMLLiAttributes, "children" | "class"> {
    /**
     * Classes added to the separator.
     */
    className?: string;
    /**
     * What stands between two items. Without it the separator is a chevron.
     */
    children?: Snippet;
  }

  const { className, children, ...rest }: Props = $props();
</script>

<li
  data-slot="breadcrumb-separator"
  role="presentation"
  aria-hidden="true"
  class={cn("[&>svg]:size-3.5", className)}
  {...rest}
>
  {#if children}{@render children()}{:else}<ChevronRight />{/if}
</li>
