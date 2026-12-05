# AGENTS.md

Context for any AI agent working in this repository.

## What this is

`docs-sitekit`: a CLI and a site template. The CLI scaffolds a documentation site into a repository, checks that it is
safe to publish, and restores components. The template is an Astro site with a design system. MIT, written from scratch.
Do not add code, text or configuration copied from other projects, and do not depend on private packages.

## Layout (Domain-Driven Design, barrel exports)

```text
src/                      the CLI
  domain/                 pure rules: derive a config from a repository, scan for secrets
  application/            use cases (init, check, add, list) and the ports they need
  infrastructure/         adapters: node:fs, git and gh, the packaged template
  presentation/           runCli, and cli.ts, the only file that knows where it is installed
template/                 the site that `init` copies. It has the same four layers inside src/
  src/domain/             config schema, markdown rules (title, description, links), document types
  src/application/        buildDocuments
  src/infrastructure/     reading sources, rendering markdown, loading the site
  src/presentation/       components (ui = shadcn, site = ours) and layouts
  src/pages/              Astro routes, which are entry points of the presentation layer
  design/tokens.json      the only source of colors, radius, fonts and layout
  registry.json           components, their files and what each requires
e2e/                      Playwright against a site generated from the packed tarball
e2e/recipes/              the guides of "Extending your site": one folder each, with the layout of the repository (see scripts/recipes.mjs)
scripts/                  recipes.mjs (applies a recipe to a site), build-recipe-docs.mjs (writes the files of a recipe into its page), build-tokens.mjs, build-docs.mjs (docs/configuration.md from the config schema), build-component-docs.mjs (the props tables of the component pages, from TSDoc), verify-package.mjs
template/src/examples/    the examples of the component pages, one folder per component. Kit documentation only: not in the package, not in a generated site
docs/, examples/          the documentation of this project, built with this kit (docs/components/ holds the notes of each component page)
```

Dependencies point inward. Every layer has an `index.ts`, and other layers import it, not its files. Exceptions, on purpose:
the CLI imports two files of the template infrastructure directly, so the markdown renderer never enters the CLI bundle,
and `src/presentation/cli.ts` is the composition root.

## Naming

File and folder names are lowercase kebab-case, in every folder: `site-header.tsx`, `build-documents.ts`, `use-copy-code.ts`,
`src/presentation/side-card/`. Only the names of exports are CamelCase: components and types in PascalCase, functions and constants in
camelCase, so `site-header.tsx` exports `SiteHeader`. A `.astro` file is a component too, and it is kebab-case as well.
Tests `src/__tests__/<unit>.test.ts`, template tests in `src/__tests__/template/`, specs in `e2e/specs/<topic>.spec.ts`, all kebab-case.

Inside `template/src/`, an import that leaves its folder goes through the `@/` alias, which is `template/src/`, and through the barrel
of the layer: `import { loadSite } from "@/infrastructure"`, not `"../../infrastructure"`. A file of the same folder is `./x`. The CLI in
`src/` imports relatively, because a test loads the CLI and the template in one program, where `@/` could not mean both. A test that
reaches into `template/` imports it by a relative path. The code of a recipe in `e2e/recipes/` is template code and uses `@/`.

## Tests

Three levels, all required for new behavior:

1. **Unit**: pure rules and use cases against an in-memory file system. Tests transpile only (`@swc/jest`); types are checked by `npm run typecheck`.
2. **Integration**: real files in a temporary directory.
3. **End to end**: `npm run test:e2e` packs the tarball, installs it, runs `init` on a throwaway repository, builds the generated site,
   checks the build, then Playwright drives it at 320, 360, 390 and desktop widths.

Rules are tests, not prose: no shadows, no decorative token as text, status colors only in `ToneBadge` and `Callout`, components
never import content, every registry file is real and every package it imports is declared. WCAG contrast is checked on the tokens
and measured in the browser on every route; the meter is itself tested against pages with a known answer.

## Rules learned the hard way

- **A generated site builds with public packages and no secret.** A private registry or a pinned external CLI breaks every job, fork and bot.
- **Commands that write must not guess the target.** `init` writes only into `--dir` and refuses a folder with files. Test it in a
  repository that has its own `src/`.
