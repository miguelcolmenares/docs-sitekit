import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

// 4401 unless E2E_PORT says otherwise, for a second run on the same machine.
const PORT = Number(process.env.E2E_PORT ?? 4401);
// The documentation site of this project, built by verify-package, is served on the next port.
const OWN_PORT = PORT + 1;
// The same site built with a `nav` and `footer.links`, to check the base on those links, on the port after that.
const NAV_PORT = PORT + 2;
// The site that the recipes of "Extending your site" are applied to, built by verify-package, is served on the one after that.
const RECIPES_PORT = PORT + 3;
const HEADER_PORT = PORT + 4;
// A recipe that adds a framework has a site of its own, built by verify-package (OWN_SITE_RECIPES in scripts/recipes.mjs).
const VUE_SITE_PORT = PORT + 5;
const SVELTE_SITE_PORT = PORT + 6;
// The site that has the Vue and the Svelte recipe together, with a page that has the three frameworks (COMBINATIONS in scripts/recipes.mjs).
const THREE_PORT = PORT + 7;
// The site with the Vue flavor, built by verify-package, is served on the one after those.
const FLAVOR_PORT = PORT + 8;
const SVELTE_FLAVOR_PORT = PORT + 9;
// The sites made by `init --framework vue` and `init --framework svelte` are on +10 and +11.
const VUE_FLAVOR_SITE_PORT = PORT + 10;
const SVELTE_FLAVOR_SITE_PORT = PORT + 11;

// The specs that read the main site, at `/widget/` on the first port, and nothing else. The site that `init --framework <name>`
// made from the same repository runs them too, so every flavor is held to the same specs. The others read a site of
// their own (the project site, the nav and header builds, the recipes, the fixtures with both flavors, the analytics builds).
const SPECS_OF_EVERY_FLAVOR = [
  "brands",
  "callouts",
  "code-blocks",
  "filter",
  "llms",
  "mobile",
  "options",
  "page-info",
  "reference",
  "reusable",
  "search",
  "side-card",
  "sidebars",
  "site",
  "stats",
  "theme",
  "vitals",
];

export default defineConfig({
  testDir: join(import.meta.dirname, "specs"),
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: "on-first-retry" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    {
      name: "chromium-vue",
      testMatch: SPECS_OF_EVERY_FLAVOR.map((name) => `${name}.spec.ts`),
      use: { ...devices["Desktop Chrome"], baseURL: `http://127.0.0.1:${VUE_FLAVOR_SITE_PORT}` },
    },
    {
      name: "chromium-svelte",
      testMatch: SPECS_OF_EVERY_FLAVOR.map((name) => `${name}.spec.ts`),
      use: { ...devices["Desktop Chrome"], baseURL: `http://127.0.0.1:${SVELTE_FLAVOR_SITE_PORT}` },
    },
    {
      name: "header-firefox",
      testMatch: "content-fit-navigation.spec.ts",
      use: { ...devices["Desktop Firefox"] },
    },
    {
      name: "header-webkit",
      testMatch: "content-fit-navigation.spec.ts",
      use: { ...devices["Desktop Safari"] },
    },
  ],
  // Serves the site that `npm run verify:package` generated and built, the way GitHub Pages would.
  webServer: [
    {
      command: `node e2e/serve.mjs --dist e2e/.build/repo/site/dist --base /widget/ --port ${PORT}`,
      cwd: join(import.meta.dirname, ".."),
      url: `http://127.0.0.1:${PORT}/widget/`,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `node e2e/serve.mjs --dist e2e/.build/own-site --base /docs-sitekit/ --port ${OWN_PORT}`,
      cwd: join(import.meta.dirname, ".."),
      url: `http://127.0.0.1:${OWN_PORT}/docs-sitekit/`,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `node e2e/serve.mjs --dist e2e/.build/nav-site --base /widget/ --port ${NAV_PORT}`,
      cwd: join(import.meta.dirname, ".."),
      url: `http://127.0.0.1:${NAV_PORT}/widget/`,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `node e2e/serve.mjs --dist e2e/.build/recipes-repo/site/dist --base /recipes/ --port ${RECIPES_PORT}`,
      cwd: join(import.meta.dirname, ".."),
      url: `http://127.0.0.1:${RECIPES_PORT}/recipes/`,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `node e2e/serve.mjs --dist e2e/.build/header-site --base /widget/ --port ${HEADER_PORT}`,
      cwd: join(import.meta.dirname, ".."),
      url: `http://127.0.0.1:${HEADER_PORT}/widget/`,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `node e2e/serve.mjs --dist e2e/.build/flavor-vue-repo/site/dist --base /flavor-vue/ --port ${FLAVOR_PORT}`,
      cwd: join(import.meta.dirname, ".."),
      url: `http://127.0.0.1:${FLAVOR_PORT}/flavor-vue/`,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `node e2e/serve.mjs --dist e2e/.build/vue-repo/site/dist --base /widget/ --port ${VUE_FLAVOR_SITE_PORT}`,
      cwd: join(import.meta.dirname, ".."),
      url: `http://127.0.0.1:${VUE_FLAVOR_SITE_PORT}/widget/`,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `node e2e/serve.mjs --dist e2e/.build/flavor-svelte-repo/site/dist --base /flavor-svelte/ --port ${SVELTE_FLAVOR_PORT}`,
      cwd: join(import.meta.dirname, ".."),
      url: `http://127.0.0.1:${SVELTE_FLAVOR_PORT}/flavor-svelte/`,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `node e2e/serve.mjs --dist e2e/.build/svelte-repo/site/dist --base /widget/ --port ${SVELTE_FLAVOR_SITE_PORT}`,
      cwd: join(import.meta.dirname, ".."),
      url: `http://127.0.0.1:${SVELTE_FLAVOR_SITE_PORT}/widget/`,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `node e2e/serve.mjs --dist e2e/.build/vue-site-repo/site/dist --base /vue-site/ --port ${VUE_SITE_PORT}`,
      cwd: join(import.meta.dirname, ".."),
      url: `http://127.0.0.1:${VUE_SITE_PORT}/vue-site/`,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `node e2e/serve.mjs --dist e2e/.build/svelte-site-repo/site/dist --base /svelte-site/ --port ${SVELTE_SITE_PORT}`,
      cwd: join(import.meta.dirname, ".."),
      url: `http://127.0.0.1:${SVELTE_SITE_PORT}/svelte-site/`,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `node e2e/serve.mjs --dist e2e/.build/three-site-repo/site/dist --base /three-site/ --port ${THREE_PORT}`,
      cwd: join(import.meta.dirname, ".."),
      url: `http://127.0.0.1:${THREE_PORT}/three-site/`,
      reuseExistingServer: !process.env.CI,
    },
  ],
});
