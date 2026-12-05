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
template/flavors/<name>/  the components of the site written in another framework (Vue), as a folder with the layout of a site. `init --framework <name>` copies it over the template, and any other `init` never does. See "Flavors"
e2e/flavors/<name>/       fixtures that a test applies on top of a flavor, in the layout of a recipe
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
- **A registry entry has a component page or a reason it has none** (`docs/components.md`), and a page is made of four things that agree: the `example` pointer, the files in `template/src/examples/<name>/`, `docs/components/<name>.md` and its group in `template/sitekit.config.json`. Every prop of a component with a page needs a TSDoc comment, or `npm run build:docs` fails. The example is one `.astro` file that is both rendered and shown as text (`?raw`).
- **Kit-only paths** (`KIT_ONLY_PATHS` in `packaged-template.ts`, and the same paths negated in `files` of `package.json`) never reach the package or a generated site. `verify-package` checks both.
- **A color transition is not a color.** The browser tests wait for `document.getAnimations()` before they measure contrast.
- **A guide of "Extending your site" is a recipe, and a recipe is a test.** A folder in `e2e/recipes/<name>/` with the layout of the repository (`site/...`, `notes/...`). `scripts/recipes.mjs` copies the files, merges `site/sitekit.config.json` into the config (lists are added to, not replaced) and applies a `.diff` with `git apply`, so a change to a file of the kit is a diff and fails when the file moves. `verify-package` (section 5d) applies the recipes to a site made by `init` and runs the commands the page names; `e2e/specs/recipes.spec.ts` drives the built site (group `recipe <name>`); the page `docs/extend-<name>.md` shows the files with `<!-- recipe-file: <name> <path> -->` markers that `npm run build:docs` fills, and says "How it is tested". A recipe adds no package to the site. The Tailwind `accent` is the quiet surface of shadcn/ui and `brand` is the accent of the tokens.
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

## Flavors

