import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { answerGoogleTags } from "../support/analytics";

// The documentation site of this project, built with its own config: the four stats under the hero (#166) and the pages of the
// Examples collection (#167). It is served under /docs-sitekit/ on the port after the one of the generated site.
const OWN = `http://127.0.0.1:${Number(process.env.E2E_PORT ?? 4401) + 1}`;
const BASE = "/docs-sitekit/";
const PHONES = [
  { name: "320 wide", width: 320, height: 640 },
  { name: "360 wide", width: 360, height: 740 },
  { name: "390 wide", width: 390, height: 844 },
];
/** The pages of the collection, one folder each in `examples/`. */
const EXAMPLES = readdirSync(join(import.meta.dirname, "..", "..", "examples"), {
  withFileTypes: true,
})
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

test.use({ baseURL: OWN });
test.beforeEach(({ page }) => answerGoogleTags(page));

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe("the stats under the hero of the home page", () => {
  test("are the components, the commands, Lighthouse on mobile and the license", async ({
    page,
  }) => {
    await page.goto(BASE);
    const stats = page.locator("dl > div");
    await expect(stats).toHaveCount(4);
    await expect(stats.locator("dt")).toHaveText([
      "Components",
      "CLI commands",
      "Lighthouse on mobile",
      "License",
    ]);
    await expect(stats.locator("dd:first-of-type")).toHaveText(["20", "5", "100", "MIT"]);
  });

  for (const { name, width, height } of PHONES) {
    test(`do not push the page sideways at ${name}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto(BASE);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  }
});

test.describe("the pages of the Examples collection", () => {
  test("are all in the index, and each one is a page of the site", async ({ page }) => {
    expect(EXAMPLES.length).toBeGreaterThanOrEqual(5);
    await page.goto(`${BASE}examples/`);
    for (const slug of EXAMPLES) {
      await expect(page.locator(`main a[href="${BASE}examples/${slug}/"]`).first()).toBeVisible();
    }
  });

  for (const slug of EXAMPLES) {
    test(`${slug}: shows its config as a code block, and keeps the page inside the screen`, async ({
      page,
    }) => {
      for (const { width, height } of PHONES) {
        await page.setViewportSize({ width, height });
        await page.goto(`${BASE}examples/${slug}/`);
        await expect(page.locator("h1")).toHaveCount(1);
        await expect(page.locator("pre").first()).toBeVisible();
        await expect(page.getByText("sitekit.config.json").first()).toBeVisible();
        expect(await overflow(page)).toBeLessThanOrEqual(0);
      }
    });
  }

  test("are in llms.txt, under Optional, with a Markdown copy each", async ({ request }) => {
    const text = await (await request.get(`${BASE}llms.txt`)).text();
    const optional = text.indexOf("## Optional");
    expect(optional).toBeGreaterThan(-1);
    for (const slug of EXAMPLES) {
      expect(text.slice(optional)).toContain(`${BASE}examples/${slug}/)`);
      expect((await request.get(`${BASE}examples/${slug}/index.html.md`)).ok()).toBe(true);
    }
  });
});
