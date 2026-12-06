# Use a Svelte component

Add a Svelte 5 component to a page of your site, next to a React one. Both are rendered on the server, and each one loads its script on its own.

Astro runs components of other frameworks as islands. The components of the kit stay React. This guide adds Svelte for a page of your own, and you get:

- the integration `@astrojs/svelte` and its runtime `svelte`, as two packages in `site/`,
- one line in `site/astro.config.ts`,
- a `.svelte` file written for Svelte 5, with a prop, a named slot and the default slot, and an Astro page that uses it,
- a page that is readable without JavaScript, because the island is rendered on the server,
- a Svelte runtime that only the pages with a Svelte island load.

## The packages

Install the two packages in `site/`. These are the versions the guide was tested with:

<!-- prettier-ignore-start -->
<!-- recipe-file: svelte-island packages.json -->
```json title="packages.json"
{
  "dependencies": {
    "@astrojs/svelte": "^9.1.6",
    "svelte": "^5.60.2"
  }
}
```
<!-- /recipe-file -->
<!-- prettier-ignore-end -->

<!-- prettier-ignore-start -->
<!-- recipe-install: svelte-island -->
```bash
cd site
npm install @astrojs/svelte@^9.1.6 svelte@^5.60.2
```
<!-- /recipe-install -->
<!-- prettier-ignore-end -->

The command above is written from `packages.json` by `npm run build:docs`, so the page cannot name other packages than the ones the test installed.

## The integration

Add the import and `svelte()` to `integrations`. `react()` stays, because the components of the kit need it.

<!-- prettier-ignore-start -->
<!-- recipe-file: svelte-island site/astro.config.ts.diff -->
```diff title="site/astro.config.ts"
diff --git a/site/astro.config.ts b/site/astro.config.ts
--- a/site/astro.config.ts
+++ b/site/astro.config.ts
@@ -1,5 +1,6 @@
 import react from "@astrojs/react";
 import sitemap from "@astrojs/sitemap";
+import svelte from "@astrojs/svelte";
 import tailwindcss from "@tailwindcss/vite";
 import { defineConfig } from "astro/config";
 import { loadSiteConfig } from "./src/infrastructure/site-config";
@@ -12,6 +13,6 @@ export default defineConfig({
   base: site.base,
   trailingSlash: "always",
   build: { format: "directory" },
-  integrations: [react(), sitemap(), reportFindings()],
+  integrations: [react(), svelte(), sitemap(), reportFindings()],
   vite: { plugins: [tailwindcss()] },
 });
```
<!-- /recipe-file -->
<!-- prettier-ignore-end -->

## The island

The component takes a prop, `label`, and two slots: the named slot `note` and the default slot. It is written for Svelte 5: the props come from `$props()`, the count is a `$state` rune, and a slot is a snippet that the component draws with `{@render ...}`. A named slot `note` arrives as a prop `note`, and the default slot arrives as `children`. Both are optional, so `note?.()` draws nothing when the page gives no content.

`@astrojs/svelte` 9 also accepts the Svelte 4 form, `<slot name="note" />`, but Svelte 5 deprecates it in favor of snippets, so the guide uses snippets.

The component uses only the classes of the tokens, so it follows the theme, and its button is 44 px tall. It has no style of its own, and it needs no `svelte.config.js`.

<!-- prettier-ignore-start -->
<!-- recipe-file: svelte-island site/src/presentation/tools/svelte-counter.svelte -->
```svelte title="site/src/presentation/tools/svelte-counter.svelte"
<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    /** The text of the button. */
    label: string;
    /** The count the island starts at. */
    start?: number;
    /** The named slot `note`: content the page puts above the button. */
    note?: Snippet;
    /** The default slot: content the page puts under the button. */
    children?: Snippet;
  }

  let { label, start = 0, note, children }: Props = $props();

  let clicks = $state(0);
  const count = $derived(start + clicks);
</script>

<div class="flex flex-col gap-4 rounded-lg border border-border bg-surface p-5" data-svelte-counter>
  <p class="text-fg-muted" data-svelte-note>{@render note?.()}</p>
  <div class="flex flex-wrap items-center gap-4">
    <button
      type="button"
      class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-border-strong bg-surface-2 px-4 text-sm font-medium text-fg-bright transition-colors hover:bg-surface-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      data-svelte-button
      onclick={() => clicks++}
    >
      {label}
    </button>
    <output class="font-mono text-sm text-fg" data-svelte-count>Count: {count}</output>
  </div>
  <p class="text-sm text-fg-muted" data-svelte-footer>{@render children?.()}</p>
</div>
```
<!-- /recipe-file -->
<!-- prettier-ignore-end -->

## The page

The page imports the island **with its extension**. An import of `svelte-counter` that should reach `svelte-counter.svelte` fails to build, and `npm run check` reports it as an unknown module. The island has `client:visible`, so it is hydrated when it comes into view. The React `CommandBox` has `client:load`. A `<span slot="note">` goes to the named slot, and the text after it goes to the default slot.

