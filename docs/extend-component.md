# Change a component, and keep the change

Add a component with `add`, change it, and see what `add` and `sitekit upgrade` do to the file you changed.

The components are copied into your site by `init`, so they are your files. `add` writes the files of one component, and the lock file `site/.sitekit.json` remembers how each file was when the kit wrote it. That is how the kit can tell a file you changed from a file it can replace.

## Add a component

```bash
npx docs-sitekit add stat-row
```

`add` writes the files of the component, and of the components it needs. A file that is missing is written, so if you deleted `stat-row.tsx` this brings it back. A file you did not change is refreshed with the kit's version, and a file you changed is kept. The [component pages](./components.md) list the files, the props and the command of each component, and `npx docs-sitekit list` prints the names.

## Change it

This change draws the value of each stat in the brand color. It is written as a diff, so you see exactly the line that changes:

<!-- prettier-ignore-start -->
<!-- recipe-file: component site/src/presentation/components/site/stat-row.tsx.diff -->
```diff title="site/src/presentation/components/site/stat-row.tsx"
diff --git a/site/src/presentation/components/site/stat-row.tsx b/site/src/presentation/components/site/stat-row.tsx
--- a/site/src/presentation/components/site/stat-row.tsx
+++ b/site/src/presentation/components/site/stat-row.tsx
@@ -51,3 +51,3 @@ export function StatRow({
           </dt>
-          <dd className="mt-3 font-mono text-3xl font-semibold tracking-tight wrap-anywhere text-fg-bright">
+          <dd className="mt-3 font-mono text-3xl font-semibold tracking-tight wrap-anywhere text-brand">
             {stat.value}
```
<!-- /recipe-file -->
<!-- prettier-ignore-end -->

The color is `text-brand`. In the Tailwind theme of the kit, `accent` is the quiet surface that shadcn/ui uses for a hover, and `brand` is the accent of `design/tokens.json`. A value in `text-accent` is nearly invisible, at 1.15:1 against the surface, and the contrast test fails on it.

The component reads its numbers from props, and the home page passes it the `stats` of the config. This is what the guide adds to the config, so the row has something to show:

<!-- prettier-ignore-start -->
<!-- recipe-file: component site/sitekit.config.json -->
```json title="site/sitekit.config.json"
{
  "stats": [
    { "value": "1.0", "label": "Version", "note": "The latest release" },
    { "value": "22+", "label": "Node", "note": "To build the site" },
    { "value": "MIT", "label": "License" }
  ]
}
```
<!-- /recipe-file -->
<!-- prettier-ignore-end -->

## What `add` does now

`add` sees that the file differs from the one in the lock, and keeps yours:

```text
= src/presentation/components/site/stat-row.tsx (you changed it, kept; use --force to replace)
```

`npx docs-sitekit add stat-row --force` writes the kit's version over yours.

## What `upgrade` does

Commit your change first. With uncommitted changes `sitekit upgrade` is a dry run, so that one `git diff` shows what an upgrade did. Then run it:

```bash
npx docs-sitekit@latest upgrade
```

When the new kit did not change `stat-row.tsx`, the file is kept as it is:

```text
= site/src/presentation/components/site/stat-row.tsx (you changed it, the kit did not, kept)
```

When the new kit changed the same file, `upgrade` does not touch yours. It writes the kit's version next to it as `stat-row.tsx.sitekit-new`, and you merge the two. [Upgrading](./upgrading.md) lists the four cases and shows how to merge.

## Show how its parts nest

The page of a component in the documentation of this project can have an Anatomy block, before the table of props. It answers what the props cannot: which element goes inside which, what is optional and what repeats. It is written by hand in the notes of the component, `docs/components/<name>.md`, because `requires` in the registry lists what a file imports, which is not what an element contains.

````markdown
## Anatomy

```text {2,4}
<CardGrid>
  <ItemCard>            repeats, one for each link
    <ToneBadge />       optional, drawn by the badge prop
  </ItemCard>
</CardGrid>
```
````

