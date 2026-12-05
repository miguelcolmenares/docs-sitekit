/**
 * The component pages of the documentation of this project: which registry entry has one, what its variants are
 * called, and which types the table of its props is built from. This folder is not part of a generated site.
 *
 * A page is made of four things that must agree, and tests check that they do:
 * the registry entry (`example` points at the folder), the examples in that folder (`example.astro` and one file for
 * each variant), a document `docs/components/<name>.md` with the notes, and the group in `sitekit.config.json`.
 */

/** A table of props to build: a component, or a type that its props use. */
export interface TableSpec {
  /** The file, relative to the template folder. An `.astro` file is read through its frontmatter. */
  file: string;
  /** The exported component (`kind: "props"`), the `Props` interface of an `.astro` file, or an exported type (`kind: "fields"`). */
  symbol: string;
  kind: "props" | "fields";
}

/** One variant or state of a component, shown as a preview of its own from `<name>/<id>.astro`. */
export interface VariantSpec {
  id: string;
  title: string;
  /** One or two sentences: what changes, and when to use it. */
  text: string;
}

/**
 * How the example of a page is shown in the tile of its card on the index: laid out in a square canvas of `width`
 * pixels, centered, and scaled down to the tile with CSS. Nothing is rendered twice and no file is added, so the
 * miniature cannot drift from the example.
 */
export interface MiniatureSpec {
  /**
   * The side of the square canvas the example is laid out in, in pixels. A wide example (a hero) needs a wide
   * canvas to keep its shape, a small one (a badge) a narrow canvas so it is not a speck. Between
   * `MINIATURE_MIN_WIDTH` and `MINIATURE_MAX_WIDTH`, chosen by looking at the real example at 390 px and on a desktop.
   */
  width: number;
  /**
   * The file of the folder to draw, without `.astro`: a variant, for an example that cannot be drawn as it is.
   *
   * @defaultValue "example"
   */
  example?: string;
}

/** The narrowest canvas of a miniature: below it the scale passes 0.65 on a desktop and the example is bigger than its tile. */
export const MINIATURE_MIN_WIDTH = 120;
/** The widest canvas of a miniature: above it the scale is under 0.09 and the example is a smudge. */
export const MINIATURE_MAX_WIDTH = 640;

/** A component page. */
export interface PageSpec {
  /** The name in `registry.json`, the slug of the document and the folder of the examples. */
  name: string;
  /** The title of the document, as it is written in the component's code. */
  title: string;
  /**
   * The miniature of the card of the index, or `null` when the card keeps its icon. `null` is for a page whose example
   * runs a script, because the index ships none: `command-box` and `source-to-html` hydrate an island, and
   * `catalog-filter` attaches a script that would take over the page. A page whose main example hydrates but has a
   * variant that does not (`hero`, `cta-band`) draws that variant.
   */
  miniature: MiniatureSpec | null;
  variants: readonly VariantSpec[];
  tables: readonly TableSpec[];
  /**
   * Set when the preview of the main example needs a wider stage than a half of the box, so the page keeps the Preview and
   * Code tabs at every width. The text is the reason, with the width that was measured. The box splits from 800 px
   * (`SPLIT_MIN_WIDTH` in `host/split.ts`), and a half is 409 px with both sidebars shown and 497 px at most with the docs menu
   * hidden. The six pages that have it need 432 to 524 px: the text of a preview is cut, or goes past the edge of its own card.
   */
  tabsOnly?: string;
}

const SITE = "src/presentation/components/site";
const props = (file: string, symbol: string): TableSpec => ({ file, symbol, kind: "props" });
const fields = (file: string, symbol: string): TableSpec => ({ file, symbol, kind: "fields" });

/**
 * Every component that has a page, in the order of the index. The entries of `registry.json` that are not here
 * are listed in `docs/components.md` without a page, each with the reason.
 */
