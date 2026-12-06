<script setup lang="ts">
import { ChevronRight } from "@lucide/vue";
import { cn } from "@/infrastructure/cn";

interface Props {
  /**
   * Classes added to the separator.
   */
  className?: string;
}

interface Slots {
  /**
   * What stands between two items. Without it the separator is a chevron.
   */
  default?(): unknown;
}

const { className } = defineProps<Props>();
defineSlots<Slots>();
</script>

<template>
  <li
    data-slot="breadcrumb-separator"
    role="presentation"
    aria-hidden="true"
    :class="cn('[&>svg]:size-3.5', className)"
  >
    <slot><ChevronRight /></slot>
  </li>
</template>
