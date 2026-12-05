import { ArrowRight } from "lucide-react";
import type { BrandGlyph } from "@/domain/brands";
import { cn } from "@/infrastructure/cn";
import { Icon } from "./icon";
import { ToneBadge } from "./tone-badge";
import type { Tone } from "./tone-badge";

/**
 * A link card for a catalog: an optional icon tile, an optional badge, a mono title, a description and a hint.
 * With an `icon` the tile sits at the left of the text and the description is cut to two lines. Any other
 * attribute of a link, such as a `data-` attribute that a script reads, goes to the link.
 */
export function ItemCard({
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
}: Omit<React.ComponentProps<"a">, "children" | "title"> & {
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
}) {
  const cardClass = cn(
    "group rounded-lg border border-border bg-surface p-5 transition-colors duration-200 hover:border-border-hover hover:bg-surface-2",
    className,
  );
  if (icon) {
    return (
      <a {...rest} href={href} className={cn("flex h-full items-start gap-4", cardClass)}>
        <span
          className="flex size-14 shrink-0 items-center justify-center rounded-md border border-border bg-surface-2 text-fg-muted transition-colors duration-200 group-hover:bg-surface md:size-20"
          aria-hidden="true"
        >
          <Icon name={icon} brands={brands} className="size-6 md:size-8" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col self-stretch">
          {badge && (
            <div className="mb-3">
              <ToneBadge tone={tone} dot>
                {badge}
              </ToneBadge>
            </div>
          )}
          <div className="flex items-start justify-between gap-3">
            <h3 className="font-mono text-[15px] font-medium tracking-tight wrap-anywhere text-fg-bright">
              {title}
            </h3>
            {!hint && (
              <ArrowRight
                className="mt-0.5 size-4 shrink-0 text-fg-dim transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            )}
          </div>
          {description && (
            <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-fg-muted">{description}</p>
          )}
          {hint && (
            <div className="mt-auto flex items-center justify-between gap-3 border-t border-border pt-4 text-xs text-fg-dim">
              <span>{hint}</span>
              <ArrowRight
                className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </div>
          )}
        </div>
      </a>
    );
  }
  return (
    <a {...rest} href={href} className={cn("flex h-full flex-col", cardClass)}>
      {badge && (
        <div className="mb-4">
          <ToneBadge tone={tone} dot>
            {badge}
          </ToneBadge>
        </div>
      )}
      <h3 className="font-mono text-[15px] font-medium tracking-tight text-fg-bright">{title}</h3>
      {description && <p className="mt-2 text-sm leading-relaxed text-fg-muted">{description}</p>}
      <div className="mt-auto flex items-center justify-between gap-3 border-t border-border pt-4 text-xs text-fg-dim">
        <span>{hint}</span>
        <ArrowRight
          className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5"
          aria-hidden="true"
        />
      </div>
    </a>
  );
}

/** Explicit tracks at each breakpoint, never `auto-fit`, so columns line up and never orphan. */
export function CardGrid({
  children,
  tiles = false,
  className,
}: {
  /** The cards of the grid. */
  children: React.ReactNode;
  /**
   * Set it when the cards have an icon tile. They need more width for the text, so the grid has two columns
   * from `md` and three only from `2xl` (1536 px), not from `lg`: at 1280 px three columns cut the descriptions.
   *
   * @defaultValue false
   */
  tiles?: boolean;
  /** Classes added to the grid. */
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-1 gap-4",
        tiles ? "md:grid-cols-2 2xl:grid-cols-3" : "md:grid-cols-2 lg:grid-cols-3",
        className,
      )}
    >
      {children}
    </div>
  );
}
