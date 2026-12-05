<!-- agents-toolkit:planning-doc issue=137 -->

# Plan for #137: Batch A of the markup components in Vue

Stacked on #135 (`feature/135-tone-badge-vue`). Part of #129, task V8. The decisions are in the "Flavors" section of `AGENTS.md`, and this task follows them.

## Lifecycle

Single pull request. None of the three triggers of the multi-session rule applies: one repository, one pull request, no phases. A sibling task (#136) runs in parallel from the same base, so the shared files are touched in small, separate places.

## What I found before writing code

- Seven components, all server rendered, none with a `client:` directive: `Icon`, `SectionHeader`, `StatRow`, `PageInfo`, `FlowDiagram`, `CommandTable`, `ReferenceTable`.
- `.tsx` files that import one of them without an extension reach the `.ts` barrel of the flavor, which is Vue, inside React. `site-footer.tsx` and `feature-grid.tsx` import `./icon`. The fixture must name `./icon.tsx` there, as `item-card.diff` does for the badge.
- Four files export more than the component: `StatRow` exports `STAT_LIMITS` and `StatItem`, `FlowDiagram` exports `FlowStep`, `CommandTable` exports `CommandRow`, `ReferenceTable` exports `ReferenceRow`, and `PageInfo` exports `PageUpdated`. A layout imports `ReferenceRow` as a type from the path with no extension. A `.vue` file cannot export from `<script setup>`, so these live in a second, plain `<script lang="ts">` block of the same file, and the barrel re-exports them.
- `SectionHeader` takes `lede` as `ReactNode` and `children`. An `.astro` file can pass only a string to a prop, so `lede` is a string in Vue and `children` is the default slot.
- `Icon` takes `LucideProps`. In Vue it declares `size`, `color`, `strokeWidth`, `absoluteStrokeWidth` and `className`, and any other attribute falls through to the `<svg>`.

## Steps

1. Write the seven `.vue` files and their `.ts` barrels in `template/flavors/vue/`. Class lists character for character from the React files.
2. `flavor.json`: add `@lucide/vue` (the version is read from npm today). Registry: `flavors.vue.files` for the seven entries.
3. Props tables: `vue` list in `catalog.ts` for the seven pages, then `npm run build:docs` for `props.vue.json`.
4. Tests: shorten the React-only list, one parity block for each component in `flavors.test.ts` (class lists, props and slots, exports, the error of `StatRow`).
5. Fixture: a recipe in `e2e/flavors/vue-batch-a/` with a page that shows each component twice (Vue, then React named with its extension), and a diff for the `.tsx` files that import `./icon`.
6. `verify-package` applies the second fixture and checks that no page loads Vue or an icon set. `flavor-vue.spec.ts`: same element tree, same colors and sizes, 320, 360, 390 and desktop, contrast, axe, no JavaScript. The main agent runs it.
7. Build `template/` before and after and compare. CHANGELOG, `AGENTS.md` (only what changes). Lint, format, typecheck, tests, `build:docs`, `check`.
8. Remove this file.
