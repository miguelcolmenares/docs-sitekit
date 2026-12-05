<!-- agents-toolkit:planning-doc issue=150 -->

# Plan for #150: `sitekit init --framework svelte`, and `add`, `list` and `upgrade` for it

Stacked on #149 (`feature/149-svelte-batch-b`) and on #140 (`feature/140-flavor-add-upgrade`). Part of #142. The decisions of #139 and #140 are in the "Flavors" section of `AGENTS.md`. Single pull request, one repository, no phases.

## What I found before writing code

- Nothing in `src/` names a flavor. `init` checks `--framework` against the folders of `template/flavors/`, `add`, `list` and `upgrade` read the flavor from the lock, so a folder that has the same shape as `template/flavors/vue/` is all the CLI needs. The two things that did name Vue are the help text and a test that used `svelte` as the example of an unknown flavor.
- The Svelte folder of #146 to #149 was written before #139, with the packages in `flavor.json`. The manifest model of #139 needs, for Svelte: `flavor.json` with `omit` and `swapped`, its own `package.json` and `package-lock.json`, a `tsconfig.json` without the JSX settings, an `astro.config.ts` with `svelte()` and no `react()`, and the seven swapped files. `scripts/flavor-lock.mjs` makes the lock from the public registry.
- Six of the seven swapped files are the React ones with the icon package changed, as for Vue. `code-blocks.ts` and `callout-icons.ts` are different for Svelte. Astro loads `astro.config.ts` with Node, the config imports the markdown pipeline, and the pipeline imports the two files. The icons of `@lucide/svelte` are `.svelte` files (`dist/icons/info.js` is `export { default } from "./info.svelte"`), so Node fails with `Unknown file extension ".svelte"`. The package `@lucide/icons` has the same icons as plain data (`{ name, size, node: [[tag, attributes]] }`), and both files can build the hast `svg` from it with no renderer.
- The issue says `resolve.extensions` with `.svelte`. AGENTS.md decided for Vue (#139, from #135) that there is none, because each component has a `.ts` barrel that names it, and #146 tested the same for Svelte. I follow the decision, and a test fails when the config has the word.
- `verify-package` section 4b already loops over `flavorNames()`, so the checks of #139 and #140 run for Svelte as soon as the folder is complete. What is Vue-only in them is a file name and some messages.
- The HTML of the React site and of the Svelte site differ in four ways that a visitor does not see: `lucide-icon` is an extra class on every Svelte icon, the Svelte icon does not always write `data-astro-cid-*`, React writes `&gt;` in an attribute and `&quot;` in text where Svelte writes the characters, and the island of Svelte has no `prefix`. The comparison of pages normalizes them.

## Steps

1. The Svelte folder on the manifest model: `flavor.json` (`omit`, `swapped`), `package.json` and `package-lock.json` (`node scripts/flavor-lock.mjs svelte`), `tsconfig.json`, `astro.config.ts`, the seven swapped files, and `@lucide/icons` in the manifest. An entry in `.github/dependabot.yml`.
2. The tests of the flavor folder (`flavors.test.ts`) run for every flavor: the manifest, the lock, the config, the tsconfig, the swapped files. The integration tests of `applyFlavorOverReact`, `init --framework`, and `add`, `list` and `upgrade` (#140) run for `vue` and `svelte`. `svelte` stops being the unknown flavor: `angular` is.
3. The help text of `run-cli.ts` names the three frameworks.
4. `verify-package`: the checks of section 4b use the extension of the flavor, and the comparison of pages normalizes the four differences above.
5. The Playwright project `chromium-svelte`, on `E2E_PORT` + 10, with the same list of specs as `chromium-vue`.
6. Decisions in `AGENTS.md`, one bullet in the CHANGELOG, the tarball size before and after.
7. Remove this file.