<!-- prettier-ignore-start -->
<!-- recipe-file: svelte-island site/src/pages/svelte-island.astro -->
```astro title="site/src/pages/svelte-island.astro"
---
import { CommandBox } from "@/presentation/components/site/command-box";
import BaseLayout from "@/presentation/layouts/base-layout.astro";
// The extension is written: `./svelte-counter` would not resolve to the .svelte file.
import SvelteCounter from "@/presentation/tools/svelte-counter.svelte";
---

<BaseLayout title="Svelte island" description="A Svelte component and a React component on one page of the site.">
  <div class="mx-auto max-w-site px-5 py-14">
    <h1 class="text-3xl font-semibold text-fg-bright">Svelte island</h1>
    <p class="mt-3 max-w-prose text-fg-muted">A Svelte component and a React component on one page. Both are rendered on the server, and each one loads its script when its turn comes.</p>

    <section class="mt-10 grid gap-6 md:grid-cols-2" aria-labelledby="svelte-title">
      <div class="min-w-0 space-y-3">
        <h2 id="svelte-title" class="text-lg font-semibold text-fg-bright">A Svelte island</h2>
        <SvelteCounter client:visible label="Add one" start={3}>
          <span slot="note">This note is the named slot of the island. It is in the HTML the server sends.</span>
          This text is the default slot of the island.
        </SvelteCounter>
      </div>
      <div class="min-w-0 space-y-3">
        <h2 id="react-title" class="text-lg font-semibold text-fg-bright">A React island</h2>
        <CommandBox command="npx docs-sitekit check" client:load />
      </div>
    </section>
  </div>
</BaseLayout>
```
<!-- /recipe-file -->
<!-- prettier-ignore-end -->

