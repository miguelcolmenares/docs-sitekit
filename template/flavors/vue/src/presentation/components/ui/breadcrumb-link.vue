<script setup lang="ts">
import type { AnchorHTMLAttributes } from "vue";
import { cn } from "@/infrastructure/cn";

// `asChild` of the React part is left out: nothing passes it, and a Radix slot does not take an Astro child. Any
// attribute, such as `href`, goes to the `<a>`.
interface Props extends /* @vue-ignore */ AnchorHTMLAttributes {
  /**
   * Classes added to the link.
   */
  className?: string;
}

interface Slots {
  /**
   * The text of the link.
   */
  default?(): unknown;
}

const { className } = defineProps<Props>();
defineSlots<Slots>();
</script>

<template>
  <a data-slot="breadcrumb-link" :class="cn('transition-colors hover:text-foreground', className)">
    <slot />
  </a>
</template>
