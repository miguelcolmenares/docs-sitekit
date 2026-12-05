<!-- agents-toolkit:planning-doc issue=141 -->

# Plan: documentation, component pages and notices for the flavors (#141)

Part of #129. Depends on #140, which is on this branch. This task writes the Vue part and the structure that the Svelte
flavor (#151) fills in later. It claims nothing about Svelte.

## Texts

1. `README.md`: the feature line, the commands table (`--framework`), a short Start note, the credits (Vue, `@astrojs/vue`).
2. `package.json`: the description no longer says `lucide-react`.
3. `docs/components.md`: the opening says what is tested (React by default, a Vue flavor with the same props, classes and
   HTML), a section "React and Vue" lists what is not in Vue (the six shadcn primitives that nothing uses) and says the
   documentation site shows the Vue as source.
4. `docs/getting-started.md`: the `--framework` flag. `docs/upgrading.md`: the lock section also covers a Vue site.
5. `docs/components/icon.md`: the package that draws the icon depends on the flavor.
6. `AGENTS.md`: lift the rule that public text does not name a Vue site, for what is tested.

## Component pages (#121 constraints)

Decision: a section "In Vue" on the page of a component that has `flavors.vue` in the registry. It holds the files
that `add` writes in a Vue site, the Vue props table (`props.vue.json`, slots included) and the source of each `.vue`
file in a native `<details>`, highlighted at build time. Without JavaScript the page reads, and the details opens with
no script. No package, no script on any page, no color per category, no selector.

The usage example is the same for every flavor (the layouts import with no extension), so the example above it is not
repeated. A component that has no `.tsx` file (`Hero`, `CtaBand`, `CatalogFilter`) says it is an Astro file that a Vue
site has too.

The code is `template/src/examples/host/flavors.ts`: a list of flavors (one line for Svelte later), the files of an entry
in a flavor and its props file, with unit tests. The sources are read with `import.meta.glob` and `?raw`.

## The kit's own site

It stays React and renders only React, as AGENTS.md already decides. The Vue example is the source. A test checks that
the template manifest has no Vue package and that the kit's Astro config has no `vue()`. `verify-package` already checks
the manifest of a generated React site.

## Notices

`THIRD_PARTY_NOTICES.md`: `vue`, `@astrojs/vue` and `@lucide/vue`, with the license read from the installed package
(`package.json` and `LICENSE`).

## Last

One CHANGELOG bullet under Unreleased. Delete this file in a last commit. No release.
