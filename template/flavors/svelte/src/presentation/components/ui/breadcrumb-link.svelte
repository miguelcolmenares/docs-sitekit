<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAnchorAttributes } from "svelte/elements";
  import { cn } from "@/infrastructure/cn";

  // `asChild` of the React part is left out: nothing passes it, and a Radix slot does not take an Astro child. Any
  // attribute, such as `href`, goes to the `<a>`.
  interface Props extends Omit<HTMLAnchorAttributes, "children" | "class"> {
    /**
     * Classes added to the link.
     */
    className?: string;
    /**
     * The text of the link.
     */
    children?: Snippet;
  }

  const { className, children, ...rest }: Props = $props();
</script>

<a data-slot="breadcrumb-link" class={cn("transition-colors hover:text-foreground", className)} {...rest}
  >{@render children?.()}</a
>
