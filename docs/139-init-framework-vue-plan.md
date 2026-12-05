<!-- agents-toolkit:planning-doc issue=139 -->

# Plan for #139: `sitekit init --framework vue`

Stacked on #138 (`feature/138-vue-batch-b`). Part of #129, task V10. The decisions are in the "Flavors" section of `AGENTS.md`. Single pull request, one repository, no phases.

## What I found before writing code

- Until now a flavor was applied on top of a React site, so the site kept React, `.tsx` files and every React package. A Vue site made by `init` must have none of them, so the flavor now carries its own manifest, and a list of files of the template that it leaves out.
- Seven files of the template that are not components import `lucide-react` (and `react` and `react-dom` for the markdown pipeline): `hero.astro`, `site-header.astro`, `mobile-menu.astro`, `search-dialog.astro`, `doc-page.astro`, `code-blocks.ts` and `callout-icons.ts`. Without a copy of each in the flavor, a Vue site does not build. The base files stay as they are, because `init` with no flag must give the same files as before, so the flavor holds a copy, and a test fails when a copy differs from its original by more than the swap of the icon package.
- The six shadcn primitives (`badge`, `card`, `separator`, `sheet`, `tabs`, `tooltip`) need Radix and React. A Vue site leaves them out, and `sitekit add` for them is #140.
- The existing fixtures put the Vue and the React component side by side. They keep working on a site that has both (`applyFlavor`, now `applyFlavorOverReact`), and the new Vue site has no React to compare with, so the main specs run against it.

## Steps

1. `template/flavors/vue/`: `package.json`, `package-lock.json` (made by `scripts/flavor-lock.mjs`), `astro.config.ts` with no `react()`, `tsconfig.json` with no JSX settings, the seven copies, and `flavor.json` with `omit` (every `.tsx` file and `components.json`). `dependencies` leaves `flavor.json`: the manifest is the one source.
2. `init`: `--framework react|vue`, checked against the flavors that ship, default `react`. The base files minus `omit`, then the flavor's files. The lock file gets `flavor` for a flavor and nothing for React, so a site made before still means React.
3. Dependabot entry for `/template/flavors/vue`.
4. Tests: unit and integration for `init`, the same files as before for no flag, the flavor's manifest and lock, the copies against their originals.
5. `verify-package`: `init --framework vue` in a throwaway repository, `npm ci`, `check`, build, `sitekit check`, and the manifest assertions. The e2e builds that site and runs the main specs against it on its own port.
6. CHANGELOG, `AGENTS.md`, tarball size before and after. Remove this file.
