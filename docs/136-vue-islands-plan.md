<!-- agents-toolkit:planning-doc issue=136 -->

# Plan for #136: CommandBox and SourceToHtmlTabs in Vue, the two interactive islands

Stacked on #135 (`feature/135-tone-badge-vue`). Part of #129, task V7. No multi-session trigger applies: one task, one pull request.

## What the React files do

`CommandBox` (`command-box.tsx`):

1. The command is text in the HTML, in a `code` element with `tabindex="0"`, so a long command scrolls and takes focus.
2. The button copies with `navigator.clipboard.writeText`. If the clipboard is missing or refuses, nothing happens and nothing is shown.
3. After a copy the icon changes from `Copy` to `Check`, and a polite live region inside the button says "Copied". Both go back after 1800 ms.
4. A second copy restarts the 1800 ms. The timer is cleared when the component is removed.
5. The name of the button is `label` when given, otherwise "Copy command: " and the command. An empty `label` stays empty (`??`).
6. `className` is merged after the classes of the box. The `$` and the icons are `aria-hidden`.
7. The button is in the HTML and does nothing without JavaScript. The text of the command is in the HTML.

`SourceToHtmlTabs` (`source-to-html-tabs.tsx`):

1. A group of buttons, one per sample, with `aria-pressed`, and two tabs (Preview, HTML) in a `tablist`.
2. The bar finds its `[data-source-to-html]` parent and marks the panels of the chosen sample and view with `data-active`. A source panel is shown with its sample in either view. The effect runs on load too.
3. Arrow right and down go to the next tab, arrow left and up to the previous one, both wrap around, Home and End go to the first and last. The key is cancelled and the focus follows.
4. Only the chosen tab is in the tab order (`tabindex` 0, the other -1). Each tab has an id and `aria-controls` made from `scope`, the sample and the view.
5. The buttons are `min-h-11`. The bar is hidden by the style of `SourceToHtml` until a script sets `data-js`, so it is not shown without JavaScript.

## Decisions

1. **The React files are not touched.** The kit's own site must stay byte-identical, and moving code out of the React files would change the hashed chunks. So the rules that both flavors need are written again for Vue, in two small files with no framework, and a test reads the React files for the same numbers and keys.
2. **Pure parts are in `.ts` files of the flavor**, so they are unit tested without Vue: `presentation/command-box/copy.ts` (`COPIED_MS`, `copyLabel`, `copyToClipboard` with the clipboard passed in) and `presentation/source-to-html/tabs.ts` (`VIEWS`, `nextView`, `showPanels`). They are listed in `flavors.vue.files` of the entry.
3. **Icons.** `@lucide/vue` goes into `flavor.json` now, because `CommandBox` needs `Check` and `Copy`. Decision 7 of #135 put it with `Icon`, but whichever task lands first has to add it. Only the two icons are imported.
4. **Same HTML.** The class lists are the ones of the React files, character for character. A Playwright spec compares the element tree of the Vue and the React component on one page, as #135 did.
5. **Hydration.** A production build of Vue prints no mismatch warning, so the spec compares the HTML of the server with the DOM after hydration, and I run a development build once and read its console.

## Steps

1. The two `.ts` rule files and their unit tests, with tests that read the React files for the same values.
2. `command-box.vue`, `command-box.ts`, `source-to-html-tabs.vue`, `source-to-html-tabs.ts`, the registry entries, the `vue` tables in `catalog.ts`, `props.vue.json`, `flavor.json`.
3. `flavors.test.ts`: the list of React-only components loses the two, the files test covers the whole `src` of the flavor, a parity test for each file.
4. A fixture, `e2e/flavors/vue-islands/`, with a page that has both flavors of each island, and `e2e/specs/flavor-vue-islands.spec.ts`. `verify-package` section 5f applies it.
5. Sizes: gzip of the island and of the Vue runtime next to the React ones.
6. CHANGELOG and the "Flavors" section of `AGENTS.md`, small.
7. Local checks, then remove this file.
