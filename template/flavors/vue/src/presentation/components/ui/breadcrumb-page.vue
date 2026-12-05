<script setup lang="ts">
import { cn } from "@/infrastructure/cn";

interface Props {
  /**
   * Classes added to the current page.
   */
  className?: string;
}

interface Slots {
  /**
   * The name of the current page. It is not a link.
   */
  default?(): unknown;
}

const { className } = defineProps<Props>();
defineSlots<Slots>();
</script>

<template>
  <span
    data-slot="breadcrumb-page"
    role="link"
    aria-disabled="true"
    aria-current="page"
    :class="cn('font-normal text-foreground', className)"
  >
    <slot />
  </span>
</template>
