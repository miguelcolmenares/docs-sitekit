# Use a Vue component

Add a Vue component to a page of your site, next to a React one. Both are rendered on the server, and each one loads its script on its own.

Astro runs components of other frameworks as islands. The components of the kit stay React. This guide adds Vue for a page of your own, and you get:

- the integration `@astrojs/vue` and its runtime `vue`, as two packages in `site/`,
- one line in `site/astro.config.ts`,
- a `.vue` file with a prop and a named slot, and an Astro page that uses it,
- a page that is readable without JavaScript, because the island is rendered on the server,
- a Vue runtime that only the pages with a Vue island load.

## The packages

Install the two packages in `site/`. These are the versions the guide was tested with:

<!-- prettier-ignore-start -->
<!-- recipe-file: vue-island packages.json -->
```json title="packages.json"
{
  "dependencies": {
    "@astrojs/vue": "^7.1.6",
    "vue": "^3.5.47"
  }
}
```
<!-- /recipe-file -->
<!-- prettier-ignore-end -->

<!-- prettier-ignore-start -->
<!-- recipe-install: vue-island -->
```bash
cd site
npm install @astrojs/vue@^7.1.6 vue@^3.5.47
```
<!-- /recipe-install -->
<!-- prettier-ignore-end -->

The command above is written from `packages.json` by `npm run build:docs`, so the page cannot name other packages than the ones the test installed.

## The integration

Add the import and `vue()` to `integrations`. `react()` stays, because the components of the kit need it.

<!-- prettier-ignore-start -->
<!-- recipe-file: vue-island site/astro.config.ts.diff -->
```diff title="site/astro.config.ts"
diff --git a/site/astro.config.ts b/site/astro.config.ts
--- a/site/astro.config.ts
+++ b/site/astro.config.ts
@@ -1,5 +1,6 @@
 import react from "@astrojs/react";
 import sitemap from "@astrojs/sitemap";
+import vue from "@astrojs/vue";
 import tailwindcss from "@tailwindcss/vite";
 import { defineConfig } from "astro/config";
 import { loadSiteConfig } from "./src/infrastructure/site-config";
@@ -12,6 +13,6 @@ export default defineConfig({
   base: site.base,
   trailingSlash: "always",
   build: { format: "directory" },
-  integrations: [react(), sitemap(), reportFindings()],
+  integrations: [react(), vue(), sitemap(), reportFindings()],
   vite: { plugins: [tailwindcss()] },
 });
```
<!-- /recipe-file -->
<!-- prettier-ignore-end -->

## The island

The component takes a prop, `label`, and a named slot, `note`. It uses only the classes of the tokens, so it follows the theme, and its button is 44 px tall. It has no style of its own.

<!-- prettier-ignore-start -->
<!-- recipe-file: vue-island site/src/presentation/tools/vue-counter.vue -->
```vue title="site/src/presentation/tools/vue-counter.vue"
<script setup lang="ts">
import { ref } from "vue";

const props = withDefaults(
  defineProps<{
    /** The text of the button. */
    label: string;
    /** The count the island starts at. */
    start?: number;
  }>(),
  { start: 0 },
);

const count = ref(props.start);
</script>

<template>
  <div class="flex flex-col gap-4 rounded-lg border border-border bg-surface p-5" data-vue-counter>
    <p class="text-fg-muted" data-vue-note><slot name="note" /></p>
    <div class="flex flex-wrap items-center gap-4">
      <button
        type="button"
        class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-border-strong bg-surface-2 px-4 text-sm font-medium text-fg-bright transition-colors hover:bg-surface-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        data-vue-button
        @click="count++"
      >
        {{ props.label }}
      </button>
      <output class="font-mono text-sm text-fg" data-vue-count>Count: {{ count }}</output>
    </div>
  </div>
</template>
```
<!-- /recipe-file -->
<!-- prettier-ignore-end -->

## The page

The page imports the island **with its extension**. An import of `vue-counter` that should reach `vue-counter.vue` fails to build (`Rolldown failed to resolve import`), and `npm run check` reports it as an unknown module. The island has `client:visible`, so it is hydrated when it comes into view. The React `CommandBox` has `client:load`.

