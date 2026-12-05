<script lang="ts">
/** One feature: an icon (a lucide name or `brand:<slug>`), an eyebrow, a title and a sentence. */
export interface FeatureItem {
  /** A lucide name in kebab-case, or `brand:<slug>` for a logo. */
  icon: string;
  /** A short line in mono type over the title. */
  eyebrow: string;
  /** The title of the feature. */
  title: string;
  /** One sentence. */
  text: string;
}
</script>

<script setup lang="ts">
import type { BrandGlyph } from "@/domain/brands";
import Icon from "./icon.vue";

/** Features as cards, two columns from the `md` breakpoint. */
interface Props {
  /** The features, in the order shown. */
  features: readonly FeatureItem[];
  /** The custom logos of the site, for `brand:custom/<name>` icons. */
  brands?: Record<string, BrandGlyph>;
}

const { features, brands } = defineProps<Props>();
</script>

<template>
  <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
    <article
      v-for="feature in features"
      :key="`${feature.eyebrow}-${feature.title}`"
      class="rounded-lg border border-border bg-surface p-6"
    >
      <div
        class="mb-5 flex size-9 items-center justify-center rounded-md border border-border-strong bg-surface-2 text-brand"
      >
        <Icon :name="feature.icon" :brands="brands" class-name="size-4.5" />
      </div>
      <p class="mb-2 font-mono text-[11px] tracking-[0.14em] text-brand uppercase">
        {{ feature.eyebrow }}
      </p>
      <h3 class="text-lg font-semibold tracking-tight text-fg-bright">{{ feature.title }}</h3>
      <p class="mt-2 text-sm leading-relaxed text-fg-muted">{{ feature.text }}</p>
    </article>
  </div>
</template>
