<script lang="ts">
  import { ArrowRight } from "@lucide/svelte";
  import type { HTMLAnchorAttributes } from "svelte/elements";
  import type { BrandGlyph } from "@/domain/brands";
  import { cn } from "@/infrastructure/cn";
  import type { Tone } from "@/domain";
  import Icon from "./icon.svelte";
  import ToneBadge from "./tone-badge.svelte";

  /**
   * A link card for a catalog: an optional icon tile, an optional badge, a mono title, a description and a hint.
   * With an `icon` the tile sits at the left of the text and the description is cut to two lines. Any other
   * attribute of a link, such as a `data-` attribute that a script reads, goes to the link.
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
     * An icon for the tile at the left of the text: a lucide icon in kebab-case, `brand:<slug>` or `brand:custom/<name>`.
     * It is decoration, so it is hidden from assistive technology. With an icon, the description is cut to two
     * lines on screen (the whole text stays in the page), and without a `hint` the card has no foot row, only the arrow
     * at the end of the title.
     */
    icon?: string;
    /**
     * The custom logos of the site, by icon value, for an `icon` such as `brand:custom/my-logo`. The page passes
     * them in: the component reads no files.
     */
    brands?: Record<string, BrandGlyph>;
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
    icon,
    brands,
    className,
    ...rest
  }: Props = $props();

  const cardClass = $derived(
    cn(
      "group rounded-lg border border-border bg-surface p-5 transition-colors duration-200 hover:border-border-hover hover:bg-surface-2",
      className,
    ),
  );
</script>

{#if icon}
  <a {...rest} {href} class={cn("flex h-full items-start gap-4", cardClass)}>
    <span
      class="flex size-14 shrink-0 items-center justify-center rounded-md border border-border bg-surface-2 text-fg-muted transition-colors duration-200 group-hover:bg-surface md:size-20"
      aria-hidden="true"
    >
      <Icon name={icon} {brands} className="size-6 md:size-8" />
    </span>
    <div class="flex min-w-0 flex-1 flex-col self-stretch">
      {#if badge}
        <div class="mb-3">
          <ToneBadge {tone} dot>{badge}</ToneBadge>
        </div>
      {/if}
      <div class="flex items-start justify-between gap-3">
        <h3 class="font-mono text-[15px] font-medium tracking-tight wrap-anywhere text-fg-bright">{title}</h3>
        {#if !hint}
          <ArrowRight
            class="mt-0.5 size-4 shrink-0 text-fg-dim transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        {/if}
      </div>
      {#if description}
        <p class="mt-2 line-clamp-2 text-sm leading-relaxed text-fg-muted">{description}</p>
      {/if}
      {#if hint}
        <div class="mt-auto flex items-center justify-between gap-3 border-t border-border pt-4 text-xs text-fg-dim">
          <span>{hint}</span>
          <ArrowRight class="size-4 shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </div>
      {/if}
    </div>
  </a>
{:else}
  <a {...rest} {href} class={cn("flex h-full flex-col", cardClass)}>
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
{/if}
