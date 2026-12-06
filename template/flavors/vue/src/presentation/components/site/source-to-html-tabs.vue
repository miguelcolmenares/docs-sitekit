<script setup lang="ts">
import { ref, watchPostEffect } from "vue";
import { cn } from "@/infrastructure/cn";
import { VIEWS, nextView, showPanels } from "@/presentation/source-to-html/tabs";
import type { View } from "@/presentation/source-to-html/tabs";

// The buttons of `SourceToHtml`: one for each sample, and the Preview and HTML tabs. The panels are in the HTML from the
// start, so the page reads without this island. It only chooses: it marks the panels of the chosen sample and view with
// `data-active`, and the style of `SourceToHtml` shows those and hides the rest. It loads when it is visible.
interface Props {
  /**
   * The name of each sample, in the order of the panels. Two to four.
   */
  labels: readonly string[];
  /**
   * The start of the ids of the tabs and the panels. It must be the one that `SourceToHtml` was given.
   *
   * @defaultValue "source-to-html"
   */
  scope?: string;
}

const { labels, scope = "source-to-html" } = defineProps<Props>();

const sample = ref(0);
const view = ref<View>("preview");
const bar = ref<HTMLDivElement | null>(null);
const tabs: Record<View, HTMLButtonElement | null> = { preview: null, html: null };

// Runs after the first render, and again when the sample or the view changes.
watchPostEffect(() => {
  const chosen = sample.value;
  const shown = view.value;
  const root = bar.value?.closest<HTMLElement>("[data-source-to-html]");
  if (root) showPanels(root, chosen, shown);
});

// The arrow keys, Home and End move between the two tabs, as the tabs pattern asks, and the focus follows.
function onKeyDown(event: KeyboardEvent) {
  const target = nextView(event.key, view.value);
  if (target === undefined) return;
  event.preventDefault();
  view.value = target;
  tabs[target]?.focus();
}
</script>

<template>
  <div ref="bar" data-st-bar="true" class="flex flex-wrap items-center justify-between gap-3">
    <div role="group" aria-label="Sample" class="flex flex-wrap gap-2">
      <button
        v-for="(label, index) in labels"
        :key="`${index}-${label}`"
        type="button"
        :aria-pressed="index === sample"
        :class="
          cn(
            'inline-flex min-h-11 items-center rounded-md border px-3 font-mono text-sm transition-colors',
            index === sample
              ? 'border-brand bg-surface-2 text-fg-bright'
              : 'border-border text-fg-muted hover:text-fg-bright',
          )
        "
        @click="sample = index"
      >
        {{ label }}
      </button>
    </div>
    <div
      role="tablist"
      aria-label="View"
      class="inline-flex rounded-md border border-border p-1"
      @keydown="onKeyDown"
    >
      <button
        v-for="item in VIEWS"
        :key="item.id"
        :ref="
          (node) => {
            tabs[item.id] = node as HTMLButtonElement | null;
          }
        "
        type="button"
        role="tab"
        :id="`${scope}-tab-${item.id}`"
        :aria-selected="item.id === view"
        :aria-controls="`${scope}-panel-${sample}-${item.id}`"
        :tabindex="item.id === view ? 0 : -1"
        :class="
          cn(
            'inline-flex min-h-11 items-center rounded-sm px-4 text-sm transition-colors',
            item.id === view ? 'bg-surface-2 text-fg-bright' : 'text-fg-muted hover:text-fg-bright',
          )
        "
        @click="view = item.id"
      >
        {{ item.label }}
      </button>
    </div>
  </div>
</template>
