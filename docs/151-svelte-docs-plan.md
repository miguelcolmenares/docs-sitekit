<!-- agents-toolkit:planning-doc issue=151 -->

# Plan: documentation, component pages and notices for Svelte (#151)

Part of #142. Depends on #150 and #141, both on this branch. This task does for Svelte what #141 did for Vue, with the
same decisions. The tables of props (`props.svelte.json`) and the `svelte` lists of `catalog.ts` came with #146 to #149,
so the build already makes them.

## Component pages

`flavors.ts` gets one line in `FLAVORS` (`svelte`, `.svelte`). The glob of `flavor-sections.astro` reads `.svelte` as
well as `.vue`, as text. A page of a component with a Svelte version ends with "In Vue" and then "In Svelte", each with
the files `add` writes, the props table labeled "<label> in Svelte", and the source of each `.svelte` file in a closed
`<details>`. The Astro-only components say so. The example is not repeated.

## The kit's own site (deviation from the text of the issue)

The issue says the kit's site renders the Svelte examples. #141 decided to show the flavor as source for Vue, and the
reasons hold for Svelte: a second manifest and lock for the kit's documentation, a second Astro config, and a framework
runtime on a site whose job is to show the React default. The Svelte Playwright specs already prove the rendering. So the
site stays React only and shows Svelte as source. This is written in AGENTS.md.

## Checks that follow

- `verify-package` section 5c: the kit's site names no Svelte in the manifest, the config or the build, and its pages show
  the Svelte section. A generated React site is already checked by section 2.
- `components.spec.ts`: the Svelte section per page (the same tests as Vue), no request or script names Svelte.
- `flavor-views.test.ts`: the same cases for Svelte.

## Texts and notices

- `README.md`, `package.json`, `docs/components.md`, `docs/getting-started.md`, `docs/upgrading.md`,
  `docs/components/icon.md`: Svelte next to Vue, only what a test proves.
- `AGENTS.md`: the rule that public text names no Svelte flavor goes.
- `THIRD_PARTY_NOTICES.md`: `svelte`, `@astrojs/svelte`, `@lucide/svelte` and `@lucide/icons`, with the license read from
  each package, installed with the flavor's own lock.
- `CHANGELOG.md`: one bullet under Unreleased, next to the Vue one. A release is needed before `--framework svelte` runs
  from npm.

## Last

Delete this file in a last commit. No push, no PR, no release.
