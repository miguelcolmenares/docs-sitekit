<!-- agents-toolkit:planning-doc issue=138 -->

# Plan for #138: Batch B of the markup components in Vue, with the `button` and `breadcrumb` primitives

Stacked on #137 (`feature/137-vue-batch-a`). Part of #129, task V9. The decisions are in the "Flavors" section of `AGENTS.md`, and this task follows them.

## Lifecycle

Single pull request. None of the three triggers of the multi-session rule applies: one repository, one pull request, no phases.

## What I found before writing code

- Six components and two primitives. None has a `client:` directive: `FeatureGrid`, `ItemCard` (with `CardGrid`), `Callout`, `Breadcrumbs`, `SideCard` and `SiteFooter` render on the server. `SideCard` takes its script from the page (`presentation/side-card/side-card.ts`), which does not change, so it needs no Vue.
- `SideCard` does not import `catalog-filter`, although the registry says it requires it. The registry stays as it is, because `requires` is shared by every flavor.
- The `breadcrumb` primitive is seven parts, and a `.vue` file is one component. Each part is a `.vue` file of its own, in `ui/` (`breadcrumb.vue`, `breadcrumb-list.vue`, and so on), and `breadcrumb.ts` re-exports the seven by name, so `breadcrumbs.vue` and any other file import them from `@/presentation/components/ui/breadcrumb`, the path of the React file.
- `asChild` is used by nobody: `Breadcrumbs` never passes it, and no `.astro` file renders `Button`. The Vue parts leave it out, and the props tables say so.
- `button.vue` takes `buttonVariants` from `ui/button-variants.ts`. `button.ts` re-exports `Button` and `buttonVariants`, as `button.tsx` does.
- Exports besides the component: `FeatureItem`, `FooterColumn`, `CardGrid`, and for `SideCard`, `SideCardRow`, `SideCardLink`, `SIDE_CARD_VISIBLE_ROWS` and `sideCardHasMore`. `CardGrid` is a second component, so it is its own `.vue` file, `card-grid.vue`, and `item-card.ts` re-exports it. The exported values go in a plain `<script lang="ts">` block, as in Batch A.
- `.tsx` files that import one of the components in Vue without an extension reach the `.ts` barrel, which is Vue, inside React. After batch A and the badge, `breadcrumbs.tsx` is the one left (it imports the `breadcrumb` primitive). The fixture names `breadcrumb.tsx` there.
- `Callout` and `ToneBadge` are the only files that choose status colors. The rule test already lists `callout.vue`, and a new test proves that it reads the file by finding the classes in it.

## Steps

1. Write the `.vue` files and their `.ts` barrels in `template/flavors/vue/`: eight components, `card-grid.vue`, and the seven parts of the breadcrumb. Class lists character for character from the React files.
2. Registry: `flavors.vue.files` for the eight entries. `flavor.json` keeps its three packages (it listed `@lucide/vue` twice, which is removed).
3. Props tables: `vue` list in `catalog.ts` for the pages that exist, then `npm run build:docs` for `props.vue.json`.
4. Tests: the React-only list now holds only the six primitives that no file of the site imports. One parity block for each component in `flavors.test.ts`.
5. Fixture: a recipe in `e2e/flavors/vue-batch-b/` with a page that shows each component twice (Vue, then React named with its extension), and a diff for `breadcrumbs.tsx`.
6. `verify-package` applies the fixture and checks its sections. `flavor-vue.spec.ts`: same element tree, same colors and sizes, 320, 360, 390 and desktop, contrast, axe, no JavaScript, no Vue on a page with no island. The main agent runs it.
7. Build `template/` before and after and compare the HTML. Build a site with the whole flavor and compare its HTML with the React one, page by page.
8. CHANGELOG, `AGENTS.md` (only what changes). Lint, format, typecheck, tests, `build:docs`, `check`.
9. Remove this file.