export const PAGES: readonly PageSpec[] = [
  {
    name: "button",
    title: "Button",
    miniature: { width: 160 },
    tables: [props("src/presentation/components/ui/button.tsx", "Button")],
    variants: [
      {
        id: "variants",
        title: "Variants",
        text: "Six looks for six jobs: the main action, a quiet one, an outline, a ghost, a destructive action and a link.",
      },
      {
        id: "sizes",
        title: "Sizes",
        text: "Three sizes for text, a smaller one, and four for a button that holds only an icon.",
      },
      {
        id: "as-link",
        title: "As a link",
        text: "In an Astro file the look of a button goes on an anchor with buttonVariants, because asChild does not work with Astro children.",
      },
      {
        id: "disabled",
        title: "Disabled",
        text: "A disabled button is dimmed and takes no pointer events.",
      },
    ],
  },
  {
    name: "tone-badge",
    title: "ToneBadge",
    miniature: { width: 120 },
    tables: [props(`${SITE}/tone-badge.tsx`, "ToneBadge")],
    variants: [
      {
        id: "tones",
        title: "Tones",
        text: "The four tones. A status color is chosen here and nowhere else.",
      },
      {
        id: "dot",
        title: "With a dot",
        text: "A dot before the text, hidden from assistive technology.",
      },
    ],
  },
  {
    name: "icon",
    title: "Icon",
    miniature: { width: 140 },
    tables: [props(`${SITE}/icon.tsx`, "Icon")],
    variants: [
      {
        id: "brand",
        title: "A brand logo",
        text: "brand:<slug> draws one of the logos the kit ships, as an inline SVG in the color of the text.",
      },
      {
        id: "label",
        title: "With a name",
        text: "An icon that stands alone gets a label, and then it has a role and a name.",
      },
      {
        id: "unknown",
        title: "A name that does not exist",
        text: "A name that resolves to nothing draws a plain circle.",
      },
    ],
  },
  {
    name: "section-header",
    title: "SectionHeader",
    miniature: { width: 480 },
    tables: [props(`${SITE}/section-header.tsx`, "SectionHeader")],
    variants: [
      {
        id: "page-heading",
        title: "The heading of the page",
        text: 'as="h1" for the one heading that names the page.',
      },
      {
        id: "with-action",
        title: "With an action",
        text: "Children go on the right, and wrap under the text on a phone.",
      },
    ],
  },
  {
    name: "hero",
    title: "Hero",
    miniature: { width: 640, example: "minimal" },
    tabsOnly:
      "Its preview needs a stage of 524 px, and a half of the box is 409 px with the sidebars shown.",
    tables: [props(`${SITE}/hero.astro`, "Props")],
    variants: [
      {
        id: "minimal",
        title: "Only what is required",
        text: "A headline, a lede and one action. The badge, the command and the second action are optional.",
      },
      {
        id: "compatibility",
        title: "With the compatibility row",
        text: "A row at the bottom of the hero that names the framework the site is built on and the ones its own components can use. A name with an `href` is a link, and a logo is hidden from assistive technology because the name is next to it.",
      },
    ],
  },
  {
    name: "cta-band",
    title: "CtaBand",
    miniature: { width: 480, example: "minimal" },
    tables: [props(`${SITE}/cta-band.astro`, "Props")],
    variants: [
      {
        id: "minimal",
        title: "Only what is required",
        text: "A headline and one action. The text, the command and the second action are optional.",
      },
    ],
  },
  {
    name: "site-footer",
    title: "SiteFooter",
    miniature: { width: 640 },
    tabsOnly:
      "Its preview needs a stage of 432 px, and a half of the box is 409 px with the sidebars shown.",
    tables: [
      props(`${SITE}/site-footer.tsx`, "SiteFooter"),
      fields(`${SITE}/site-footer.tsx`, "FooterColumn"),
    ],
    variants: [
      {
        id: "minimal",
        title: "Without columns",
        text: "The brand and the legal line, for a site with one page.",
      },
    ],
  },
  {
    name: "item-card",
    title: "ItemCard",
    miniature: { width: 480 },
    tabsOnly:
      "Its preview needs a stage of 494 px, and a half of the box is 409 px with the sidebars shown.",
    tables: [
      props(`${SITE}/item-card.tsx`, "ItemCard"),
      props(`${SITE}/item-card.tsx`, "CardGrid"),
    ],
    variants: [
      {
        id: "icon",
        title: "With an icon tile",
        text: "A square tile at the left of the text, with a lucide icon or a brand logo. The description is cut to two lines, so the cards of a row have the same height.",
      },
      {
        id: "badge",
        title: "With a badge",
        text: "A tone badge over the title, to say what kind of page the card leads to.",
      },
      {
        id: "plain",
        title: "Title and description only",
        text: "Without a badge or a hint, the card is a title, a text and an arrow.",
      },
    ],
  },
  {
    name: "feature-grid",
    title: "FeatureGrid",
    miniature: { width: 480 },
    tables: [
      props(`${SITE}/feature-grid.tsx`, "FeatureGrid"),
      fields(`${SITE}/feature-grid.tsx`, "FeatureItem"),
    ],
    variants: [
      {
        id: "brand-icon",
        title: "A brand logo as the icon",
        text: "The icon can be brand:<slug>, as in the home page of a project that names its stack.",
      },
    ],
  },
  {
    name: "stat-row",
    title: "StatRow",
    miniature: { width: 480 },
    tabsOnly:
      "Its preview needs a stage of 446 px, and a half of the box is 409 px with the sidebars shown.",
    tables: [props(`${SITE}/stat-row.tsx`, "StatRow"), fields(`${SITE}/stat-row.tsx`, "StatItem")],
    variants: [
      {
        id: "with-notes",
        title: "With notes",
        text: "A note under the value, for the unit or the period.",
      },
      {
        id: "long-value",
        title: "A long value",
        text: "A value that does not fit wraps inside its card, and the page does not scroll.",
      },
      {
        id: "five",
        title: "Five stats",
        text: "The most a row takes. Fewer than two or more than five fails the build.",
      },
    ],
  },
  {
    name: "source-to-html",
    title: "SourceToHtml",
    miniature: null,
    tables: [
      props(`${SITE}/source-to-html.astro`, "Props"),
      props(`${SITE}/source-to-html-tabs.tsx`, "SourceToHtmlTabs"),
    ],
    variants: [],
  },
  {
    name: "flow-diagram",
    title: "FlowDiagram",
    miniature: { width: 320 },
    tables: [
      props(`${SITE}/flow-diagram.tsx`, "FlowDiagram"),
      fields(`${SITE}/flow-diagram.tsx`, "FlowStep"),
    ],
    variants: [
      {
        id: "with-commands",
        title: "With a command on each step",
        text: "A command in a mono pill under the step.",
      },
    ],
  },
  {
    name: "callout",
    title: "Callout",
    miniature: { width: 480 },
    tables: [props(`${SITE}/callout.tsx`, "Callout")],
    variants: [
      {
        id: "kinds",
        title: "The five kinds",
        text: "Note, tip, important, warning and caution. The same five come from markdown as > [!NOTE] and the others.",
      },
      { id: "title", title: "With a title", text: "A title replaces the name of the kind." },
    ],
  },
  {
    name: "side-card",
    title: "SideCard",
    miniature: { width: 480 },
    tables: [
      props(`${SITE}/side-card.tsx`, "SideCard"),
      fields(`${SITE}/side-card.tsx`, "SideCardRow"),
      fields(`${SITE}/side-card.tsx`, "SideCardLink"),
    ],
    variants: [],
  },
  {
    name: "reference-table",
    title: "ReferenceTable",
    miniature: { width: 640 },
    tables: [
      props(`${SITE}/reference-table.tsx`, "ReferenceTable"),
      fields(`${SITE}/reference-table.tsx`, "ReferenceRow"),
    ],
    variants: [
      {
        id: "long-name",
        title: "A long name",
        text: "A name stays on one line, so the table scrolls inside its region and the page does not.",
      },
    ],
  },
  {
    name: "command-table",
    title: "CommandTable",
    miniature: { width: 560 },
    tabsOnly:
      "Its preview needs a stage of 436 px, and a half of the box is 409 px with the sidebars shown.",
    tables: [
      props(`${SITE}/command-table.tsx`, "CommandTable"),
      fields(`${SITE}/command-table.tsx`, "CommandRow"),
    ],
    variants: [
      {
        id: "with-notes",
        title: "With notes",
        text: "A note after the text, shown from the lg breakpoint up.",
      },
    ],
  },
  {
    name: "command-box",
    title: "CommandBox",
    miniature: null,
    tables: [props(`${SITE}/command-box.tsx`, "CommandBox")],
    variants: [
      {
        id: "label",
        title: "With a label of its own",
        text: "The accessible name of the copy button, when the default one does not fit.",
      },
    ],
  },
  {
    name: "breadcrumbs",
    title: "Breadcrumbs",
    miniature: { width: 200 },
    tables: [props(`${SITE}/breadcrumbs.tsx`, "Breadcrumbs")],
    variants: [
      {
        id: "current-only",
        title: "Only the current page",
        text: "A trail of one item has no link and no separator.",
      },
    ],
  },
  {
    name: "catalog-filter",
    title: "CatalogFilter",
    miniature: null,
    tabsOnly:
      "Its preview needs a stage of 438 px, and a half of the box is 409 px with the sidebars shown.",
    tables: [props(`${SITE}/catalog-filter.astro`, "Props")],
    variants: [],
  },
  {
    name: "page-info",
    title: "PageInfo",
    miniature: { width: 320 },
    tables: [
      props(`${SITE}/page-info.tsx`, "PageInfo"),
      fields(`${SITE}/page-info.tsx`, "PageUpdated"),
    ],
    variants: [
      {
        id: "edit-only",
        title: "Only the edit link",
        text: "Without a date, for a page outside git.",
      },
      {
        id: "date-only",
        title: "Only the date",
        text: "Without an address to edit, for a page that is not on a known host.",
      },
    ],
  },
];

/** The pages by name. */
export const PAGE_BY_NAME: ReadonlyMap<string, PageSpec> = new Map(
  PAGES.map((page) => [page.name, page]),
);
