<script setup lang="ts">
import { cn } from "@/infrastructure/cn";

/** Explicit tracks at each breakpoint, never `auto-fit`, so columns line up and never orphan. */
interface Props {
  /**
   * Set it when the cards have an icon tile. They need more width for the text, so the grid has two columns
   * from `md` and three only from `2xl` (1536 px), not from `lg`: at 1280 px three columns cut the descriptions.
   *
   * @defaultValue false
   */
  tiles?: boolean;
  /** Classes added to the grid. */
  className?: string;
}

interface Slots {
  /** The cards of the grid. */
  default(): unknown;
}

const { tiles = false, className } = defineProps<Props>();
defineSlots<Slots>();
</script>

<template>
  <div
    :class="
      cn(
        'grid grid-cols-1 gap-4',
        tiles ? 'md:grid-cols-2 2xl:grid-cols-3' : 'md:grid-cols-2 lg:grid-cols-3',
        className,
      )
    "
  >
    <slot />
  </div>
</template>
