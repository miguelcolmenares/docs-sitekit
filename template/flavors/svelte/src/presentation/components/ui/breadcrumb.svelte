<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  // The root of the trail: a `<nav>` named "breadcrumb". Any attribute, such as an `aria-label` that names it in another
  // language, goes to the `<nav>` and replaces the default one.
  interface Props extends Omit<HTMLAttributes<HTMLElement>, "children" | "class"> {
    /**
     * The list of the trail, a `BreadcrumbList`.
     */
    children?: Snippet;
  }

  const { children, ...rest }: Props = $props();
</script>

<nav aria-label="breadcrumb" data-slot="breadcrumb" {...rest}>{@render children?.()}</nav>
