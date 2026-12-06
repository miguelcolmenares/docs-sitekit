<script module lang="ts">
  /** A titled column of footer links. */
  export interface FooterColumn {
    /** The heading of the column, and the name of its navigation. */
    title: string;
    /**
     * The links. `icon` is a lucide name, `brand:<slug>` or `brand:custom/<name>`, drawn before the label, and `external`
     * opens the link in a new tab.
     */
    links: readonly { label: string; href: string; external?: boolean; icon?: string }[];
  }
</script>

<script lang="ts">
  import { ArrowUpRight, Box } from "@lucide/svelte";
  import type { BrandGlyph } from "@/domain/brands";
  import Icon from "./icon.svelte";

  /** The brand, link columns and a legal line, one grid track per column. */
  interface Props {
    /** The name of the site, in the brand and in the legal line. */
    name: string;
    /** One sentence under the brand. */
    description?: string;
    /** A command shown under the description. */
    command?: string;
    /** The link columns, one grid track each. */
    columns: readonly FooterColumn[];
    /** The custom logos of the site, by icon value (`brand:custom/<name>`). The page passes them in. */
    brands?: Record<string, BrandGlyph>;
    /** The license, after the name in the legal line. */
    license?: string;
    /** Shown after the license, linked when `href` is given. */
    version?: { label: string; href?: string };
    /** A credit at the right of the legal line. */
    credit?: { prefix: string; label: string; href: string };
  }

  const { name, description, command, columns, brands, license, version, credit }: Props =
    $props();

  // One explicit track for the brand and one per column, so columns sit side by side on desktop.
  const tracks = $derived(`minmax(0,2fr) repeat(${Math.max(columns.length, 1)}, minmax(0,1fr))`);
</script>

<!--
  Text that meets an element is written against it: Svelte keeps a space there as a text node, and React has none.
  The brand and the credit are the two places where React has a real space, and it is written there.
-->
<footer class="border-t border-border bg-bg-subtle">
  <div class="mx-auto max-w-site px-5 pt-14 pb-8">
    <div
      class="grid grid-cols-1 gap-10 md:[grid-template-columns:var(--footer-tracks)]"
      style={`--footer-tracks:${tracks}`}
    >
      <div>
        <a href="./" class="inline-flex items-center gap-2 font-semibold text-fg-bright">
          <Box class="size-5 text-brand" aria-hidden="true" /> {name}
        </a>
        {#if description}
          <p class="mt-4 max-w-xs text-sm leading-relaxed text-fg-muted">{description}</p>
        {/if}
        {#if command}
          <code
            class="mt-5 inline-block rounded-md border border-border bg-surface px-3 py-1.5 font-mono text-xs text-fg-muted"
            >{command}</code
          >
        {/if}
      </div>
      {#each columns as column (column.title)}
        <nav aria-label={column.title}>
          <h2 class="mb-4 font-mono text-[11px] tracking-[0.14em] text-fg-dim uppercase">
            {column.title}
          </h2>
          <ul class="space-y-0.5">
            {#each column.links as link (`${link.href}-${link.label}`)}
              <li>
                <a
                  href={link.href}
                  target={link.external ? "_blank" : undefined}
                  rel={link.external ? "noopener noreferrer" : undefined}
                  class="inline-flex min-h-11 items-center gap-1.5 text-sm text-fg-muted transition-colors hover:text-fg-bright md:min-h-8"
                  >{#if link.icon}<Icon
                      name={link.icon}
                      {brands}
                      className="size-4"
                    />{/if}{link.label}{#if link.external}<ArrowUpRight
                      class="size-3.5"
                      aria-hidden="true"
                    />{/if}</a
                >
              </li>
            {/each}
          </ul>
        </nav>
      {/each}
    </div>
    <div
      class="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6 text-xs text-fg-dim"
    >
      <span
        >{name}{license ? ` · ${license} licensed` : ""}{#if version}{" · "}{#if version.href}<a
              href={version.href}
              class="underline underline-offset-2 hover:text-fg-bright">{version.label}</a
            >{:else}{version.label}{/if}{/if}</span
      >
      {#if credit}
        <span
          >{credit.prefix}{" "}<a
            href={credit.href}
            class="text-fg-muted underline underline-offset-2 hover:text-fg-bright"
            >{credit.label}</a
          ></span
        >
      {/if}
    </div>
  </div>
</footer>
