<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";
  import { cn } from "@/infrastructure/cn";
  import { buttonVariants } from "@/presentation/components/ui/button-variants";
  import type { ButtonVariantProps } from "@/presentation/components/ui/button-variants";

  // `asChild` of the React `Button` is left out. It hands the look to a child element through a Radix slot, and the file's
  // own docs say it does not work with an Astro child, which is where this component is used. Put the look on an anchor
  // with `buttonVariants`, as the `.astro` files of the kit do.
  // The attributes of a `<button>` (`type`, `disabled`, `aria-label`) are the rest of the props, and they go to the element,
  // as in React. `class` is not one of them: the classes come in through `className`.
  interface Props extends Omit<HTMLButtonAttributes, "children" | "class"> {
    /**
     * The look of the button.
     *
     * @defaultValue "default"
     */
    variant?: ButtonVariantProps["variant"];
    /**
     * The size of the button. The `icon` sizes are squares for a button that holds only an icon.
     *
     * @defaultValue "default"
     */
    size?: ButtonVariantProps["size"];
    /**
     * Classes added to the button.
     */
    className?: string;
    /**
     * The content of the button: text, an icon, or both.
     */
    children?: Snippet;
  }

  const { variant = "default", size = "default", className, children, ...rest }: Props = $props();
</script>

<button
  data-slot="button"
  data-variant={variant}
  data-size={size}
  class={cn(buttonVariants({ variant, size, className }))}
  {...rest}
>
  {@render children?.()}
</button>
