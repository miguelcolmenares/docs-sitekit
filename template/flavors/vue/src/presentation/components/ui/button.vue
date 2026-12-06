<script setup lang="ts">
import type { ButtonHTMLAttributes } from "vue";
import { cn } from "@/infrastructure/cn";
import { buttonVariants } from "@/presentation/components/ui/button-variants";
import type { ButtonVariantProps } from "@/presentation/components/ui/button-variants";

// `asChild` of the React `Button` is left out. It hands the look to a child element through a Radix slot, and the file's
// own docs say it does not work with an Astro child, which is where this component is used. Put the look on an anchor
// with `buttonVariants`, as the `.astro` files of the kit do.
// The attributes of a `<button>` (`type`, `disabled`, `aria-label`) fall through to the element, and the `extends` below lets a
// page be type checked against them without making them props. No comment above the interface may contain the name of
// the ignore directive that the `extends` carries: the compiler then reads the whole interface as ignored and drops every prop.
interface Props extends /* @vue-ignore */ ButtonHTMLAttributes {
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
}

interface Slots {
  /**
   * The content of the button: text, an icon, or both.
   */
  default?(): unknown;
}

const { variant = "default", size = "default", className } = defineProps<Props>();
defineSlots<Slots>();
</script>

<template>
  <button
    data-slot="button"
    :data-variant="variant"
    :data-size="size"
    :class="cn(buttonVariants({ variant, size, className }))"
  >
    <slot />
  </button>
</template>