- **A command line passes `undefined` for options not given.** Never spread options over derived values.
- **Descriptions from markdown are full of traps**: badges, fences, tables, a `#` inside a code block. Cover each with a test.
- **404.html is the not-found page, never a copy of index.html.** `check` fails otherwise.
- **Scrollable regions need `tabindex="0"`**, set in the HTML so it works without JavaScript.
- **Touch targets are 44px on a phone** (24px is the floor). A link inside a sentence is exempt.
- **No layout is trusted until it is measured** at 320px: no horizontal scroll, columns side by side or stacked as intended.
- **`asChild` does not work with Astro children.** In `.astro` files use `buttonVariants` on the element, imported from `ui/button-variants`, not from `ui/button`.
- **An `.astro` file does not import a `.tsx` file unless it renders a component from it.** A helper that returns a string, a class list or data lives in a `.ts` file, so a site with no React can import it (`button-variants.ts`, `cn.ts`). A test checks it. A type-only import is allowed.
- **A file that moves inside the registry is a change of the registry, of `sitekit upgrade` and of `docs/upgrading.md`.** The old path keeps working (`button.tsx` exports `buttonVariants` again), and a test upgrades a site made before.
- **Client directives exist only in `.astro` files.** A component with an interactive island is `.astro`.
- **Astro 7 needs Node 22.23.4 or newer**, and `astro preview` goes to the background without a terminal: the e2e uses its own static
  server that behaves like GitHub Pages (`e2e/serve.mjs`).
- Every key of the config schema needs a `.describe()`: `npm run build:docs` fails without one, and writes `docs/configuration.md`, which a test
  compares with the schema. Run it after changing a key, and do not edit that page by hand.
