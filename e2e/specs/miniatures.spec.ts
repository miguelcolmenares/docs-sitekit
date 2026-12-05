import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { gzipSync } from "node:zlib";
import { PAGES } from "../../template/src/examples/catalog";
import { answerGoogleTags } from "../support/analytics";
import { measureContrast } from "../support/contrast";

// The miniatures in the cards of the index at /components/, on the documentation site of this project, which
// verify-package builds and serves on the port after the one of the generated site.
const OWN = `http://127.0.0.1:${Number(process.env.E2E_PORT ?? 4401) + 1}`;
const BASE = "/docs-sitekit";
const INDEX = `${BASE}/components/`;

test.use({ baseURL: OWN });
test.beforeEach(({ page }) => answerGoogleTags(page));

const WITH = PAGES.filter((page) => page.miniature !== null);
const WITHOUT = PAGES.filter((page) => page.miniature === null);
const WIDTHS = [
  { width: 320, tile: 56 },
  { width: 360, tile: 56 },
  { width: 390, tile: 56 },
  { width: 1280, tile: 80 },
] as const;

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const settle = (page: Page) =>
  page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)));
const tiles = (page: Page) => page.locator("[data-miniature]");

test.describe("the miniatures of the index of the components", () => {
  test("show the example in the tile of each card that has one, and the icon on the others", async ({
    page,
  }) => {
    await page.goto(INDEX);
    await expect(tiles(page)).toHaveCount(WITH.length);
    const cards = await page.evaluate(() =>
      [...document.querySelectorAll("main section a.group:not([inert] *)")].map((card) => ({
        href: card.getAttribute("href"),
        miniature:
          card.parentElement?.querySelector(":scope > [aria-hidden] [data-miniature]") !== null,
        icon: card.querySelector('span[aria-hidden="true"] svg') !== null,
      })),
    );
    expect(cards).toHaveLength(PAGES.length);
    for (const spec of PAGES) {
      const card = cards.find(
        (candidate) => candidate.href === `${BASE}/components/${spec.name}/`,
      )!;
      expect(card.miniature, spec.name).toBe(spec.miniature !== null);
      expect(card.icon, `the icon of ${spec.name} stays under the miniature or alone`).toBe(true);
    }
    expect(WITHOUT.map((spec) => spec.name).sort()).toEqual(
      ["catalog-filter", "command-box", "source-to-html"].sort(),
    );
  });

  test("ships no script for them: no island, and no script that the index of the docs does not have", async ({
    request,
  }) => {
    const html = await (await request.get(INDEX)).text();
    const reference = await (await request.get(`${BASE}/docs/`)).text();
    expect(html).not.toContain("astro-island");
    expect(html).not.toContain("astro-slot");
    const sources = (text: string) =>
      [...text.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]);
    for (const source of sources(html)) expect(sources(reference)).toContain(source);
    // No script of the page is inside a miniature, and no hydration attribute is left in the markup.
    expect(html).not.toMatch(/client:|component-url|renderer-url/);
  });

  test("makes the same request to no other host, and loads no script of its own", async ({
    page,
  }) => {
    const requests: string[] = [];
    page.on("request", (request) => requests.push(new URL(request.url()).host));
    await page.goto(INDEX);
    await page.waitForLoadState("networkidle");
    const scripts = await page.locator("[data-miniature] script").count();
    expect(scripts).toBe(0);
    expect(requests.filter((host) => host !== new URL(OWN).host && !/google/.test(host))).toEqual(
      [],
    );
  });

  test("has no duplicated id on the page", async ({ page }) => {
    await page.goto(INDEX);
    const duplicated = await page.evaluate(() => {
      const ids = [...document.querySelectorAll("[id]")].map((element) => element.id);
      return ids.filter((id, index) => ids.indexOf(id) !== index);
    });
    expect(duplicated).toEqual([]);
  });

  test("are decoration: hidden from a screen reader, inert, and with no tab stop", async ({
    page,
  }) => {
    await page.goto(INDEX);
    const state = await page.evaluate(() =>
      [...document.querySelectorAll("[data-miniature]")].map((tile) => {
        const overlay = tile.parentElement!;
        const focusable = tile.querySelectorAll(
          "a[href], button, input, select, textarea, summary, [tabindex], [contenteditable]",
        ).length;
        return {
          hidden: overlay.getAttribute("aria-hidden"),
          inert: overlay.inert,
          events: getComputedStyle(overlay).pointerEvents,
          focusable,
        };
      }),
    );
    for (const item of state) {
      expect(item.hidden).toBe("true");
      expect(item.inert).toBe(true);
      expect(item.events).toBe("none");
    }
    // The tree has the cards and nothing of the miniatures: the text of the first one is not in it.
    const tree = await page.locator("main").ariaSnapshot();
    expect(tree).not.toContain("Save changes");
    expect(tree).not.toContain("Published");
    // Tab through the whole page: the focus never lands inside a miniature, and goes once to each card.
    const visited = new Set<string>();
    for (let step = 0; step < 120; step++) {
      await page.keyboard.press("Tab");
      const where = await page.evaluate(() => {
        const element = document.activeElement as HTMLElement;
        return {
          inside: element.closest("[data-miniature]") !== null,
          href: element.closest("main") ? element.getAttribute("href") : null,
        };
      });
      expect(where.inside).toBe(false);
      if (where.href) visited.add(where.href);
    }
    expect([...visited].sort()).toEqual(
      PAGES.map((spec) => `${BASE}/components/${spec.name}/`).sort(),
    );
  });

  test("follow the link of the card on a click, also over a link that the example draws", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    for (const name of ["button", "item-card", "hero"]) {
      await page.goto(INDEX);
      const tile = page
        .locator(`main section a[href="${BASE}/components/${name}/"]:not([inert] *)`)
        .locator("xpath=..")
        .locator("[data-miniature]");
      // A real click at the middle of the tile: the miniature takes no pointer events, so the link under it gets them.
      // `locator.click()` would wait for an element that takes them, so the mouse is used.
      await tile.evaluate((element) => element.scrollIntoView({ block: "center" }));
      const box = (await tile.boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(page).toHaveURL(`${OWN}${BASE}/components/${name}/`);
    }
  });

  test("shows them without JavaScript", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL: OWN });
    const page = await context.newPage();
    await page.goto(INDEX);
    await expect(tiles(page)).toHaveCount(WITH.length);
    await expect(tiles(page).first()).toBeVisible();
    await context.close();
  });

  test("keep the size of the HTML of the index within 110 KB, 70 KB before gzip was worth the pictures", async ({
    request,
  }) => {
    const body = await (await request.get(INDEX)).body();
    // 95.6 KB (13.5 KB gzipped) with the miniatures, 59.8 KB (9.4 KB gzipped) before them.
    expect(body.length).toBeLessThan(110_000);
    expect(gzipSync(body).length).toBeLessThan(16_000);
  });

  for (const { width, tile } of WIDTHS) {
    test.describe(`${width} px wide`, () => {
      test.use({ viewport: { width, height: 900 } });

      test("do not scroll the page sideways, and fill the tile of the card", async ({ page }) => {
        await page.goto(INDEX);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        const boxes = await page.evaluate(() =>
          [...document.querySelectorAll("[data-miniature]")].map((element) => {
            const box = element.getBoundingClientRect();
            const icon = element
              .parentElement!.parentElement!.querySelector('a span[aria-hidden="true"]')!
              .getBoundingClientRect();
            return {
              width: box.width,
              height: box.height,
              dx: Math.abs(box.left - icon.left),
              dy: Math.abs(box.top - icon.top),
            };
          }),
        );
        for (const box of boxes) {
          expect(box.width).toBe(tile);
          expect(box.height).toBe(tile);
          // It lies exactly over the icon tile of the card, which is what it replaces.
          expect(box.dx).toBeLessThanOrEqual(0.5);
          expect(box.dy).toBeLessThanOrEqual(0.5);
        }
      });

      test("are centered in the tile, and the example is not cut", async ({ page }) => {
        await page.goto(INDEX);
        const fits = await page.evaluate(() =>
          [...document.querySelectorAll("[data-miniature]")].map((element) => {
            const tileBox = element.getBoundingClientRect();
            const content = element
              .querySelector("[data-miniature-content]")!
              .getBoundingClientRect();
            return {
              name: element.parentElement!.parentElement!.querySelector("h3")!.textContent,
              left: content.left - tileBox.left,
              top: content.top - tileBox.top,
              right: tileBox.right - content.right,
              bottom: tileBox.bottom - content.bottom,
            };
          }),
        );
        for (const fit of fits) {
          // Inside the tile, with a pixel of rounding, so nothing is cut half way.
          for (const side of [fit.left, fit.top, fit.right, fit.bottom])
            expect(side, fit.name ?? "").toBeGreaterThanOrEqual(-1);
          // Centered, to two pixels.
          expect(Math.abs(fit.left - fit.right), `${fit.name} horizontally`).toBeLessThanOrEqual(2);
          expect(Math.abs(fit.top - fit.bottom), `${fit.name} vertically`).toBeLessThanOrEqual(2);
        }
      });

      test("leave the card as it was: the box of the card is the box of the link", async ({
        page,
      }) => {
        await page.goto(INDEX);
        const boxes = await page.evaluate(() =>
          [...document.querySelectorAll("[data-miniature]")].map((element) => {
            const wrapper = element.parentElement!.parentElement!;
            const link = wrapper.querySelector(":scope > a")!;
            const a = wrapper.getBoundingClientRect();
            const b = link.getBoundingClientRect();
            return [a.width - b.width, a.height - b.height, a.left - b.left, a.top - b.top];
          }),
        );
        for (const box of boxes)
          for (const delta of box) expect(Math.abs(delta)).toBeLessThanOrEqual(0.5);
      });
    });
  }

  for (const theme of ["dark", "light"] as const) {
    for (const { width } of WIDTHS) {
      test(`pass the contrast meter and axe in the ${theme} theme at ${width} px`, async ({
        page,
      }) => {
        await page.addInitScript((value) => localStorage.setItem("theme", value), theme);
        await page.setViewportSize({ width, height: 900 });
        await page.goto(INDEX);
        await settle(page);
        expect((await measureContrast(page)).offenders).toEqual([]);
        const results = await new AxeBuilder({ page }).analyze();
        expect(results.violations.map((violation) => violation.id)).toEqual([]);
      });
    }
  }
});
