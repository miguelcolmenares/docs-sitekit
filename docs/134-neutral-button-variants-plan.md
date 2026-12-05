# Plan for #134: move `buttonVariants` out of the React file

Task V5 of the parent plan #129. One pull request. This file is removed before the pull request is opened.

## Problem

`buttonVariants` is a function that returns class names, but it lives in `ui/button.tsx`, a React file with `cva`, the `Slot` of
`radix-ui` and the `Button` component. Twelve `.astro` files import it from there (checked with `grep`): the five of the site
(`hero.astro`, `cta-band.astro`, `site-header.astro`, `pages/404.astro`, `pages/index.astro`), two examples of the component pages
(`examples/button/as-link.astro`, `examples/section-header/with-action.astro`) and the `tool-page` recipe (`configurator.astro`,
repeated in `docs/extend-tool-page.md`). A site with no React cannot import it, and a site with React loads a React file to get a string.

## Current architecture

- `template/src/presentation/components/ui/button.tsx` defines `buttonVariants` with `cva`, uses it in `Button`, and exports both.
- `template/registry.json`: the `button` entry has `files: ["src/presentation/components/ui/button.tsx"]` and requires `cn`.
- `sitekit add button` writes the files of the entry and records their hashes in `.sitekit.json`.
- `sitekit upgrade` compares every file of the lock with the kit's file (replace, keep, conflict) and adds the files that are new in
  the kit. It needs no new code for a new file: a path that is in the template and not in the site is added.
- The only code that reads `button.tsx` by name: the component page (`catalog.ts`, props table), `docs/components/button.md`.

## Proposed changes

1. `template/src/presentation/components/ui/button-variants.ts` with `buttonVariants`, `ButtonVariantProps` and a TSDoc comment on
   every export. The TSDoc check excludes `**/components/ui/**`, so it does not apply here, but every export has a comment anyway. The class list is
   copied byte for byte.
2. `button.tsx` imports `buttonVariants` and `ButtonVariantProps` from `./button-variants`, drops `cva`, and exports `buttonVariants`
   again, so code that exists and `sitekit add button` keep working. The header of the file stays as shadcn writes it.
3. The twelve `.astro` imports (and the recipe, and its page `docs/extend-tool-page.md`, filled by `npm run build:docs`) go to
   `@/presentation/components/ui/button-variants`.
4. `registry.json`: `button.files` lists both files. The registry says what it imports: `cva` stays a dependency of the site because
   `button-variants.ts` uses it.
5. Docs: `docs/components/button.md` names the new file next to `button.tsx`; `AGENTS.md` says which file to use in `.astro`;
   CHANGELOG entry under Unreleased.
6. A rule test (`design-rules.test.ts`): an `.astro` file under `template/src` or `e2e/recipes` does not import a `.tsx` file with a
   value import unless it renders that name as a component (`<Name`). Type-only imports are allowed. `buttonVariants` was the only
   offender in the same pass: `ReferenceRow` is `import type`, and `cn` is already a `.ts` file in `infrastructure/`.

## Existing sites (`add` and `upgrade`)

- `add button` writes both files (the registry lists them), and a test checks it with the real registry.
- `upgrade` on a site made before: `button-variants.ts` is new in the kit, so it is **added**, and the `.astro` files that the site did
  not edit are replaced and now import it. `button.tsx` the site did not edit is replaced by the version that re-exports.
- A site that **edited `button.tsx`**: the file is kept as it is (the kit changed it, so it is a conflict: the new version goes next to
  it as `button.tsx.sitekit-new`). The site's `button.tsx` still defines and exports its own `buttonVariants`, so the old imports in
  its files keep working, and the new `button-variants.ts` is there for the day the owner merges.
- A site that edited an `.astro` file keeps it, with the old import, which still resolves because `button.tsx` still exports it.
- An integration test (real files, git) builds an older template (no `button-variants.ts`, the old `button.tsx` with `cva` inline, the
  `.astro` files with the old import) and runs `upgrade` in both cases.
- `docs/upgrading.md` gets a short section: a file that moved out of another one.

## Testing strategy

- Unit: the rule test above (and a check that the rule fails on a sample `.astro` that imports a `.tsx` function); a test that
  `button-variants.ts` has no React import; every registry file exists (existing test), `button` lists both files.
- Unit: `buttonVariants` output stays the same: a test with the class list of the default call and one variant, compared with a
  fixed string, and `button.tsx` re-exports the same function (same reference).
- Integration: `upgrade` of an older site (two cases), `add button` with the real registry.
- Build: `npm run build` of the template before and after, and compare the HTML. Only hashes of assets, and the source text shown
  in the two example pages, may differ.
- Checks: `lint`, `format:check`, `typecheck`, `test`, `build:docs` (the pages are up to date), `astro check` in `template/`, and
  `verify-package` is left to the main agent with the e2e. No e2e and no server here.
