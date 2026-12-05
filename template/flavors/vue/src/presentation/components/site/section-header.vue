<script setup lang="ts">
import { cn } from "@/infrastructure/cn";

interface Props {
  /**
   * The heading element. Use "h1" for the heading that names the page.
   *
   * @defaultValue "h2"
   */
  as?: "h1" | "h2";
  /**
   * A short line in mono type over the heading.
   */
  eyebrow?: string;
  /**
   * The heading.
   */
  title: string;
  /**
   * A sentence under the heading.
   */
  lede?: string;
  /**
   * Classes added to the wrapper.
   */
  className?: string;
}

interface Slots {
  /**
   * An action, shown on the right of the text, or under it on a phone.
   */
  default?(): unknown;
}

const { as: heading = "h2", eyebrow, title, lede, className } = defineProps<Props>();
defineSlots<Slots>();
</script>

<template>
  <div :class="cn('mb-10 flex flex-wrap items-end justify-between gap-6', className)">
    <div class="max-w-2xl">
      <p v-if="eyebrow" class="mb-3 font-mono text-xs tracking-[0.14em] text-fg-dim uppercase">
        {{ eyebrow }}
      </p>
      <component
        :is="heading"
        class="text-balance text-[clamp(1.75rem,4vw,2.6rem)] leading-[1.1] font-semibold tracking-[-0.03em] text-fg-bright"
      >
        {{ title }}
      </component>
      <p v-if="lede" class="mt-4 text-pretty text-lg leading-relaxed text-fg-muted">{{ lede }}</p>
    </div>
    <slot />
  </div>
</template>
