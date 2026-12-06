<script setup lang="ts">
import { MoreHorizontal } from "@lucide/vue";
import { cn } from "@/infrastructure/cn";

interface Props {
  /**
   * Classes added to the ellipsis.
   */
  className?: string;
}

const { className } = defineProps<Props>();
</script>

<template>
  <span
    data-slot="breadcrumb-ellipsis"
    role="presentation"
    aria-hidden="true"
    :class="cn('flex size-9 items-center justify-center', className)"
  >
    <MoreHorizontal class="size-4" />
    <span class="sr-only">More</span>
  </span>
</template>
