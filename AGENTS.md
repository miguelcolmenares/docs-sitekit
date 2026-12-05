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
template/flavors/<name>/  the components of the site written in another framework (Vue, Svelte), as a folder with the layout of a site. `init` never copies it. See "Flavors"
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

A flavor is the 16 components of `presentation/components/site/` written in another framework, with the same props, the same classes and the same HTML. Vue is the first (plan #129), and Svelte follows the same shape (#142). **Nothing offers a flavor to a person yet**: `init --framework` is #139, and until it ships, public text does not say "a site made with Vue". ToneBadge was carried through everything first (#135) so that these decisions are settled on 64 lines and not on 16 components. Each one is stated once, with the reason and what was rejected.

**Where a flavor lives and how a layout reaches it.**

- A flavor is `template/flavors/<name>/`, a folder with the layout of a site. `flavor.json` names it and lists the packages it adds. Every other file is copied over the site's (`scripts/flavors.mjs`, the way `scripts/recipes.mjs` applies a recipe). `flavors` is in `NEVER_COPIED`, so `init` leaves it out and a site with no flavor is the one it has always been. It is in the package, because `template` is.
- The layouts keep importing `{ ToneBadge } from "@/presentation/components/site/tone-badge"`, with no extension, for every flavor. A `.vue` file has only a default export, so each Vue component has a `.ts` of the same name that re-exports it by name (`tone-badge.ts`), and that file is what the path reaches. Vite and TypeScript resolve a `.ts` with no setting, so a flavor sets no `resolve.extensions`. A `.vue` file imports another `.vue` file with its extension, which is what Vue tooling resolves.
- Rejected: **`resolve.extensions` alone**, the proposal of #135. It resolves the extension and still fails, because there is no `ToneBadge` in a `.vue` file, and TypeScript does not resolve a path with no extension to `.vue`. **An alias per flavor**: it lives in `astro.config.ts` and in `tsconfig.json`, and it needs one entry per component. **A second template folder**: it copies 17 layouts and 8 pages that drift.
- The flavor replaces `astro.config.ts` with a copy that adds the integration. A test (`flavors.test.ts`) fails when the copy and the template's config differ by anything else.
- Components that do not need a script have no `client:` directive: Astro renders them to HTML at build and the page loads no Vue. An interactive one stays an island in an `.astro` file, as today. `@astrojs/vue` writes its client chunk into `dist/_astro` even when no page loads it (74 KB raw), so `verify-package` checks what a page loads, not what `dist` holds.
- While some components are still React (until #138), a site with the flavor keeps React and the `.tsx` files, and a `.tsx` that needs a component already in Vue names the React file with its extension (`e2e/flavors/vue-tone-badge/item-card.diff`, and `e2e/flavors/vue-batch-a/react-files-that-import-icon.diff` for `site-footer.tsx` and `feature-grid.tsx`). Applying the flavor today is a test, not a feature.

**React.** A flavor does not carry React: a Vue file imports no `react`, `react-dom`, `radix-ui`, `@astrojs/react` or `lucide-react`, and nothing it imports in turn is a `.tsx` file (a test follows the imports, `flavors.test.ts`). That is why #134 moved `buttonVariants` out of `button.tsx`. The manifest of a site with the whole flavor drops those packages when the last React component is ported (#139). Today only the files are checked.

**The registry.** One entry per component. `flavors.<name>.files` sits next to `files`: the paths are the ones in the site, and the source is `template/flavors/<name>/<path>`. `description`, `requires` and `example` are shared, because they are the same component. A component with a `.tsx` file and no entry for a flavor is React only in that flavor, and `flavors.test.ts` lists them, so each task shortens the list and the six shadcn primitives stay on it. Nothing reads `flavors` yet: `add`, `list` and `upgrade` use `files` (#140). Rejected: **a registry per flavor**, which repeats the description, `requires` and `example` and drifts.

**The props tables.** A Vue component declares `interface Props` and `defineProps<Props>()`, and `interface Slots` and `defineSlots<Slots>()`, and takes its defaults with a destructuring (`const { tone = "neutral" } = defineProps<Props>()`, Vue 3.5). `scripts/component-props.ts` reads the script block of the `.vue` file with the TypeScript API, as it reads the frontmatter of an `.astro` file, so it adds no package. A slot is a row of type `slot` (`default` is what `children` is in React). The tables go to `template/src/examples/props.vue.json`, next to `props.json`, from the `vue` list of the page in `catalog.ts`. A prop or a slot with no TSDoc fails `npm run build:docs`. Rejected: **declaration files from `vue-tsc`**, which adds a package and a build step and gives the flat `DefineComponent` type, not the comment of each prop. An inline `defineProps<{ ... }>()` is also valid Vue, but a named `Props` is what the reader looks for in `.astro` too.

**The rule tests** read `.vue` files and the folders of the flavors with the same rules as the React files: shadows, `fg-faint` as text, `accent-strong` as text, status colors only in `tone-badge.*` and `callout.*`, no loader or content import, hosts, touch targets (`class` as well as `className`). Every file of a flavor's components is listed in one entry of the registry, every listed file exists, and every package that a flavor file needs is declared by the template or by `flavor.json`.

**The documentation site of the kit** stays React and renders only React. `template/package.json` is the manifest of every generated site, so `vue` cannot go in it, and the examples are `.astro` files that import the component with no extension, so the same example file serves every flavor. A Vue example is shown as source in #141, and the rendered Vue component is proved by the Playwright spec of a site that has the flavor (`e2e/specs/flavor-vue.spec.ts`). Rejected: **a kit-only Astro config with `vue()`**, which needs Vue installed outside the template, and which builds the documentation with a config that no generated site runs.

**Icons.** The package is `@lucide/vue` (`lucide-vue-next` is deprecated). It exports the `icons` map (2177 names in PascalCase, read on 2026-12-04 in 1.87.0) and `Circle`, as `lucide-react` does, so `Icon` is the same function: `icons[toPascal(name)] ?? Circle`, drawn with `<component :is>`. Not `DynamicIcon`, which loads an icon by name in the browser. The package is added to `flavor.json` by the first component that draws an icon, which is `CommandBox` (#136), and only the icons a file uses are imported by name. `Icon` declares `size`, `color`, `strokeWidth` and `absoluteStrokeWidth` itself, because `LucideProps` is React's, and any other attribute falls through to the `<svg>`. Its path data is written differently from `lucide-react` (`0 00-2.4` for `0 0 0-2.4`), so the Playwright spec compares it without spaces. The icon set is imported on the server only. An island imports its icons by name (`CommandBox` takes `Check` and `Copy`), so no page hydrates the set: `verify-package` fails when a script that a page loads carries it.

**What a component exports, and its slots (Batch A, #137).** A component that exports more than itself (`STAT_LIMITS`, `StatItem`, `FlowStep`, `CommandRow`, `ReferenceRow`, `PageUpdated`) declares it in a plain `<script lang="ts">` block before the `<script setup>` block, since `<script setup>` cannot export values, and its `.ts` re-exports it (`export { default as StatRow, STAT_LIMITS }`, `export type { StatItem }`), so a layout imports it from the same path as in React. The table of a type that a component exports is a `fields` table read from the `.vue` file. `children` is the `default` slot. A prop that is `ReactNode` in React and that an `.astro` file can only pass as text is a `string` in Vue (`lede` of `SectionHeader`), and a test lists each such difference. A root `v-if` that is false leaves `<!---->` where React returns `null`, which Astro cannot render at all (`PageInfo` with neither part): the spec compares elements, not comments.

**`class` and `className`.** A Vue component declares `className` as a prop and merges it with `cn`, as the React one does, because the `.astro` layouts are shared and pass `className`. Vue also passes a `class` attribute to the root element by itself, appended with no Tailwind merge, and so any `data-` or `aria-` attribute, which is more than the React component takes. Rejected: **`class` only**, since a layout cannot pass two names, and React takes no `class`.

**Proving a component.** `verify-package` (section 5f) applies the flavor to a site made by `init`, installs, runs `astro check` (it accepts `.vue` and checks the props), builds, and `e2e/specs/flavor-vue.spec.ts` drives a page that shows the Vue badge and the React badge side by side: same element tree, same computed colors and sizes, 320, 360, 390 and desktop, contrast in both themes, axe, no JavaScript, no request to another host. Vue leaves `<!---->` for a false `v-if` and `<!--[-->` around a slot, so the spec compares elements and text and not comments. A component takes its classes from its own file: a test checks that the Vue file holds the React file's class lists character for character, and no class table is shared between flavors, because a flavor must install without a React file. Svelte (#146) copies this shape, and what it found is in its own part below.

**The interactive islands** (`CommandBox`, `SourceToHtmlTabs`, #136). They stay islands in the `.astro` files with the same `client:` directive, and they are the only Vue that a page loads. The rules of each that need no framework are `.ts` files of the flavor (`command-box/copy.ts`, `source-to-html/tabs.ts`), in the registry under `flavors.vue.files`, with unit tests. The React files are not changed, so the rules are written twice until #139, and `island-rules.test.ts` reads the React files for the same numbers and keys. The Vue file writes `data-st-bar="true"` because React does, so the HTML is the same. A production build of Vue prints no hydration warning, so the spec compares the HTML of the server with the page after it hydrates, and a development build is read once by hand.

**Svelte (#146).** `template/flavors/svelte/` has the same layout as the Vue folder, and ToneBadge was carried through the same steps. The flavor adds `svelte` and `@astrojs/svelte` (`^5.60.2` and `^9.1.6`, the ranges #143 tested and the current ones on 2026-12-05). It replaces `astro.config.ts` with the template's config plus `svelte()`, and the same test (`flavors.test.ts`) fails on any other difference. What is specific to Svelte:

- **The barrel is the same, and it is needed.** `tone-badge.ts` re-exports the default of `tone-badge.svelte` by name, and the layouts keep importing `{ ToneBadge }` with no extension. Tested on 2026-12-05: Vite builds it with no `resolve.extensions`, and `astro check` resolves it. Without the `.ts`, `import { ToneBadge } from ".../tone-badge.svelte"` fails the build with `MISSING_EXPORT`, and a default import of the path with no extension finds the barrel and fails the same way. `.vue` and `.svelte` behave alike here.
- **Runes and snippets, none of the Svelte 4 syntax.** The file is `<script lang="ts">` with `const { tone = "neutral", dot = false, className, children }: Props = $props()`, and it draws the text with `{@render children()}`. A test fails on `export let`, `<slot>`, `$:` and `$$props`. Astro's default slot arrives as the prop `children` (a named slot `x` as the prop `x`), which #143 found, so the layouts that pass content between the tags need no change.
- **`class` and `className`.** Same decision as Vue: `className` is a prop, merged with `cn`. Svelte has no automatic pass-through of `class`, so nothing else reaches the root element, which is the React behavior.
- **The props table.** `scripts/component-props.ts` reads the script block of the `.svelte` file with the TypeScript API, as it does for `.vue`. A prop of the type `Snippet` is a slot: its row has the type `slot` and the name of the prop (`children` for the default slot, where Vue says `default`). It is found from the text of its declaration and not from the compiler, because `svelte` is not installed in the template and the compiler could not resolve the type. The tables go to `props.svelte.json` from the `svelte` list of the page in `catalog.ts`, and a prop or a slot with no TSDoc fails `npm run build:docs`.
- **Types.** `astro check` does not type a `.svelte` file or its props: `@astrojs/svelte` gives every `*.svelte` import the type `(props: any) => any`. A wrong tone, an unknown prop and a missing `children` are not reported, and neither is `import { ToneBadge } from ".../tone-badge.svelte"`, which fails only in the build. `svelte-check` would type the inside of the `.svelte` files. The flavor does not carry it: it adds a package and a second command to every site for a check that reads one component, and the contract of the props is held by the Playwright spec and by the props table. Revisit when there are 16 components. `verify-package` only proves that `astro check` exits with 0 errors, and does not pin the missing types.
- **Whitespace.** Svelte keeps a space between `{/if}` and the next node as a text node, and Vue and React do not, so the dot and the text are written with nothing between them. A test checks it, and the Playwright spec compares the element tree.
- **Icons (answered in #148).** Yes, `@lucide/svelte` exports the map by name: `lucide-svelte.js` has `export * as icons from './icons/index.js'` next to `export * from './icons/index.js'`, so `icons` is a namespace with one PascalCase export per icon (2181 `export { default as X }` lines in 1.88.0, read on 2026-12-05) and `Circle` is one of them. `Icon` is the same function as in React and Vue, `icons[toPascal(name) as keyof typeof icons] ?? Circle`, and the component is drawn as a dynamic component (`const Lucide = $derived(...)` and `<Lucide ... />`, which Svelte 5 allows for a capitalized variable). Not `DynamicIcon`. It built and rendered on the server on the first try, and the page loads none of the set, which `verify-package` checks. `Icon` declares `size`, `color`, `strokeWidth` and `absoluteStrokeWidth` itself, because `LucideProps` is React's, and it passes `class={className}`: Svelte has no pass-through, so any other attribute is dropped. `@lucide/svelte` adds the class `lucide-icon` to every icon and writes the path data as `0 00-2.4` for `0 0 0-2.4`, so the spec reads the class out of the comparison and compares the path without spaces. A brand logo is an inline `<svg>` with no space between `<title>` and the paths. The package is in `flavor.json` since `CommandBox` (#147), which imports `Check` and `Copy` by name, and only the icons a file uses are imported by name, except `Icon`, which holds the set and runs on the server only. `lucide-svelte` is the older package, at 1.0.1.
- **The interactive islands** (`CommandBox`, `SourceToHtmlTabs`, #147). Same props, classes and server HTML as React and Vue, and the same `client:` directives. The rules are the two `.ts` files of the Vue flavor, copied byte for byte into the Svelte folder (a flavor must install without another flavor's files), and a test fails when the copies differ. The copied flag is `$state`, and the timer of "Copied" is a variable cleared by the next copy and by an `$effect` that returns its cleanup, with no dependency, so it runs when the component is removed. `bind:this` holds the tab buttons, `onclick` and `onkeydown` are event attributes (no `on:`), and the panels are marked by an `$effect` that runs in the browser only, never on the server. The icons are `Check` and `Copy`, imported by name from `@lucide/svelte`, which writes `lucide-icon` into the class of every icon (`lucide-react` does not), so the spec reads that one class out of the comparison. Whitespace is the same trap as in ToneBadge: the elements of the box and of the bar are written with no space between them (`</span\n><code`), or Svelte keeps a text node. Playwright treats the wrapper of a Svelte island as not visible, so the spec scrolls to the element inside it. A production build prints no hydration warning, and the spec compares the server HTML with the page after it hydrates and fails on any console warning. Weight, gzip with the runtime on 2026-12-05: CommandBox 31.7 KB in Svelte and 78.2 KB in React, SourceToHtmlTabs 30.5 KB and 77.0 KB (Svelte runtime 20.6 KB, more than the 14.7 KB of #142 because it includes hydration and `cn`).
- **Batch A (#148).** The seven components of #137 (`Icon`, `SectionHeader`, `StatRow`, `PageInfo`, `FlowDiagram`, `CommandTable`, `ReferenceTable`), rendered on the server, no `client:` directive. Same props, class lists and HTML as React and Vue; a test checks the class lists character for character. What is specific to Svelte: (1) what a component exports besides itself (`STAT_LIMITS`, `StatItem`, `FlowStep`, `CommandRow`, `ReferenceRow`, `PageUpdated`) is declared in `<script module lang="ts">`, which can export, and the `.ts` re-exports it (`export { default as StatRow, STAT_LIMITS }`, `export type { StatItem }`). `astro check` accepts those re-exports, and the table of a type that a component exports is a `fields` table read from the `.svelte` file, as in Vue. (2) `children` is the `children` snippet (`children?: Snippet` and `{@render children?.()}`), so `SectionHeader` keeps its action. A prop that is `ReactNode` in React and that an `.astro` file can only pass as text is a `string` (`lede`), the same difference as in Vue, and a test lists it. (3) The tag of `SectionHeader` is `<svelte:element this={heading}>`, and the rename `as: heading = "h2"` is in the destructuring of `$props()`. (4) `StatRow` throws inside a `$derived.by`, which runs on the server while the page is built, so a bad count fails the build with the same message as React. (5) A false `{#if}` leaves `<!--[-1-->` where React returns `null`, and `PageInfo` with neither part leaves comments and no element, which Astro could not render from React at all, so the spec compares elements and not comments. (6) Whitespace: text that meets an element is written against it (`<Pencil ... />Edit this page`, `</title>{/if}{#each`), because that is where a space is visible. Between block, flex and grid children Svelte keeps one space as a text node (`</dt> <dd`), which has no effect on layout, and the spec trims whitespace, so those are not written adjacent. The element tree, the sizes and the colors of the seven are the same as the React ones in the spec.
- **Proving a component.** `verify-package` section 5g applies the flavor to a site made by `init`, installs, runs `astro check` and builds. `e2e/specs/flavor-svelte.spec.ts` serves it on the eighth port after the one of the generated site (`PORT + 8`: #143 uses the sixth and #145 the seventh) and has the same tests as the Vue spec. Svelte leaves `<!--[-->` and `<!--[-1-->` markers where Vue leaves `<!---->`, so the spec compares elements and text. A page with no island loads no Svelte: the runtime sets `globalThis.__svelte` and links its errors to `svelte.dev/e/`, and the check looks for those in the scripts that a page loads. Since #148 the page `flavor-batch-a` (`e2e/flavors/svelte-batch-a/`, the seven components twice, with a diff that names `./icon.tsx` in the two React files that import `Icon`) is in the same spec, with the same axe test that leaves `landmark-unique` out because the twin `ReferenceTable` regions share a label, and that page loads no Svelte and no icon of the set. Since #147 the pages that have `CommandBox` or `SourceToHtmlTabs` (the home page and the islands fixture, `e2e/specs/flavor-svelte-islands.spec.ts`) do load it, on purpose.
