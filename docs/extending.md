# Extending your site

A site made by `sitekit init` is yours, so you can add to it. These guides show things people add, each one run as a test.

Every guide is a folder of files in `e2e/recipes/`. The test `npm run test:e2e` applies those files to a site made by `init`, builds it, checks it with `sitekit check` and drives it in a browser. The files you read on a guide page are copied from the same folder, and a test fails when a page shows something else. If a guide stops being true, the tests fail.

| Guide                                               | What you add                                                      |
| --------------------------------------------------- | ----------------------------------------------------------------- |
| [An interactive page](./extend-tool-page.md)        | A page that is not markdown, with its own script and styles       |
| [A collection](./extend-collection.md)              | A set of pages with its place in the menu and its own groups      |
| [A component you changed](./extend-component.md)    | A change to a component, and what `add` and `upgrade` do to it    |
| [New colors](./extend-tokens.md)                    | A new accent in `design/tokens.json`, and a check of its contrast |
| [A logo and a layout](./extend-brand-and-layout.md) | A brand logo of your own and a page layout for a collection       |
| [A safe build](./extend-safe-build.md)              | What `sitekit check` looks for, and a rule of your own            |
| [Prebuilt examples](./extend-demo-previews.md)      | Isolated previews, variants, source files and an API reference    |
| [A Vue component](./extend-vue-island.md)           | A Vue island next to a React one, with its packages               |
| [A Svelte component](./extend-svelte-island.md)     | A Svelte 5 island next to a React one, with its packages          |

## Where things are in a site

The paths in the guides start at the root of your repository. The site is in `site/`, and these are the folders the guides use:

| Path                                | What it is                                                                            |
| ----------------------------------- | ------------------------------------------------------------------------------------- |
| `site/sitekit.config.json`          | The closed config. Every key is in the [configuration reference](./configuration.md). |
| `site/src/pages/`                   | The routes. A file here is a page, and an `.astro` file can be your own.              |
| `site/src/presentation/components/` | The components. They are copied into your site, so you can change them.               |
| `site/src/presentation/layouts/`    | `base-layout.astro` (header, footer, theme) and the layouts of the documents.         |
| `site/design/tokens.json`           | The colors, radius, fonts and widths. See [Design tokens](./design-tokens.md).        |
| `site/brands/`                      | Your own logos, as `.svg` files.                                                      |

## How a guide is tested

1. `scripts/verify-package.mjs` packs the kit, installs the tarball and runs `init` in a throwaway repository.
2. `scripts/recipes.mjs` applies the files of each guide. A file is copied, except `packages.json`, which is read and not copied. `site/sitekit.config.json` is merged into the config of the site (objects key by key, the items of a list added after the ones that are there). A file that ends in `.diff` is applied with `git apply`, so a guide that changes a file of the kit shows the change and fails when the file moves on.
3. The script runs the commands the guide names (`add`, `upgrade`, `check`, `npm run build:tokens`), builds the site and runs `sitekit check` on it.
4. `e2e/specs/recipes.spec.ts` opens the built site in Chromium. Each guide says which group of tests covers it.

A guide adds no package to the site, except the ones it declares. A guide that needs one has a `packages.json` at the root of its folder, such as `{ "dependencies": { "vue": "^3.5.24" } }`. Only the packages of a closed list can be declared (`@astrojs/vue`, `vue`, `@astrojs/svelte` and `svelte`), each with the version range the guide was tested with. Applying the guide runs `npm install` for them in the site, from the public registry with no token. A test then compares `package.json` and `package-lock.json` before and after: the dependencies are the ones before plus the declared ones, at a version that satisfies the range, and nothing else changed. A guide with no `packages.json` leaves both files as they were. A guide that adds a framework changes `site/astro.config.ts` too, so it is applied to a site of its own and not to the one the other guides share. In every case the site depends on no `docs-sitekit` package and on no private registry, and a test checks it on the site with the guides applied.
