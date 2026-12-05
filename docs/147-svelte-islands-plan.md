<!-- agents-toolkit:planning-doc issue=147 -->

# Plan for #147: CommandBox and SourceToHtmlTabs in Svelte, the two interactive islands

Stacked on #146 and #136 (`feature/146-tone-badge-svelte` on top of `feature/137-vue-batch-a`). Part of #142, task S5. No multi-session trigger applies: one task, one pull request.

## What the React files do

The list is the one of #136 (`docs/136-vue-islands-plan.md`, removed with its pull request). The Svelte files port the behavior, not the lines.

`CommandBox`:

1. The command is text in the HTML, in a `code` element with `tabindex="0"`.
2. The button copies with `navigator.clipboard.writeText`. If the clipboard is missing or refuses, nothing is shown and nothing is thrown.
3. After a copy the icon changes from `Copy` to `Check`, and a polite live region inside the button says "Copied". Both go back after 1800 ms.
4. A second copy restarts the 1800 ms. The timer is cleared when the component is removed.
5. The name of the button is `label` when given, otherwise "Copy command: " and the command. An empty `label` stays empty.
6. `className` is merged after the classes of the box. The `$` and the icons are `aria-hidden`.

`SourceToHtmlTabs`:

1. A group of buttons, one per sample (`aria-pressed`), and two tabs, Preview and HTML, in a `tablist`.
2. The bar finds its `[data-source-to-html]` parent and marks the panels of the chosen sample and view with `data-active`, on load too.
3. Arrow right and down go to the next tab, arrow left and up to the previous one, both wrap, Home and End go to the first and last. The key is cancelled and the focus follows.
4. Only the chosen tab is in the tab order. Each tab has an id and `aria-controls` made from `scope`, the sample and the view.
5. The buttons are `min-h-11`. The bar is hidden by the style of `SourceToHtml` until a script sets `data-js`.

## Decisions

1. **The rules are copied, not shared.** A flavor must install without another flavor's files, so `command-box/copy.ts` and `source-to-html/tabs.ts` are written again under `template/flavors/svelte/`, with the same content as the Vue ones, and are listed in `flavors.svelte.files`. `island-rules.test.ts` runs its unit tests on both copies.
2. **Same HTML.** The class lists are the ones of the React files, character for character, and a test checks it, as for Vue.
3. **Svelte 5 only.** `$props()` with a typed `Props`, `$state`, `$effect`, `bind:this`, event attributes (`onclick`, `onkeydown`). No Svelte 4 syntax.
4. **The timer** is cleared by the `$effect` that returns the cleanup, and by the next copy.
5. **Icons.** `@lucide/svelte` goes into `flavor.json`, and only `Check` and `Copy` are imported by name.
6. **Hydration.** Svelte reports a hydration mismatch in the browser console. The spec compares the HTML of the server with the page after it hydrates and fails on any warning.
7. **The kit's own site does not change**, except the changelog page. The React files are not touched.

## Steps

1. The two rule files for Svelte, `island-rules.test.ts` over both flavors.
2. `command-box.svelte`, `source-to-html-tabs.svelte` and their `.ts` barrels, registry entries, `svelte` tables in `catalog.ts`, `props.svelte.json`, `flavor.json`.
3. `flavors.test.ts`: the Svelte React-only list loses the two, a test for each file, `@lucide/svelte` in the packages.
4. A fixture `e2e/flavors/svelte-islands/` and `e2e/specs/flavor-svelte-islands.spec.ts`, built in `verify-package` section 5g. The check "no page loads Svelte" keeps to the pages with no island.
5. Sizes: gzip of the island and of the Svelte runtime next to the React ones.
6. CHANGELOG and the "Flavors" section of `AGENTS.md`.
7. Local checks, then remove this file.
