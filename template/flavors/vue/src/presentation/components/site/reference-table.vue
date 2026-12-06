<script lang="ts">
/** One row of a reference: a name, its type, its default, and what it does. */
export interface ReferenceRow {
  /** The name, written in code: a config key, an option, a flag. */
  name: string;
  /** The type, as a short text. */
  type: string;
  /** The default, or a word such as `required`. Optional, a row without one shows a dash. */
  default?: string;
  /** The values the name accepts. Optional, a row without them shows a dash. */
  allowed?: string;
  /** What the name does. */
  text: string;
}
</script>

<script setup lang="ts">
const HEADINGS = ["Key", "Type", "Default", "Allowed values", "Description"];

/**
 * A table for a reference: a column of code names, a type, a default, the values allowed and a text.
 * The table scrolls sideways inside its own wrapper on a narrow screen, and the wrapper takes the
 * keyboard focus (`tabindex="0"` in the HTML, so it works without JavaScript) with a name for
 * assistive technology, so a keyboard user can scroll it. The first cell of each row is its row header.
 */
interface Props {
  /** What the table lists, for example `Keys of the search group`. It names the scrollable region. */
  label: string;
  /** The rows, in the order shown. */
  rows: readonly ReferenceRow[];
}

defineProps<Props>();
</script>

<template>
  <div
    role="region"
    :aria-label="label"
    tabindex="0"
    class="overflow-x-auto rounded-lg border border-border bg-surface"
  >
    <table class="w-full min-w-[40rem] border-collapse text-left text-sm">
      <caption class="sr-only">
        {{
          label
        }}
      </caption>
      <thead>
        <tr class="border-b border-border">
          <th
            v-for="heading in HEADINGS"
            :key="heading"
            scope="col"
            class="px-4 py-3 font-mono text-xs font-medium tracking-[0.1em] whitespace-nowrap text-fg-muted uppercase"
          >
            {{ heading }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="row in rows"
          :key="row.name"
          class="border-b border-border align-top last:border-b-0"
        >
          <th scope="row" class="px-4 py-3 text-left font-normal">
            <code class="font-mono text-sm whitespace-nowrap text-brand">{{ row.name }}</code>
          </th>
          <td class="px-4 py-3 font-mono text-xs whitespace-nowrap text-fg-muted">
            {{ row.type }}
          </td>
          <td class="px-4 py-3 font-mono text-xs whitespace-nowrap text-fg-muted">
            {{ row.default ?? "-" }}
          </td>
          <td class="px-4 py-3 font-mono text-xs text-fg-muted">{{ row.allowed ?? "-" }}</td>
          <td class="min-w-64 px-4 py-3 text-fg">{{ row.text }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
