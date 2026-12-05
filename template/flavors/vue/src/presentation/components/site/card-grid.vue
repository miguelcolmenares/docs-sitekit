<script setup lang="ts">
import { cn } from "@/infrastructure/cn";

/** Explicit tracks at each breakpoint, never `auto-fit`, so columns line up and never orphan. */
interface Props {
  /** Classes added to the grid. */
  className?: string;
}

interface Slots {
  /** The cards of the grid. */
  default(): unknown;
}

const { className } = defineProps<Props>();
defineSlots<Slots>();
</script>

<template>
  <div :class="cn('grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3', className)">
    <slot />
  </div>
</template>