<!-- prettier-ignore-start -->
<!-- recipe-file: vue-island site/src/pages/vue-island.astro -->
```astro title="site/src/pages/vue-island.astro"
---
import { CommandBox } from "@/presentation/components/site/command-box";
import BaseLayout from "@/presentation/layouts/base-layout.astro";
// The extension is written: `./vue-counter` would not resolve to the .vue file.
import VueCounter from "@/presentation/tools/vue-counter.vue";
---

<BaseLayout title="Vue island" description="A Vue component and a React component on one page of the site.">
  <div class="mx-auto max-w-site px-5 py-14">
    <h1 class="text-3xl font-semibold text-fg-bright">Vue island</h1>
    <p class="mt-3 max-w-prose text-fg-muted">A Vue component and a React component on one page. Both are rendered on the server, and each one loads its script when its turn comes.</p>

    <section class="mt-10 grid gap-6 md:grid-cols-2" aria-labelledby="vue-title">
      <div class="min-w-0 space-y-3">
        <h2 id="vue-title" class="text-lg font-semibold text-fg-bright">A Vue island</h2>
        <VueCounter client:visible label="Add one" start={3}>
          <span slot="note">This note is the named slot of the island. It is in the HTML the server sends.</span>
        </VueCounter>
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

- **Props are serialized.** The props of a hydrated component are written into the HTML and read again in the browser, so pass text, numbers, booleans, lists and plain objects. A function works only while the page is rendered on the server, and a site of the kit is rendered when you build it. A function cannot reach the browser.
- **Content comes as slots.** The page writes `<span slot="note">` and the Vue file reads it with `<slot name="note" />`. The slot is in the HTML the server sends, and the test checks it with JavaScript off.
- **A Vue file cannot import an `.astro` component.** To put an Astro component inside an island, pass it as a slot from the page.
- **Only an `.astro` file can use components of several frameworks.** That is why the page is an `.astro` file, and why the directives below are written there.

## When the island loads

A directive on the island says when it is hydrated. There are five, and a page may use a different one for each island:

| Directive        | The island is hydrated                                                   |
| ---------------- | ------------------------------------------------------------------------ |
| `client:load`    | as soon as the page loads                                                |
| `client:idle`    | when the browser has finished loading and is idle                        |
| `client:visible` | when it comes into view                                                  |
| `client:media`   | when a media query matches, such as `client:media="(max-width: 50em)"`   |
| `client:only`    | in the browser only, with the name of the framework, `client:only="vue"` |

The recipe tests `client:visible` for the Vue island and `client:load` for the React one. The other three are Astro's, and nothing in this repository drives them. Pick `client:only` last: the server renders nothing for that island, so the page reads without the island when JavaScript is off.

## What it costs

A page pays for Vue only if it has a Vue island. The home page of the guide's site has no Vue file in its HTML, and a test checks that it requests none.

On the page that has the island, Vue adds about 30 KB. These sizes are the gzip (level 6) of the files in `dist/_astro/` after `astro build` of the guide's site, measured on 2026-12-04 with `@astrojs/vue` 7.1.6 and `vue` 3.5.47:

| File                         | What it is                 | Compressed |
| ---------------------------- | -------------------------- | ---------- |
| `runtime-core.esm-bundler.*` | the Vue runtime            | 26,600 B   |
| `client.*` (the Vue one)     | the Astro renderer for Vue | 3,369 B    |
| `vue-counter.*`              | the island                 | 695 B      |

That is 30,664 B. For comparison, the Astro renderer for React, which the `CommandBox` on the same page already loads, is 65,867 B. The sizes move with each release, and a real component is bigger than this one. To measure your own build, run `gzip -6 -c dist/_astro/<file> | wc -c` on each file that the `astro-island` of the page names in `component-url` and `renderer-url`, and on the files they import.

## `npm run check`

`npm run check` (`astro check`) accepts the import of a `.vue` file that has its extension, and it checks the props you pass: a prop of the wrong type, or one the component does not declare, is an error. It does not read inside the `.vue` file, so a type error in its `<script>` is not reported there.

## After an upgrade

The guide edits three files of the kit: `package.json`, `package-lock.json` and `astro.config.ts`. `sitekit upgrade` keeps them when the kit did not change them, and when it did, it leaves yours as they are and writes the kit's version next to each as `.sitekit-new`, for you to merge. It never removes the packages, the integration, the `.vue` files or the page. The kit bumps its dependencies often, so expect this: [A site with its own packages](./upgrading.md#a-site-with-its-own-packages) says how to merge, and that `npm install` comes after. `sitekit check` passes with the `.sitekit-new` files in place.

## Together with Svelte and React

A site can have a Vue island, a Svelte island and the React components of the kit on the same page. Each one is rendered on the server and loads its own runtime, and a page that has none of them loads none of the three. [Use a Svelte component](./extend-svelte-island.md#together-with-vue-and-react) shows the line `integrations` of `astro.config.ts` when you follow both guides.

## Where this stops

- The components of the kit are React. This guide does not change them, and a Vue island cannot use them. It can sit next to them on a page.
- State shared between a Vue island and another island is not covered: the Astro page does not cover it and no test here drives it.
- `npm run check` does not read inside a `.vue` file. Checking its `<script>` would need `vue-tsc`, which the recipe does not install.
- Each framework you add brings its runtime to the pages that use it. Add one only when a page needs it.

## How it is tested

The recipe has a site of its own, because it changes `astro.config.ts` and a guide for another framework would change the same line.

- `scripts/verify-package.mjs` (section 5e, `vue-island`) applies the guide to a new site made by `init`, installs the two packages from the public registry with no token, and checks that nothing else changed in `package.json` and that the site depends on no `docs-sitekit` package and on no private registry. It runs `sitekit check`, `npm run check` and the build, and runs `sitekit check --dist` on the result.
- The group `recipe vue-island` of `e2e/specs/recipes.spec.ts` checks that, without JavaScript, the HTML has the text of the island and the content of its slot. With JavaScript, a click changes the count and the console has no error and no warning. The page does not scroll sideways at 320, 360 and 390 px and the button is a 44 px target. Axe finds no violation in the island and the contrast reaches AA in the dark and the light theme. A page with no Vue island requests no Vue file. The React `CommandBox` on the same page still copies.
- `scripts/verify-package.mjs` also runs `sitekit upgrade --dry-run` on this site (the three files are kept, nothing is written), then an upgrade from a lock that records an earlier kit for the three files: they are left to merge, the packages and `vue()` are still there, and the build, `npm run check` and `sitekit check --dist` run on that site. `src/__tests__/integration/upgrade-framework-site.test.ts` checks the same cases on real files, for this guide and for the Svelte one.
- `src/__tests__/recipes.test.ts` and `src/__tests__/integration/recipes.test.ts` check the packages the guide declares, that the diff applies to the file of the kit, and that the island uses only the classes of the tokens.
