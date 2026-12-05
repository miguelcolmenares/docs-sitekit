<script lang="ts">
  import { Circle, icons } from "@lucide/svelte";
  import { brandGlyph, findBrand, parseIconName } from "@/domain/brands";
  import type { BrandGlyph } from "@/domain/brands";

  const toPascal = (name: string) =>
    name.replace(/(^|-)([a-z0-9])/g, (_, __, char: string) => char.toUpperCase());

  /**
   * What the component takes: an icon name, and optionally a name for the icon, and the logos the author added.
   * `name` is a lucide icon in kebab-case (`shield-check`), a brand that ships (`brand:github`) or a custom
   * logo (`brand:custom/my-logo`). A name that resolves to nothing shows a plain circle.
   */
  interface Props {
    /** A lucide icon in kebab-case, `brand:<slug>` for a logo that ships, or `brand:custom/<name>` for your own. */
    name: string;
    /**
     * Give the icon a name when it stands alone. The icon then has `role="img"` and that name, and a brand
     * logo also carries it as a `<title>`, which a browser shows on hover. Without it the icon is decorative
     * and hidden from assistive technology, because the text next to it already names the brand.
     */
    label?: string;
    /** The custom logos of the site, by icon value. The page passes them in: the component reads no files. */
    brands?: Record<string, BrandGlyph>;
    /**
     * The width and the height of the icon, in pixels.
     *
     * @defaultValue 24
     */
    size?: number;
    /**
     * The color of the icon. A lucide icon strokes with it and a brand logo fills with it. Without it the icon
     * takes the color of the text.
     */
    color?: string;
    /**
     * The width of the stroke of a lucide icon, 2 without it. It means nothing on a brand logo, which is a filled shape.
     */
    strokeWidth?: number;
    /** Keep the stroke at its width whatever the size of the icon. It means nothing on a brand logo. */
    absoluteStrokeWidth?: boolean;
    /** Classes added to the `<svg>`. */
    className?: string;
  }

  const {
    name,
    label,
    brands,
    size = 24,
    color,
    strokeWidth,
    absoluteStrokeWidth,
    className,
  }: Props = $props();

  const accessible = $derived(
    label ? { role: "img", "aria-label": label } : { "aria-hidden": "true" },
  );

  /** The logo to draw, when the name is a brand or a custom logo that exists. */
  const glyph = $derived.by(() => {
    const ref = parseIconName(name);
    if (!ref || ref.kind === "lucide") return undefined;
    if (ref.kind === "brand") {
      const brand = findBrand(ref.slug);
      return brand && brandGlyph(brand);
    }
    return brands?.[name];
  });

  const Lucide = $derived(icons[toPascal(name) as keyof typeof icons] ?? Circle);
</script>

<!-- No space between the title and the paths: Svelte keeps one as a text node, and the React logo has none. -->
{#if glyph}
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox={glyph.viewBox}
    width={size}
    height={size}
    fill={color ?? "currentColor"}
    focusable="false"
    {...accessible}
    class={className}
    >{#if label}<title>{label}</title>{/if}{#each glyph.paths as path, index (index)}<path
        d={path.d}
        fill-rule={path.fillRule}
      />{/each}</svg
  >
{:else}
  <Lucide {size} {...accessible} {color} {strokeWidth} {absoluteStrokeWidth} class={className} />
{/if}