To reach the page from the header, add it to `nav`. A `nav` replaces the default menu, so write every link you want. See [the header menu](./options-navigation.md#the-header-menu).

## What an island receives

The island sees only what the page gives it. These rules are from the Astro documentation, [Framework components](https://docs.astro.build/en/guides/framework-components/), read on 2026-12-05, and the recipe above uses the first two:

- **Props are serialized.** The props of a hydrated component are written into the HTML and read again in the browser, so pass text, numbers, booleans, lists and plain objects. Astro says that a function can be used only while the component is rendered on the server, and that it cannot pass functions to a hydrated component. A site of the kit is rendered when you build it, so a function cannot reach the browser.
- **Content comes as slots.** The page writes `<span slot="note">` and the text after it, and the Svelte file draws them. In Svelte 5 a slot is a snippet: the default slot arrives as the prop `children`, a named slot `note` arrives as the prop `note`, and the component draws each one with `{@render children?.()}` or `{@render note?.()}`. The slots are in the HTML the server sends, and the test checks them with JavaScript off.
- **A Svelte file cannot import an `.astro` component.** To put an Astro component inside an island, pass it as a slot from the page.
- **Only an `.astro` file can use components of several frameworks.** That is why the page is an `.astro` file, and why the directives below are written there.

The Astro documentation names the Svelte way of writing a slot as the `<slot />` element, with a `name` attribute for a named one, and it says nothing about snippets. The recipe tests the snippets with `@astrojs/svelte` 9.1.6 and `svelte` 5.60.2, and the guide uses them because Svelte 5 deprecates `<slot>`: it still works, and a component that uses runes gets a deprecation warning for it.

## When the island loads

A directive on the island says when it is hydrated. There are five, and a page may use a different one for each island:

| Directive        | The island is hydrated                                                      |
| ---------------- | --------------------------------------------------------------------------- |
| `client:load`    | as soon as the page loads                                                   |
| `client:idle`    | when the browser has finished loading and is idle                           |
| `client:visible` | when it comes into view                                                     |
| `client:media`   | when a media query matches, such as `client:media="(max-width: 50em)"`      |
| `client:only`    | in the browser only, with the name of the framework, `client:only="svelte"` |

The recipe tests `client:visible` for the Svelte island and `client:load` for the React one. The other three are Astro's, and nothing in this repository drives them. Pick `client:only` last: the server renders nothing for that island, so the page reads without the island when JavaScript is off.

## What it costs

A page pays for Svelte only if it has a Svelte island. The home page of the guide's site has no Svelte file in its HTML, and a test checks that it requests none.

On the page that has the island, Svelte adds about 15 KB. These sizes are the gzip (level 6) of the files in `dist/_astro/` after `astro build` of the guide's site, measured on 2026-12-05 with `@astrojs/svelte` 9.1.6, `svelte` 5.60.2 and `astro` 7.4.12, on a site made by `init` with the recipe applied and its packages installed from the public registry:

| File                          | What it is                    | Compressed |
| ----------------------------- | ----------------------------- | ---------- |
| `client.*` (the shared chunk) | the Svelte runtime            | 13,838 B   |
| `client.*` (the renderer)     | the Astro renderer for Svelte | 567 B      |
| `svelte-counter.*`            | the island                    | 719 B      |

That is 15,124 B. For comparison, the Astro renderer for React, which the `CommandBox` on the same page already loads, is 65,867 B, and the Vue guide measures 30,664 B for Vue the same way. The sizes move with each release, and a real component is bigger than this one. Two files have a name that starts with `client.`: the renderer is the one that `renderer-url` names, and the runtime is the chunk that the renderer and the island both import. To measure your own build, run `gzip -6 -c dist/_astro/<file> | wc -c` on each file that the `astro-island` of the page names in `component-url` and `renderer-url`, and on the files they import.

## `npm run check`

`npm run check` (`astro check`) accepts the import of a `.svelte` file that has its extension. With `@astrojs/svelte` 9.1.6 it does not type the props of the island: a prop of the wrong type, or one the component does not declare, is not reported, and `astro check` finishes with 0 errors. It does not read inside the `.svelte` file either, so a type error in its `<script>` is not reported there. This is unlike the Vue island, where the props are checked.

## After an upgrade

The guide edits three files of the kit: `package.json`, `package-lock.json` and `astro.config.ts`. `sitekit upgrade` keeps them when the kit did not change them, and when it did, it leaves yours as they are and writes the kit's version next to each as `.sitekit-new`, for you to merge. It never removes the packages, the integration, the `.svelte` files or the page. [A site with its own packages](./upgrading.md#a-site-with-its-own-packages) says how to merge, and that `npm install` comes after. `sitekit check` passes with the `.sitekit-new` files in place.

## Together with Vue and React

A site can have a Svelte island, a Vue island and the React components of the kit on the same page. Each one is rendered on the server and loads its own runtime, and a page that has none of them loads none of the three. The two guides each show a change of `astro.config.ts` against the file of the kit, so when you follow both, write the second change on top of the first: one import for each integration, and both in the same line.

```ts
integrations: [react(), svelte(), vue(), sitemap(), reportFindings()],
```

[Use a Vue component](./extend-vue-island.md) has the Vue side.

## Where this stops

- The components of the kit are React. This guide does not change them, and a Svelte island cannot use them. It can sit next to them on a page. A site made with `init --framework svelte` has them written in Svelte, which is a different thing from an island in a React site: see [React, Vue and Svelte](components.md#react-vue-and-svelte).
- State shared between a Svelte island and another island is not covered: the Astro page does not cover it and no test here drives it.
- `npm run check` does not type the props of a Svelte island and does not read inside a `.svelte` file. Checking them would need `svelte-check`, which the recipe does not install.
- Each framework you add brings its runtime to the pages that use it. Add one only when a page needs it.

## How it is tested

The recipe has a site of its own, because it changes `astro.config.ts` and the guide for another framework changes the same line.

- `scripts/verify-package.mjs` (section 5e, `svelte-island`) applies the guide to a new site made by `init`, installs the two packages from the public registry with no token, and checks that nothing else changed in `package.json` and that the site depends on no `docs-sitekit` package and on no private registry. It runs `sitekit check`, `npm run check` and the build, and runs `sitekit check --dist` on the result.
- The group `recipe svelte-island` of `e2e/specs/recipes.spec.ts` checks that, without JavaScript, the HTML has the text of the island and the content of both slots. With JavaScript, a click changes the count and the console has no error and no warning. The page does not scroll sideways at 320, 360 and 390 px and the button is a 44 px target. Axe finds no violation in the island and the contrast reaches AA in the dark and the light theme. A page with no Svelte island requests no Svelte file. The React `CommandBox` on the same page still copies.
- `scripts/verify-package.mjs` also runs `sitekit upgrade --dry-run` on this site (the three files are kept, nothing is written), then an upgrade from a lock that records an earlier kit for the three files: they are left to merge, and the packages and `svelte()` are still there. `src/__tests__/integration/upgrade-framework-site.test.ts` checks the same cases on real files, for this guide and for the Vue one.
- `src/__tests__/recipes.test.ts` and `src/__tests__/integration/recipes.test.ts` check the packages the guide declares, that the diff applies to the file of the kit, that the island uses only the classes of the tokens, and that its slots are snippets.
- A third site, `three-site`, has this guide, the Vue guide and a page with a React, a Vue and a Svelte island. `scripts/verify-package.mjs` (section 5e) builds it, and the group `three frameworks` of `e2e/specs/recipes.spec.ts` checks that each island is in the HTML without JavaScript and hydrates with nothing in the console, that the page does not scroll sideways at 320, 360 and 390 px, and that a page that has none of the islands requests no file of React, Vue or Svelte. `e2e/combinations/svelte-and-vue/` holds the change of `astro.config.ts` for the two together.
