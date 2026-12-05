<script setup lang="ts">
import { ref } from "vue";

const props = withDefaults(
  defineProps<{
    /** The text of the button. */
    label: string;
    /** The count the island starts at. */
    start?: number;
  }>(),
  { start: 0 },
);

const count = ref(props.start);
</script>

<template>
  <div class="flex flex-col gap-4 rounded-lg border border-border bg-surface p-5" data-vue-counter>
    <p class="text-fg-muted" data-vue-note><slot name="note" /></p>
    <div class="flex flex-wrap items-center gap-4">
      <button
        type="button"
        class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-border-strong bg-surface-2 px-4 text-sm font-medium text-fg-bright transition-colors hover:bg-surface-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        data-vue-button
        @click="count++"
      >
        {{ props.label }}
      </button>
      <output class="font-mono text-sm text-fg" data-vue-count>Count: {{ count }}</output>
    </div>
  </div>
</template>
