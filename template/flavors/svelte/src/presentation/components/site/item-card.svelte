<script lang="ts">
  import { ArrowRight } from "@lucide/svelte";
  import type { HTMLAnchorAttributes } from "svelte/elements";
  import { cn } from "@/infrastructure/cn";
  import type { Tone } from "@/domain";
  import ToneBadge from "./tone-badge.svelte";

  /**
   * A link card for a catalog: an optional badge, a mono title, a description and a hint. Any other attribute of a
   * link, such as a `data-` attribute that a script reads, goes to the link.
   */
  interface Props extends Omit<HTMLAnchorAttributes, "title" | "children" | "class" | "href"> {
    /**
     * Where the card leads. The whole card is the link.
     */
    href: string;
    /**
     * The title, in mono type.
     */
    title: string;
    /**
     * A sentence under the title. An empty text leaves the paragraph out.
     */
    description: string;
    /**
     * The text of a badge over the title.
     */
    badge?: string;
    /**
     * The tone of the badge.
     *
     * @defaultValue "neutral"
     */
    tone?: Tone;
    /**
     * A short text at the foot of the card, before the arrow.
     */
    hint?: string;
    /**
     * Classes added to the link.
     */
    className?: string;
  }

  const {
    href,
    title,
    description,
    badge,
    tone = "neutral",
    hint,
    className,
    ...rest
  }: Props = $props();
</script>

<a
  {...rest}
  {href}
  class={cn(
    "group flex h-full flex-col rounded-lg border border-border bg-surface p-5 transition-colors duration-200 hover:border-border-hover hover:bg-surface-2",
    className,
  )}
>
  {#if badge}
    <div class="mb-4">
      <ToneBadge {tone} dot>{badge}</ToneBadge>
    </div>
  {/if}
  <h3 class="font-mono text-[15px] font-medium tracking-tight text-fg-bright">{title}</h3>
  {#if description}
    <p class="mt-2 text-sm leading-relaxed text-fg-muted">{description}</p>
  {/if}
  <div
    class="mt-auto flex items-center justify-between gap-3 border-t border-border pt-4 text-xs text-fg-dim"
  >
    <span>{hint}</span>
    <ArrowRight
      class="size-4 shrink-0 transition-transform group-hover:translate-x-0.5"
      aria-hidden="true"
    />
  </div>
</a>
