<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "@/infrastructure/cn";

  interface Props extends Omit<HTMLAttributes<HTMLSpanElement>, "children" | "class"> {
    /**
     * Classes added to the current page.
     */
    className?: string;
    /**
     * The name of the current page. It is not a link.
     */
    children?: Snippet;
  }

  const { className, children, ...rest }: Props = $props();
</script>

<span
  data-slot="breadcrumb-page"
  role="link"
  aria-disabled="true"
  aria-current="page"
  class={cn("font-normal text-foreground", className)}
  {...rest}>{@render children?.()}</span
>
