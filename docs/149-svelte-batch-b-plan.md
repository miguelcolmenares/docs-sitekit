<!-- agents-toolkit:planning-doc issue=149 -->

# Plan for #149: Batch B of the markup components in Svelte, with the `button` and `breadcrumb` primitives

Stacked on #148 (`feature/148-svelte-batch-a`, which holds #146, #147 and the Vue flavor up to #137), plus the Vue Batch B of #138 cherry-picked onto this branch. Part of #142. No multi-session trigger applies: one repository, one pull request, no phases.

## What I found before writing code

- Six components and two primitives, as in #138: `FeatureGrid`, `ItemCard` with `CardGrid`, `Callout`, `Breadcrumbs`, `SideCard`, `SiteFooter`, `button` and `breadcrumb`. None has a `client:` directive. The Vue files are the model for the decisions and the React files are the model for the classes.
- `asChild` is left out of `Button` and `BreadcrumbLink`, as in #138: no file of the site passes it, and a Radix slot does not take an Astro child.
- `item-card.tsx` holds two components and `ui/breadcrumb.tsx` holds seven. A `.svelte` file is one component, so `CardGrid` and each breadcrumb part get their own file, and the `.ts` barrels re-export them by name.
- `ItemCard`, `Button` and `BreadcrumbLink` take the other attributes of their element in React. Svelte has no pass-through, so they take them with a rest prop spread on the element (`{...rest}`), typed from `svelte/elements`.
- Values that a component exports (`FeatureItem`, `FooterColumn`, `SideCardRow`, `SideCardLink`, `SIDE_CARD_VISIBLE_ROWS`, `sideCardHasMore`) go in `<script module lang="ts">`.
- `SideCard` needs no script: the page script reads `data-side-card-toggle`.
- Links go through the caller, as in React: the layouts pass `site.href(...)`, so the base path of a site under `/<repo>/` comes from them.
- Whitespace: Svelte keeps a space between a closing tag and the next text as a text node, so tags are written adjacent where text meets an element.

## Steps

1. The `.svelte` files and `.ts` barrels in `template/flavors/svelte/`: eight in `site/` (and `card-grid.svelte`), nine in `ui/`.
2. Registry `flavors.svelte.files`, the `svelte` lists in `catalog.ts`, `npm run build:docs` for `props.svelte.json`.
3. Tests: the Svelte React-only list ends with `badge`, `card`, `separator`, `sheet`, `tabs`, `tooltip`; a parity block for Batch B in Svelte in `flavors.test.ts`; the integration test for the fixture; the status-color rule reads the `.svelte` files.
4. Fixture `e2e/flavors/svelte-batch-b/` (a page with each component twice, and the diff for `breadcrumbs.tsx`), `verify-package` 5g applies it and checks that no page loads Svelte or an icon set, and a "Batch B written in Svelte" section in `flavor-svelte.spec.ts`. The main agent runs the full spec.
5. Build a site with the flavor locally, run `astro check` and compare the pages with the React ones.
6. CHANGELOG, `AGENTS.md`. Lint, format, typecheck, tests, `build:docs`, `check`, `verify-package`.
7. Remove this file.