- **A registry entry has a component page or a reason it has none** (`docs/components.md`), and a page is made of four things that agree: the `example` pointer, the files in `template/src/examples/<name>/`, `docs/components/<name>.md` and its group in `template/sitekit.config.json`. Every prop of a component with a page needs a TSDoc comment, or `npm run build:docs` fails. The example is one `.astro` file that is both rendered and shown as text (`?raw`). The first example is also the miniature in the card of the components index: `miniature` in `catalog.ts` sets the width of its canvas, a variant to draw instead, or `null` for an example that runs a script (the index ships none).
- **Kit-only paths** (`KIT_ONLY_PATHS` in `packaged-template.ts`, and the same paths negated in `files` of `package.json`) never reach the package or a generated site. `verify-package` checks both.
- **A color transition is not a color.** The browser tests wait for `document.getAnimations()` before they measure contrast.
- **A guide of "Extending your site" is a recipe, and a recipe is a test.** A folder in `e2e/recipes/<name>/` with the layout of the repository (`site/...`, `notes/...`). `scripts/recipes.mjs` copies the files, merges `site/sitekit.config.json` into the config (lists are added to, not replaced) and applies a `.diff` with `git apply`, so a change to a file of the kit is a diff and fails when the file moves. `verify-package` (section 5d) applies the recipes to a site made by `init` and runs the commands the page names; `e2e/specs/recipes.spec.ts` drives the built site (group `recipe <name>`); the page `docs/extend-<name>.md` shows the files with `<!-- recipe-file: <name> <path> -->` markers that `npm run build:docs` fills, and says "How it is tested". A recipe adds no package to the site, except the ones it declares: a `packages.json` at the root of the recipe (not under `site/`, never copied) with `{ "dependencies": { "vue": "^3.5.24" } }`, each package in `ALLOWED_PACKAGES` of `scripts/recipes.mjs` (the closed list: `@astrojs/vue`, `vue`, `@astrojs/svelte`, `svelte`) and each with the range it was tested with, never `latest`. `applyRecipe` checks the declaration before it writes a file, then runs `npm install` in the site from the public registry with no token. `manifestVerdict` is the rule `verify-package` applies: the dependencies after are the ones before plus the declared ones, at a version that satisfies the range, and nothing else in `package.json` changed. What does not change is that a generated site depends on no `docs-sitekit` package and on no private registry, and `verify-package` checks it on the site with the recipes applied too. The Tailwind `accent` is the quiet surface of shadcn/ui and `brand` is the accent of the tokens.
- **A recipe that adds a framework has a site of its own.** `vue-island` and `svelte-island` declare an `@astrojs/*` integration, and every one of them changes the line `integrations: [...]` of `astro.config.ts`. A guide shows its diff against the file of the kit, so a diff written against the file another guide left would be false for a reader who follows one guide, and a `git apply` of the second diff on one shared site would fail. So these recipes are listed in `OWN_SITE_RECIPES` of `scripts/recipes.mjs` and are not applied to the shared site: `verify-package` (section 5e) makes a repository for each (`vue-site`, served under `/vue-site/` on the port after the header site), applies the recipe, runs `check`, `npm ci`, `npm run check` (`astro check`) and the build, and the group `recipe <name>` of `e2e/specs/recipes.spec.ts` sets its own `baseURL`. A test keeps the list true: a recipe that declares an `@astrojs/*` package is in it, and the recipes of the shared site have no `astro.config.ts.diff`. A later framework recipe gets one more site, one more port in `e2e/playwright.config.ts` (`vue-site` is on `PORT+5`, `svelte-site` on `PORT+6`, base `/svelte-site/`), one more entry in `OWN_SITES` of `verify-package` and a diff against the pristine file. A Vue or Svelte file is imported with its extension (`./vue-counter.vue`, `./svelte-counter.svelte`): without it Rolldown cannot resolve it, and `astro check` reports TS2307. `astro check` types the import and the props of a Vue island, but it does not read inside a `.vue` file. With `@astrojs/svelte` 9.1.6 it accepts the import of a `.svelte` file and types neither its props nor its inside. A Svelte island is written for Svelte 5: `$props()`, `$state`, and slots as snippets (`{@render note?.()}` for the named slot `note`, `{@render children?.()}` for the default one), never `<slot>`, which Svelte 5 deprecates. The `upgrade` checks of #133 run on every site of `OWN_SITES` (`upgradeChecks` in `verify-package`): `upgrade --dry-run` keeps the three files it edited, an upgrade from an earlier lock leaves them to merge and keeps the packages and the integration, then `check`.
- **Two framework recipes on one site are a combination, not two `applyRecipe` calls.** The diff of `astro.config.ts` of the second recipe is against the file of the kit, so `git apply` fails on the file the first one left (both change `integrations: [...]` and add an import in the same place), `git apply --3way` has no base because the diffs have no `index` line, and `git merge-file` conflicts on the same two places. A combination is listed in `COMBINATIONS` of `scripts/recipes.mjs` with the recipes it is made of (`svelte-and-vue`: `svelte-island`, then `vue-island`) and is a folder `e2e/combinations/<name>/` with the layout of a recipe: one `site/astro.config.ts.diff` that adds the others to the file the first one left, and the page that uses them together. `applyCombination` applies the first recipe as it is, each of the others with its own `astro.config.ts.diff` skipped (`skipDiffs` of `applyRecipe`; a path that is not a diff of the recipe throws), then the folder. The guides do not change, so a reader of one guide still sees a diff against the file of the kit. A test takes the config of the combination apart: without the Vue lines it is the file of the Svelte guide, without the Svelte lines it is the file of the Vue guide, so a recipe that adds a second line to the config makes it fail. `verify-package` (section 5e, "One site with React, Vue and Svelte") builds `three-site` from `svelte-and-vue` with the `upgrade` checks, `check`, `astro check` and the build, `e2e/playwright.config.ts` serves it on `PORT+7` (base `/three-site/`), and the group `three frameworks` of `e2e/specs/recipes.spec.ts` drives its page `three-frameworks`: the three islands in the HTML without JavaScript, each hydrating on its own with nothing in the console, no sideways scroll at 320, 360 and 390 px, AA in both themes, and the runtimes a page loads (found by text: `__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE` for React, `__VUE_SSR_SETTERS__` for Vue, `svelte.dev/e/hydration_mismatch` for Svelte). The home page of the kit has a React island, so the route with no island at all is `docs/getting-started/`. A third framework recipe would need its own diff in a combination for each pair that is worth testing.
- Do not edit `template/src/styles/tokens.css`: change `design/tokens.json` and run `npm run build:tokens`. A generated site has the same command: `template/scripts/build-tokens.mjs` is the function, and `scripts/build-tokens.mjs` adds the preview themes of the kit.
- Credential-shaped test values are built at run time, never written as literals.

## TSDoc

Every export of our own code has a TSDoc comment, enforced in CI by the jsdoc-to-tsdoc action. The shadcn components in
`components/ui` are generated and excluded.

## Releasing

Trusted publishing from a `v*` tag. Tags are immutable, so a tag is pushed only after the package builds and the e2e passes.
The first publication of a new package name is done by hand, then the trusted publisher is configured.
Tags are annotated: `git tag -a vX.Y.Z -m vX.Y.Z`, as the existing ones are, because a plain `git tag` asks for a message here.
The Publish workflow also creates the GitHub Release in the same run, from the CHANGELOG section of the version, after the
package is on npm, so a release is the version bump pull request, then the tag.

## Commits

Plain messages in the imperative. No attribution trailers.
