<!-- agents-toolkit:planning-doc issue=146 -->

# Plan for #146: ToneBadge in Svelte, end to end

Stacked on #135 (`feature/135-tone-badge-vue`). Part of #142, task S4. Single pull request, no phases, no other repository, so the plan is a temporary file.

## What I expect to check before writing code

- Whether a `.ts` next to a `.svelte` file can re-export it by name (`export { default as ToneBadge } from "./tone-badge.svelte"`), as #135 did for Vue, and whether Vite, `astro check` and a layout with an import that has no extension accept it.
- Whether `astro check` types a `.svelte` file or its props, and whether the site needs `svelte-check`. #143 found that `astro check` does not check the props.
- Which form of children `@astrojs/svelte` 9 passes: #143 found the prop `children` for the default slot, drawn with `{@render children()}`.
- Whether `@lucide/svelte` exports the `icons` map. Not needed for `ToneBadge`, which has no icon, so I only note it in `AGENTS.md`.

## Steps

1. `template/flavors/svelte/`: `flavor.json` (`svelte`, `@astrojs/svelte`), an `astro.config.ts` copy with `svelte()`, `tone-badge.svelte` with `$props()`, `tone-badge.ts`.
2. Registry: `flavors.svelte.files` on `tone-badge`. Catalog: a `svelte` list of tables on the page.
3. `scripts/component-props.ts` reads the script block of a `.svelte` file: a typed `Props` interface, with `Snippet` members as slots. A second generated file, `props.svelte.json`. `build:docs` fails on a prop with no comment.
4. Rule tests and `flavors.test.ts` cover `.svelte` and the Svelte flavor: no React in the import closure, class lists equal to React, same tones, the React-only list.
5. `e2e/flavors/svelte-tone-badge/` fixture, `verify-package` section 5g, `e2e/specs/flavor-svelte.spec.ts` on port PORT+8.
6. Write the Svelte part in the "Flavors" section of `AGENTS.md`, and the CHANGELOG entry.
7. Run lint, format, typecheck, tests, `build:docs`, `check` in `template/`, and the build of the kit's own site before and after (it must be the same). Remove this file.
