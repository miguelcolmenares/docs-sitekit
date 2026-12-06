<script setup lang="ts">
import { cn } from "@/infrastructure/cn";

interface Props {
  /**
   * Classes added to the item.
   */
  className?: string;
}

interface Slots {
  /**
   * A link or the current page.
   */
  default?(): unknown;
}

const { className } = defineProps<Props>();
defineSlots<Slots>();
</script>

<template>
  <li data-slot="breadcrumb-item" :class="cn('inline-flex items-center gap-1.5', className)">
    <slot />
  </li>
</template>