- **Add it only where it helps**: a component that is used with others, or that has parts which repeat or are optional. A button or an icon is one element, so it has no block.
- **Use the language `text`**, because the block is not valid Astro or TSX and must not be colored or copied as if it were. The title, the highlighted lines `{2,4}` and the copy button work as in every block, see [Code blocks](./code-blocks.md). Highlight the lines of the component of the page.
- **Name each part as the code does.** A name that starts with a capital must be a component that a file of the registry exports, and any other name must be an HTML element. Write what each part does after the tag, as a short note, and keep the block to at most 12 lines: a longer one belongs in the example.
- **Do not say it twice.** If the notes already say it in a sentence, the block replaces the sentence.

The heading becomes an entry of "On this page", and the layout draws the section before "Props" wherever you write it in the notes. A page without the heading has no section.

## The preview box of the component pages

The component pages of this site show the main example as a box that takes the room of the text column and of the column of "On this page", with the preview on the left and the code on the right when the box is 800 px wide or more. Under that width, for every variant, and at every width for the six pages whose preview needs more than a half (`Hero`, `ItemCard`, `StatRow`, `CommandTable`, `SiteFooter` and `CatalogFilter`), the box has the Preview and Code tabs. The docs menu stays at the top of the page beside the title, and so do the breadcrumbs and the title in the text column. These are the choices behind it.

- **The width comes from the right column.** The text column is 484 to 580 px with both sidebars shown, so two halves would be 290 px, too narrow for a line of code or for most previews. The box takes the column of "On this page" as well as the text column, and the docs menu stays at the top beside the title. A band above the three columns would put the docs menu and "On this page" about 600 px lower than the title, with an empty gap that is worse at 1024 px. Hiding the docs menu by default gives a column of 756 px at most, under the 800 px that two halves need, and it takes a sidebar away from every visitor. The cost of this rule is the place of the table of contents, which is described below.
- **The width, measured on the built site** (the box, then a half, in pixels, `stat-row`):

  | Window | Both shown | "On this page" hidden | Both hidden |
  | ------ | ---------- | --------------------- | ----------- |
  | 1024   | 724, 361   | 724, 361              | 900, 449    |
  | 1120   | 820, 409   | 820, 409              | 996, 497    |
  | 1280   | 820, 409   | 820, 409              | 996, 497    |
  | 1440   | 820, 409   | 820, 409              | 996, 497    |
  | 1536   | 820, 409   | 820, 409              | 996, 497    |

  The box is 820 px because the text column of 580 px, the gap of 40 px and the 200 px of the column of "On this page" add up to it. It is the same when the visitor hides "On this page", because its column keeps 44 px for the button and the text column takes the rest. It is 800 px at a window of 1100 px and 799 px at 1099 px.

- **The breakpoint is 800 px of box, and the box is measured, not the window.** A half of 400 px is the least that holds a line of code that is readable: a line has 67 px of padding, with the room of the copy button, so it shows 40 characters before it scrolls, and the longest line of an example is 59 to 130 characters. It is also round, below the 820 px of the box with both sidebars shown, and over the widest preview that splits, `FlowDiagram`, which needs a stage of 376 px. The value is `SPLIT_MIN_WIDTH` in `split.ts`, in pixels, and the box carries it, so the script after the block and the script of the page read the same number. A `ResizeObserver` follows the box, so a sidebar that is hidden or shown, a window that is resized and a tablet that rotates all change the layout, and a media query on the window could not. The layout is keyed on an attribute the script sets, not on a container query, because the tab roles have to change with the layout and only a script can change them, so there is one rule in one place.
- **Six pages keep their tabs.** The previews of `Hero` (524 px), `ItemCard` (494 px), `StatRow` (446 px), `CommandTable` (436 px), `SiteFooter` (432 px) and `CatalogFilter` (438 px) need a stage wider than a half of the box, which is 409 px by default and 497 px at most. In `Hero`, `CommandTable` and `SiteFooter` the text and the controls would be cut. In `ItemCard`, `StatRow` and `CatalogFilter` a word or a label would cross the edge of its own card, by 1 to 28 px, which a reader sees as clipping as much as a cut. Their entries in `catalog.ts` have `tabsOnly`, with the width that was measured, and a test checks that the reason is true: forced into a half, the preview does clip. The detector of that test flags text and boxes that go past the stage, past an ancestor that clips, or past the content box of the nearest card, and the other 14 previews pass it in their half.
- **The grid change is the smallest one that works.** A page that gives a named slot `wide` to `doc-page.astro` has its children in rows of the grid it already has (a detail page, one with `card` in its frontmatter, does not draw `wide`, so its content goes in the default slot), from `lg`: the docs menu in column 1 over three rows, the head (breadcrumbs, title and description) in column 2 of row 1, the slot in columns 2 and 3 of row 2, the body in column 2 of row 3 and "On this page" in column 3 of row 3. The `article` is `display: contents`, so its children are the items of the grid. The head and the foot are the components `doc-header.astro` and `doc-foot.astro`, so a page without the slot has the same HTML as before (the built pages were compared). Under `lg` the three parts follow one another in one column, as the article did.
- **What it costs.** "On this page" and its hide button start under the example, about 560 px lower on a component page, because the example takes its column. A template file changed (`doc-page.astro`) and two were added, so a site that edited `doc-page.astro` merges the kit's version on upgrade. The example cannot be wider than 820 px with both sidebars shown, so the halves are 409 px and a code line scrolls often.
- **The preview is on the left and the code on the right.** The panels are in the DOM in that order and are shown in that order, with no `order` in the style, so the Tab key and the eye agree, and the order is the same as on a phone. Putting the code on the left would have made the focus go from the right to the left.
- **There are no tab roles while both panels show.** The tab list is hidden and `role="tablist"`, `role="tab"` and `role="tabpanel"` are taken off, and the panels become two `group` elements with their names. The tab that was open and the theme of the preview are kept for the way back.
- **The two columns share one height.** The code is bounded by the collapse of the code panel (20 lines and a peek, see [Components](./components.md)), so a long file does not stretch the preview until the visitor opens it. When the preview is taller, the code column goes on to the bottom of the box in the color of the code. When the code is taller, the stage of the preview stretches and its content stays at the top.

