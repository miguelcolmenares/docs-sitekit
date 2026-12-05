<!-- agents-toolkit:planning-doc issue=148 -->

# Plan for #148: Batch A of the markup components in Svelte

Stacked on #147 (`feature/147-svelte-islands`, which holds #146 and the whole Vue flavor up to #137). Part of #142, task S6. No multi-session trigger applies: one repository, one pull request, no phases.

## What I found before writing code

- Seven components, all rendered on the server, none with a `client:` directive: `Icon`, `SectionHeader`, `StatRow`, `PageInfo`, `FlowDiagram`, `CommandTable`, `ReferenceTable`. They are the ones of #137, so the Vue files are the model for the HTML and the React files are the model for the classes.
- `.tsx` files that import `Icon` with no extension (`site-footer.tsx`, `feature-grid.tsx`) reach the barrel of the flavor inside React, so the fixture names `./icon.tsx` there, as `e2e/flavors/vue-batch-a/` does.
- Six files export more than the component (`STAT_LIMITS`, `StatItem`, `FlowStep`, `CommandRow`, `ReferenceRow`, `PageUpdated`). Svelte 5 declares them in `<script module lang="ts">`, which can export, and the `.ts` barrel re-exports them.
- `SectionHeader` takes `lede` as `ReactNode` and `children`. An `.astro` file passes a string, so `lede` is a `string` and `children` is a `Snippet`, as #143 decided.
- `Icon` in Svelte: `@lucide/svelte` has `export * as icons from './icons/index.js'` (read in 1.88.0 on 2026-12-05), so `Icon` is `icons[toPascal(name)] ?? Circle`, drawn as a dynamic component. It declares `size`, `color`, `strokeWidth` and `absoluteStrokeWidth` itself, because `LucideProps` is React's.
- Whitespace: Svelte keeps a space between elements as a text node, so tags that have none in React are written adjacent.

## Steps

1. The seven `.svelte` files and their `.ts` barrels in `template/flavors/svelte/`. Class lists character for character from the React files.
2. Registry: `flavors.svelte.files` for each. `catalog.ts`: a `svelte` list on the seven pages, then `npm run build:docs` for `props.svelte.json`.
3. Tests: shorten the Svelte React-only list, one parity block for each component in `flavors.test.ts`, and the integration test for the new fixture.
4. Fixture `e2e/flavors/svelte-batch-a/` (a page with each component twice and the diff for the `.tsx` files that import `./icon`), `verify-package` section 5g applies it and checks that no page loads Svelte or an icon set, and `flavor-svelte.spec.ts` compares the two trees. The main agent runs the spec.
5. Build a site with the flavor locally, run `astro check` and compare the pages with the React ones.
6. CHANGELOG, `AGENTS.md` (the icons answer and what Batch A found). Lint, format, typecheck, tests, `build:docs`, `check`.
7. Remove this file.
