<script setup lang="ts">
import { cva } from "class-variance-authority";
import { cn } from "@/infrastructure/cn";

type Tone = "neutral" | "brand" | "success" | "warn";

const toneClasses = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] leading-5 whitespace-nowrap",
  {
    variants: {
      tone: {
        neutral: "border-border-strong bg-surface-2 text-fg-muted",
        brand: "border-brand/30 bg-brand/10 text-brand",
        success: "border-success/30 bg-success/10 text-success",
        warn: "border-warn/30 bg-warn/10 text-warn",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

const dotClass: Record<Tone, string> = {
  neutral: "bg-fg-dim",
  brand: "bg-brand",
  success: "bg-success",
  warn: "bg-warn",
};

interface Props {
  /**
   * The color of the badge.
   *
   * @defaultValue "neutral"
   */
  tone?: Tone;
  /**
   * Show a dot before the text. The dot is hidden from assistive technology.
   *
   * @defaultValue false
   */
  dot?: boolean;
  /**
   * Classes added to the badge.
   */
  className?: string;
}

interface Slots {
  /**
   * The text of the badge. It always says the status in words, so the color is not the only cue.
   */
  default(): unknown;
}

const { tone = "neutral", dot = false, className } = defineProps<Props>();
defineSlots<Slots>();
</script>

<template>
  <span :class="cn(toneClasses({ tone }), className)">
    <span v-if="dot" aria-hidden="true" :class="cn('size-1.5 rounded-full', dotClass[tone])" />
    <slot />
  </span>
</template>