The unit tests of `split.ts` and the integration tests of the files that make the box check the rule of what shows, the one width, the order, the grid of the slot and that the style has no color of its own. The group `side by side in the room of the right column` of `e2e/specs/components.spec.ts` checks that the docs menu is beside the title and "On this page" under the example at five widths, resizes the window across 1100 px and hides and shows the sidebars with their buttons while it checks the roles, the panels, the tab and the theme both ways, the order of the keyboard, the tabs of the variants, the collapse in the column, axe and the contrast meter, and every page checks that its preview fits its half without clipping, or that the reason for its tabs is true.

## The miniature in the card of the components index

This applies to the documentation site of this project, where each component has a page. The card of a page in the components index at `/components/` shows a miniature of the example of that page: the real example, drawn small inside the tile of the card, so it cannot drift from the page. **Unless the page sets `miniature.example`, the first example of a component, `template/src/examples/<name>/example.astro`, is the one shown in its card.**

Each page in `template/src/examples/catalog.ts` has a `miniature` that says how. `{ width: 480 }` is the side in pixels of the square canvas the example is laid out in before it is scaled to the tile, between 120 and 640. A wide example (a hero) needs a wide canvas to keep its shape, and a small one (a badge) a narrow canvas so it is not a speck. Choose the width by looking at the card at 390 px and on a desktop. `{ width: 480, example: "minimal" }` draws a variant instead of the first example, and `null` keeps the icon of the group.

A miniature is decoration, and the index ships no script for it, so an example that hydrates cannot be drawn. A component whose example uses a `client:` directive, or draws a component that runs a script, either has a variant that does not (the `minimal` variants of `Hero` and `CtaBand` leave out the command) or gets `null`. A test checks both. The example also must not have an `id`, because twenty examples share one page.

## How it is tested

- `scripts/verify-package.mjs` (section 5d, `component`) deletes `stat-row.tsx`, runs `add stat-row` and checks that the kit's file is back. It applies the diff, runs `add` again and checks the message above and that the file is as you changed it. It commits, runs the real `sitekit upgrade` and checks the line above, `0 replaced, 0 added, 1 kept, 0 to merge`, and that the working tree is clean afterwards.
- The case in which both you and the kit changed the file is covered where the upgrade from the published 0.1.0 is tested, in the same script (section 5b).
- The unit test `anatomy.test.ts` reads the Anatomy block of every page and fails when a block names something that is not a component of the registry or an HTML element, when the component of the page is missing from its block, and when a block is longer than 12 lines.
- The group `recipe component` of `e2e/specs/recipes.spec.ts` builds the site with the change and checks that the values are drawn in the accent color, in the dark and the light theme, with AA contrast, while the labels and the notes keep the look the kit gave them.
