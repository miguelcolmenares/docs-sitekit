<script setup lang="ts">
import { cn } from "@/infrastructure/cn";

interface Props {
  /**
   * Classes added to the list.
   */
  className?: string;
}

interface Slots {
  /**
   * The items and the separators of the trail.
   */
  default?(): unknown;
}

const { className } = defineProps<Props>();
defineSlots<Slots>();
</script>

<template>
  <ol
    data-slot="breadcrumb-list"
    :class="
      cn(
        'flex flex-wrap items-center gap-1.5 text-sm break-words text-muted-foreground sm:gap-2.5',
        className,
      )
    "
  >
    <slot />
  </ol>
</template>
