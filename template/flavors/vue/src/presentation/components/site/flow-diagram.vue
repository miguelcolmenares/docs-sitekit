<script lang="ts">
/** One step of a flow: a phase label, a title, an optional detail and an optional command. */
export interface FlowStep {
  /** The phase, in mono capitals over the step. */
  label: string;
  /** The name of the step. */
  title: string;
  /** A short line under the title. */
  detail?: string;
  /** A command, in a mono pill under the step. */
  command?: string;
}
</script>

<script setup lang="ts">
interface Props {
  /** The steps, in order. */
  steps: readonly FlowStep[];
}

defineProps<Props>();
</script>

<template>
  <ol
    class="grid grid-cols-1 gap-3 rounded-xl border border-border bg-bg-subtle p-4 md:auto-cols-fr md:grid-flow-col md:p-6"
  >
    <li
      v-for="(step, index) in steps"
      :key="`${step.label}-${step.title}`"
      class="relative flex flex-col items-center gap-2 text-center"
    >
      <span class="font-mono text-[10px] tracking-[0.16em] text-brand uppercase">
        {{ step.label }}
      </span>
      <div class="w-full rounded-lg border border-border-strong bg-surface-2 px-3 py-3">
        <div class="font-semibold text-fg-bright">{{ step.title }}</div>
        <div v-if="step.detail" class="text-xs text-fg-dim">{{ step.detail }}</div>
      </div>
      <code
        v-if="step.command"
        class="rounded-full border border-border bg-surface px-2.5 py-0.5 font-mono text-[11px] text-fg-muted"
      >
        {{ step.command }}
      </code>
      <span
        v-if="index < steps.length - 1"
        aria-hidden="true"
        class="absolute top-1/2 -right-3 hidden h-px w-3 bg-border-strong md:block"
      />
    </li>
  </ol>
</template>
