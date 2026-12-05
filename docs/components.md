---
order: 2
---

# Components

The design system is a set of components written in the shadcn style and rendered at build time, in React, in Vue or in Svelte (see [React, Vue and Svelte](#react-vue-and-svelte)). Only the copy button hydrates. The mobile menu is a native dialog and a few lines of script, see [Performance](./performance.md). A site that keeps the React components can still have its own Vue or Svelte components next to them: see [Use a Vue component](./extend-vue-island.md) and [Use a Svelte component](./extend-svelte-island.md). That is an island in a React site, not a site made with `--framework vue` or `--framework svelte`.

This page is the index of the Components section. In the card index at `/components/` each card shows a miniature of the example of its page, drawn small from the real example: the first example, or the `minimal` variant for `Hero` and `CtaBand`, which has no command. `CommandBox`, `SourceToHtml` and `CatalogFilter` run a script, so their cards keep the icon of the group. Each component below has a page with a live preview that you can show in the other theme, the code that produced it, the command that adds it, a table of its props, each of its variants and its accessibility notes. The preview and the code come from the same file, so they cannot drift apart, and the table is generated from the TypeScript types and the TSDoc of the component.

The related components at the foot of a page are derived from `requires` in `template/registry.json`, in both directions and only for entries that have a page, so nobody writes or maintains that list.

A page whose component is used with others, or has parts that repeat or are optional, also has an Anatomy section before its props, with one block that shows how the parts nest. It is written in the notes of the component, and a test checks that every name in it is a component of the registry or an HTML element, see [Change a component](./extend-component.md#show-how-its-parts-nest).

The main example of a page, the one under Preview, takes the room of the column of "On this page" as well as the text column, and "On this page" starts under it. When its box is 800 px wide or more, which is a window of 1100 px or more with both sidebars shown, it shows the preview on the left and the code on the right, with no tabs. Under that width, for every variant, and for the six pages whose previews are wider than a half (`Hero`, `ItemCard`, `StatRow`, `CommandTable`, `SiteFooter` and `CatalogFilter`), it has the Preview and Code tabs. The theme switch stays on the preview. Without JavaScript the two panels are one after the other at every width.

A long example is collapsed in its code panel, in a tab or in the column: 20 lines show under a fade, with an **Expand code** button, and the copy button still copies the whole file. The collapse is only visual. The text under the fade is in the page and a screen reader reads all of it, and without JavaScript the whole file shows with no button.

The page of a component that has a Vue or a Svelte version ends with a section "In Vue" and a section "In Svelte": the files that `add` writes in a site of that framework, its props and slots, and its source, in a disclosure that opens without JavaScript.

## Foundation

- [Button](./components/button.md), the button of shadcn/ui, and `buttonVariants` for a link.
- [ToneBadge](./components/tone-badge.md), the only place a status color is chosen.
- [Icon](./components/icon.md), a lucide icon or a brand logo.

## Layout

- [SectionHeader](./components/section-header.md), a mono eyebrow, a heading and a lede.
- [Hero](./components/hero.md), a badge, a headline, a lede, a command and actions.
- [CtaBand](./components/cta-band.md), a closing headline with a command and actions.
- [SiteFooter](./components/site-footer.md), the brand, link columns and a legal bar.

## Content

- [ItemCard](./components/item-card.md), a link card and its grid, for catalogs.
- [FeatureGrid](./components/feature-grid.md), an icon, an eyebrow, a title and text.
- [StatRow](./components/stat-row.md), two to five numbers, each with a label and a note.
- [SourceToHtml](./components/source-to-html.md), a Markdown sample with its source, its preview and the HTML it builds.
- [FlowDiagram](./components/flow-diagram.md), steps in a row that stack on small screens.
- [Callout](./components/callout.md), a note, a tip, an important point, a warning or a caution.
- [SideCard](./components/side-card.md), metadata, links and tags beside the text of a detail page.

## Reference and commands

- [ReferenceTable](./components/reference-table.md), names in code with a type, a default, the values allowed and a text.
- [CommandTable](./components/command-table.md), a command and what it does.
- [CommandBox](./components/command-box.md), a copyable shell command.

## Navigation and page

- [Breadcrumbs](./components/breadcrumbs.md), the trail to the current page.
- [CatalogFilter](./components/catalog-filter.md), a text field and tag buttons that narrow the cards of an index page.
- [PageInfo](./components/page-info.md), the edit link and the date of the last change.

## Listed without a page

These entries of the registry have no page, each for a reason. `sitekit list` prints all of them, and `sitekit add <name>` restores any of them. A test fails when an entry of the registry has neither a page nor a place in this list.

### cn

The helper that joins class names with `clsx` and `tailwind-merge`. It draws nothing, so it has nothing to preview. Every component that takes a `className` requires it.

### badge

The `Badge` of shadcn/ui, generated by its CLI. No component of the kit uses it, because [ToneBadge](./components/tone-badge.md) is the way to show a status. Its documentation is [the one of shadcn/ui](https://ui.shadcn.com/docs/components/badge).

### card

The `Card` of shadcn/ui, generated by its CLI. No component of the kit uses it, and [ItemCard](./components/item-card.md) is the card for a catalog. Its documentation is [the one of shadcn/ui](https://ui.shadcn.com/docs/components/card).

### tabs

The `Tabs` of shadcn/ui, generated by its CLI, built on Radix. No component of the kit uses it, and it needs a client directive to work on an Astro page. Its documentation is [the one of shadcn/ui](https://ui.shadcn.com/docs/components/tabs). The Preview and Code tabs of these pages are a few lines of script, not this component.

### tooltip

The `Tooltip` of shadcn/ui, generated by its CLI, built on Radix. No component of the kit uses it, and it needs a client directive to work on an Astro page. Its documentation is [the one of shadcn/ui](https://ui.shadcn.com/docs/components/tooltip).

### separator

The `Separator` of shadcn/ui, generated by its CLI, built on Radix. No component of the kit uses it. Its documentation is [the one of shadcn/ui](https://ui.shadcn.com/docs/components/separator).

### sheet

The `Sheet` of shadcn/ui, generated by its CLI, built on the dialog of Radix. No component of the kit uses it: the mobile menu is a native dialog, see [Performance](./performance.md). Its documentation is [the one of shadcn/ui](https://ui.shadcn.com/docs/components/sheet).

### breadcrumb

The parts of the `Breadcrumb` of shadcn/ui, generated by its CLI. Only [Breadcrumbs](./components/breadcrumbs.md) uses them, and that is the component to use. Its documentation is [the one of shadcn/ui](https://ui.shadcn.com/docs/components/breadcrumb).

### site-header

The sticky header of every page, with the brand, the navigation, the search button, the repository button and the theme switch. The layout renders it once, and its script finds the theme switch and the menu button by attribute in the whole page, so a second copy would fight the first one. The page you are reading shows it at the top.

### mobile-menu

The navigation dialog shown when the complete inline header does not fit, a native `<dialog>` and a few lines of script. The layout renders it after the header, and the button in the header opens it. Its script takes the first dialog of the page, so it cannot be previewed beside the real one. Narrow the page until the menu button appears to try it, see [Navigation](./options-navigation.md#the-header-menu).

### demo-preview

The preview host of [prebuilt examples](./demo-previews.md). It receives validated data from the site pipeline and renders native controls, a sandboxed frame, source disclosures and the API reference.
Use `sitekit upgrade` before restoring it in an older site. Its working example is the [packed consumer recipe](./extend-demo-previews.md), rather than a second fixture in the kit-only component catalog.

## React, Vue and Svelte

`sitekit init` makes a site with React components. `sitekit init --framework vue` makes one with the same components written in Vue 3, and `sitekit init --framework svelte` one with them written in Svelte 5. Astro renders both on the server, with the same props, the same classes and the same HTML as the React ones. A Vue or Svelte site has no `react`, `react-dom`, `radix-ui`, `@astrojs/react` or `lucide-react` in its `package.json` or its build, and its icons come from `@lucide/vue` or `@lucide/svelte`. The tests build a site of each framework from one repository, compare the HTML of every page of the builds, and run the browser specs that read the site against each of them.

A site keeps the framework it was made with, and `add`, `list` and `upgrade` read it from the lock file. The things to know about a Vue or Svelte site:

- Six entries of the registry have no Vue or Svelte version, because no component of the kit uses them: `badge`, `card`, `separator`, `sheet`, `tabs` and `tooltip`, the primitives of shadcn/ui listed above. `sitekit add badge` in such a site writes nothing, says which framework has it and exits with an error, and `sitekit list` leaves them out.
- A component that is an Astro file (`Hero`, `CtaBand`, `CatalogFilter`, `SiteHeader`, `MobileMenu`) is an Astro file in every framework.
- The interactive components, `CommandBox` and the tabs of `SourceToHtml`, are Vue or Svelte islands with the same `client:` directive, so a page loads the framework only when it shows one.
- A Svelte site uses runes and snippets, and its package list has a fourth package next to `svelte`, `@astrojs/svelte` and `@lucide/svelte`: `@lucide/icons`, which holds the same icons as plain data for the build step that draws the copy button and the callout icons, because Node cannot load a `.svelte` file.
- `astro check` types the props of a Vue component and does not type those of a Svelte one: `@astrojs/svelte` gives every `.svelte` import the type `(props: any) => any`. The build and the browser tests of the kit still compare a Svelte site with the React one.
- **The pages of this documentation are built with React and render only React.** The Vue and Svelte versions are shown as source, and the browser tests of a Vue or a Svelte site are the proof that they render. The kit adds no Vue or Svelte package to a site that does not use that framework.

## Rules

- Borders of 1px, never shadows.
- Mono type for names, numbers and commands.
- Tones only through `ToneBadge`.
- Components take data through props. They never import site content.