A flavor is the 16 components of `presentation/components/site/` written in another framework, with the same props, the same classes and the same HTML. Vue is the first (plan #129), and Svelte follows the same shape (#142). `init --framework vue` exists since #139, and `add`, `list` and `upgrade` do not follow a flavor until #140, so public text does not say "a site made with Vue" until the documentation of #141 and a release. ToneBadge was carried through everything first (#135) so that these decisions are settled on 64 lines and not on 16 components. Each one is stated once, with the reason and what was rejected.

**Where a flavor lives and how a layout reaches it.**

- A flavor is `template/flavors/<name>/`, a folder with the layout of a site. `flavor.json` names it, lists the files of the template that `init` leaves out (`omit`, globs) and the files it swaps (`swapped`). Every other file is copied over the site's: `init` does it (`src/application/flavors.ts`, `filesFor`), and `scripts/flavors.mjs` does it for the fixtures. `flavors` is in `NEVER_COPIED`, so a plain `init` leaves it out and a site with no flavor is the one it has always been. It is in the package, because `template` is.
- The layouts keep importing `{ ToneBadge } from "@/presentation/components/site/tone-badge"`, with no extension, for every flavor. A `.vue` file has only a default export, so each Vue component has a `.ts` of the same name that re-exports it by name (`tone-badge.ts`), and that file is what the path reaches. Vite and TypeScript resolve a `.ts` with no setting, so a flavor sets no `resolve.extensions`. A `.vue` file imports another `.vue` file with its extension, which is what Vue tooling resolves.
- Rejected: **`resolve.extensions` alone**, the proposal of #135. It resolves the extension and still fails, because there is no `ToneBadge` in a `.vue` file, and TypeScript does not resolve a path with no extension to `.vue`. **An alias per flavor**: it lives in `astro.config.ts` and in `tsconfig.json`, and it needs one entry per component. **A second template folder**: it copies 17 layouts and 8 pages that drift.
- The flavor replaces `astro.config.ts` with a copy that adds the integration. A test (`flavors.test.ts`) fails when the copy and the template's config differ by anything else. Since #139 the copy has `vue()` and no `react()`.
- Components that do not need a script have no `client:` directive: Astro renders them to HTML at build and the page loads no Vue. An interactive one stays an island in an `.astro` file, as today. `@astrojs/vue` writes its client chunk into `dist/_astro` even when no page loads it (74 KB raw), so `verify-package` checks what a page loads, not what `dist` holds.
- A site that has both flavors exists only for the fixtures (`applyFlavorOverReact`, over a React site): a `.tsx` that needs a component already in Vue names the React file with its extension (`e2e/flavors/vue-tone-badge/item-card.diff`, `e2e/flavors/vue-batch-a/react-files-that-import-icon.diff` and `e2e/flavors/vue-batch-b/react-files-that-import-breadcrumb.diff`). After #138 every component of `components/site/` and the two primitives that a file imports (`button`, `breadcrumb`) are in Vue, so the layouts and pages of a site with the flavor render no React: only the six primitives that no file imports (`badge`, `card`, `separator`, `sheet`, `tabs`, `tooltip`) are React only, out of the scope of #129, and a test lists them. The site that a person gets, with no React, is made by `init --framework vue` (below), and the same specs run against it.

**React.** A flavor does not carry React: a Vue file imports no `react`, `react-dom`, `radix-ui`, `@astrojs/react` or `lucide-react`, and nothing it imports in turn is a `.tsx` file (a test follows the imports, `flavors.test.ts`). That is why #134 moved `buttonVariants` out of `button.tsx`. The manifest of a Vue site has none of those packages (#139), and `verify-package` checks the manifest, the lock and the build of a site made by `init --framework vue`.

**The registry.** One entry per component. `flavors.<name>.files` sits next to `files`: the paths are the ones in the site, and the source is `template/flavors/<name>/<path>`. `description`, `requires` and `example` are shared, because they are the same component. A component with a `.tsx` file and no entry for a flavor is React only in that flavor, and `flavors.test.ts` lists them, so each task shortens the list and the six shadcn primitives stay on it. Nothing reads `flavors` yet: `add`, `list` and `upgrade` use `files` (#140). Rejected: **a registry per flavor**, which repeats the description, `requires` and `example` and drifts.

**The props tables.** A Vue component declares `interface Props` and `defineProps<Props>()`, and `interface Slots` and `defineSlots<Slots>()`, and takes its defaults with a destructuring (`const { tone = "neutral" } = defineProps<Props>()`, Vue 3.5). `scripts/component-props.ts` reads the script block of the `.vue` file with the TypeScript API, as it reads the frontmatter of an `.astro` file, so it adds no package. A slot is a row of type `slot` (`default` is what `children` is in React). The tables go to `template/src/examples/props.vue.json`, next to `props.json`, from the `vue` list of the page in `catalog.ts`. A prop or a slot with no TSDoc fails `npm run build:docs`. Rejected: **declaration files from `vue-tsc`**, which adds a package and a build step and gives the flat `DefineComponent` type, not the comment of each prop. An inline `defineProps<{ ... }>()` is also valid Vue, but a named `Props` is what the reader looks for in `.astro` too.

**The rule tests** read `.vue` files and the folders of the flavors with the same rules as the React files: shadows, `fg-faint` as text, `accent-strong` as text, status colors only in `tone-badge.*` and `callout.*`, no loader or content import, hosts, touch targets (`class` as well as `className`). Every file of a flavor's components is listed in one entry of the registry, every listed file exists, and every package that a flavor file needs is declared by the template or by `flavor.json`.

**The documentation site of the kit** stays React and renders only React. `template/package.json` is the manifest of every generated site, so `vue` cannot go in it, and the examples are `.astro` files that import the component with no extension, so the same example file serves every flavor. A Vue example is shown as source in #141, and the rendered Vue component is proved by the Playwright spec of a site that has the flavor (`e2e/specs/flavor-vue.spec.ts`). Rejected: **a kit-only Astro config with `vue()`**, which needs Vue installed outside the template, and which builds the documentation with a config that no generated site runs.

**Icons.** The package is `@lucide/vue` (`lucide-vue-next` is deprecated). It exports the `icons` map (2177 names in PascalCase, read on 2026-12-04 in 1.87.0) and `Circle`, as `lucide-react` does, so `Icon` is the same function: `icons[toPascal(name)] ?? Circle`, drawn with `<component :is>`. Not `DynamicIcon`, which loads an icon by name in the browser. The package is added to `flavor.json` by the first component that draws an icon, which is `CommandBox` (#136), and only the icons a file uses are imported by name. `Icon` declares `size`, `color`, `strokeWidth` and `absoluteStrokeWidth` itself, because `LucideProps` is React's, and any other attribute falls through to the `<svg>`. Its path data is written differently from `lucide-react` (`0 00-2.4` for `0 0 0-2.4`), so the Playwright spec compares it without spaces. The icon set is imported on the server only. An island imports its icons by name (`CommandBox` takes `Check` and `Copy`), so no page hydrates the set: `verify-package` fails when a script that a page loads carries it.

**What a component exports, and its slots (Batch A, #137).** A component that exports more than itself (`STAT_LIMITS`, `StatItem`, `FlowStep`, `CommandRow`, `ReferenceRow`, `PageUpdated`) declares it in a plain `<script lang="ts">` block before the `<script setup>` block, since `<script setup>` cannot export values, and its `.ts` re-exports it (`export { default as StatRow, STAT_LIMITS }`, `export type { StatItem }`), so a layout imports it from the same path as in React. The table of a type that a component exports is a `fields` table read from the `.vue` file. `children` is the `default` slot. A prop that is `ReactNode` in React and that an `.astro` file can only pass as text is a `string` in Vue (`lede` of `SectionHeader`), and a test lists each such difference. A root `v-if` that is false leaves `<!---->` where React returns `null`, which Astro cannot render at all (`PageInfo` with neither part): the spec compares elements, not comments.

**Batch B and the primitives (#138).** `item-card.tsx` holds two components, and a `.vue` file is one, so `CardGrid` is `card-grid.vue` and `item-card.ts` re-exports both (`export { default as ItemCard }`, `export { default as CardGrid }`). `ui/breadcrumb.tsx` holds seven, so each part is a `.vue` file in `ui/` (`breadcrumb.vue`, `breadcrumb-list.vue`, and so on) and `ui/breadcrumb.ts` re-exports the seven, so `breadcrumbs.vue` imports them from the path of the React file. `button.ts` re-exports `Button` and `buttonVariants` from `button-variants.ts`, which a Vue file imports and which has no React in it. **`asChild` is left out** of `Button` and of `BreadcrumbLink`: no file of the site passes it (a test searches), and a Radix slot does not take an Astro child, which is what `button.tsx` already says. A component that is a link or a button takes the other attributes of its element (`href`, `disabled`, `type`, `data-` attributes) as they fall through to the root, and its `Props` extends the DOM type with `/* @vue-ignore */` (`interface Props extends /* @vue-ignore */ ButtonHTMLAttributes`), so a page is type checked against them and they are not props. No comment above such an interface may name `@vue-ignore`: the compiler then drops every prop. A value that React writes as `data-side-card="true"` (a bare boolean `data-` attribute) is written the same in Vue, so the HTML is the same, and a `style` that sets a custom property is a string, since Vue writes an object as `--footer-tracks:x;` with a trailing semicolon. React puts a comment between two text nodes of `{a} · {b}` and Vue writes one text node, so the spec joins the text that has no element between it. `SideCard` needs no Vue script: the page script (`side-card/side-card.ts`) is unchanged and reads `data-side-card-toggle`. `ItemCard` takes `href` as it is, the layout passes `site.href(...)` or the document route, so the base path comes from the caller, as in React. The status colors are chosen in `tone-badge.vue` and `callout.vue` only, and a test of `design-rules.test.ts` fails if the rule stops reading them.

**`class` and `className`.** A Vue component declares `className` as a prop and merges it with `cn`, as the React one does, because the `.astro` layouts are shared and pass `className`. Vue also passes a `class` attribute to the root element by itself, appended with no Tailwind merge, and so any `data-` or `aria-` attribute, which is more than the React component takes. Rejected: **`class` only**, since a layout cannot pass two names, and React takes no `class`.

**Proving a component.** `verify-package` (section 5f) applies the flavor to a site made by `init`, installs, runs `astro check` (it accepts `.vue` and checks the props), builds, and `e2e/specs/flavor-vue.spec.ts` drives a page that shows the Vue badge and the React badge side by side: same element tree, same computed colors and sizes, 320, 360, 390 and desktop, contrast in both themes, axe, no JavaScript, no request to another host. Vue leaves `<!---->` for a false `v-if` and `<!--[-->` around a slot, so the spec compares elements and text and not comments. A component takes its classes from its own file: a test checks that the Vue file holds the React file's class lists character for character, and no class table is shared between flavors, because a flavor must install without a React file. Svelte (#146) copies this shape: `template/flavors/svelte/`, a `.ts` of the same name, `interface Props` with `$props()`.

**The interactive islands** (`CommandBox`, `SourceToHtmlTabs`, #136). They stay islands in the `.astro` files with the same `client:` directive, and they are the only Vue that a page loads. The rules of each that need no framework are `.ts` files of the flavor (`command-box/copy.ts`, `source-to-html/tabs.ts`), in the registry under `flavors.vue.files`, with unit tests. The React files are not changed, so the rules are written twice until #139, and `island-rules.test.ts` reads the React files for the same numbers and keys. The Vue file writes `data-st-bar="true"` because React does, so the HTML is the same. A production build of Vue prints no hydration warning, so the spec compares the HTML of the server with the page after it hydrates, and a development build is read once by hand.

**`init --framework` (#139).** The flag is `react` (the default) or the name of a flavor that the package ships, and it is checked against the folders of `template/flavors/` before anything is written, a dry run included. Nothing is guessed: `Vue`, `svelte` and an empty value are errors that list the choices. `undefined`, which is what the command line passes for a flag that was not given, is the only way to get React by default, and `--framework react` writes the same files byte for byte (a test compares them with the template). A Vue site is **the template without the files of `omit`, with the flavor's files on top**: a file with the path of one in the template replaces it, and any other is added. `omit` is every `.tsx` file and `components.json`, so a Vue site has no React component and no shadcn config, and the six primitives that no file imports (`badge`, `card`, `separator`, `sheet`, `tabs`, `tooltip`) are not in it. Rejected: **a flavor that adds files only**, which leaves React in the site, and **keeping the React files that nothing imports**, which need `react` and `radix-ui` and so a React manifest.

- **A flavor has its own `package.json` and `package-lock.json`**, and they replace the template's. `flavor.json` no longer lists packages: the manifest is the one source. It is the template's manifest without the React family (and `@types/react`, `@types/react-dom`) and with `vue`, `@astrojs/vue` and `@lucide/vue`, and a test fails when a package of the template that is not React is missing from it, so a shared file never lacks one. Versions are not compared, because Dependabot raises `/template` and `/template/flavors/vue` separately (`.github/dependabot.yml` has an entry for each, and a test requires one for every flavor folder). `tsconfig.json` is the template's without the two JSX settings of React, which a test checks.
- **The lock is made by `node scripts/flavor-lock.mjs <flavor>`** in a temporary folder, from the public registry only: it copies the manifest and the flavor's own lock (or, with `--from-template`, the template's, so every shared package keeps the version that the template was tested with), runs `npm install --package-lock-only --ignore-scripts`, proves it with `npm ci --dry-run`, and writes it back. Run it after any change to the manifest of a flavor and commit the two together. A test fails when the lock does not match the manifest, holds a React package or points anywhere but `registry.npmjs.org`. `npm ci` on the site is run by `verify-package`.
- **Seven files that are not components draw their icons with `lucide-react` or render with `react-dom`**, and a site with no React cannot build with them: `site-header.astro`, `mobile-menu.astro`, `search-dialog.astro`, `hero.astro`, `layouts/doc-page.astro`, `infrastructure/code-blocks.ts` and `infrastructure/callout-icons.ts`. `flavor.json` lists them under `swapped`, and the flavor holds a copy of each. Six are the original with `from "@lucide/vue"` and, in an `.astro` file, `class` in place of `className` on the lucide components, and a test fails when a copy differs from its original by more than that. `callout-icons.ts` is written again: the markdown pipeline needs the SVG of an icon at once (a hook of Shiki cannot wait for a promise, and `renderToString` of Vue returns one), so it calls the icon, a function of `@lucide/vue`, and then the shared `Icon` it returns, inside an app so that its `inject` works, and reads the `svg` node. The HTML is the same as React's (`verify-package` compares every page of both builds). Rejected: **changing the files of the template so that a seam holds the icon import**, which is the better design and changes the React site's files, so `init` with no flag would not give the same files as before. When #140 makes `upgrade` follow a flavor, these seven files are the ones to watch, and `site-header.astro` and `mobile-menu.astro` are also in the managed group of `header-files.ts`.
- **The lock file of the site names the flavor** (`"flavor": "vue"`, after the version). A site made with React has no key, exactly as every site made before, so a missing key always means React. `add` and `upgrade` read it and stop with a clear error for a site that has a flavor (`assertReactSite`), because they would put React files in it, until #140 follows the flavor. The error is thrown before any file is written, and a test checks that nothing changed.
- **`resolve.extensions` is not in the config**, which the issue of #139 still listed: the `.ts` that names each component made it unnecessary (see above), and a test fails when the config has the word.
- **The browser specs run against both flavors.** `verify-package` copies the repository of the main site (history included, for the dates) to `e2e/.build/<flavor>-repo`, runs `init --framework <flavor>`, copies over it the files that are the owner's in the main site (its config, its logo, its page of `ReferenceTable`), and builds. The Playwright project `chromium-<flavor>` runs the list `SPECS_OF_EVERY_FLAVOR` (the specs that read the main site and no other) against it, on its own port: `E2E_PORT` + 9 for Vue (+3 recipes, +4 header, +5 the fixture with both flavors, +6 to +8 are for Svelte). `verify-package` also compares the HTML of every page of both builds, with the hashes, ids, scripts, comments and whitespace between tags taken out and the attributes of each tag sorted, in lowercase and with an empty value written as none (the two renderers differ in exactly that: Astro puts a spread first and Vue last, React writes `dateTime` and `data-x=""` where Vue writes `datetime` and `data-x`), and fails on any other difference. Each flavor is its own list of checks, so one that fails does not hide another, and a step that needs the one before it (`npm ci`, then check and build) skips itself.
