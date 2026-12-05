# Plan for #135: ToneBadge in Vue, end to end, and the design decisions in writing

Stacked on #134 (`refactor/134-neutral-button-variants`). Part of #129, task V6.

## What I found before writing code

Tested in a copy of a generated site, with `vue` 3.5.47 and `@astrojs/vue` 7.1.6:

- An `.astro` file cannot do `import { ToneBadge } from ".../tone-badge"` against a `.vue` file, even with
  `resolve.extensions`: a `.vue` file has a default export and no named one. The proposal (a) of the issue is
  incomplete. A `tone-badge.ts` next to the `.vue` file that re-exports it by name fixes both problems (the name, and
  the extension), and needs no `resolve.extensions`.
- `astro check` accepts the `.vue` import and checks the props of the component (a wrong tone is an error).
- `@lucide/vue` 1.87.0 exports the `icons` map (2177 names, PascalCase) and `Circle`, so `Icon` is built as in React.
- A static Vue component ships no JavaScript. Vue leaves `<!---->` for a false `v-if` and `<!--[-->` around a slot.

## Steps

1. Write the Vue ToneBadge in `template/flavors/vue/` (a folder that `init` never copies, and the package ships):
   `tone-badge.vue`, `tone-badge.ts`, `astro.config.ts`, `flavor.json`.
2. `packaged-template.ts`: `flavors` is never copied. Registry: a `flavors.vue.files` key on the entry.
3. Props table from the `.vue` file: `scripts/component-props.ts` reads `Props` of the script block, as it does for
   `.astro`. A second generated file, `props.vue.json`. `build:docs` fails on a prop with no comment.
4. Rule tests cover `.vue`: shadows, decorative tokens, status colors, imports, registry files, no React in the closure.
5. `scripts/flavors.mjs` applies a flavor to a site, the way `recipes.mjs` applies a recipe. Integration test.
6. `verify-package` builds a site with the flavor and a fixture page that shows the Vue and the React badge side by side.
   `e2e/specs/flavor-vue.spec.ts`: same HTML, 320, 360, 390 and desktop, contrast in both themes, without JavaScript.
7. Write the "Flavors" section of `AGENTS.md`: the eight answers. CHANGELOG.
8. Run lint, typecheck, tests, `build:docs`, `check`. Remove this file.
