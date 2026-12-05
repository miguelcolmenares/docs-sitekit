import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { measureContrast } from "../support/contrast";

// The Svelte flavor, with ToneBadge as its only component in Svelte (task #146 of the plan #142). verify-package.mjs, section 5g,
// applies the flavor to a site made by `init`, adds the fixture page `flavor-tone-badge` and builds it. The page shows the
// same six badges twice: first the Svelte component, which `{ ToneBadge }` reaches from a path with no extension, then the
// React file, named with its extension. What the browser gets must be the same for both.
//
// The site is a repository called `flavor-svelte`, served under /flavor-svelte/ on the eighth port after the one of the generated site
// (the recipes of #143 use the sixth and #145 the seventh).
const SITE = `http://127.0.0.1:${Number(process.env.E2E_PORT ?? 4401) + 8}`;
const BASE = "/flavor-svelte/";
const PAGE = `${BASE}flavor-tone-badge/`;
const WIDTHS = [320, 360, 390, 1280];

test.use({ baseURL: SITE });

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const theme = (page: Page, value: "dark" | "light") =>
  page.addInitScript((chosen) => localStorage.setItem("theme", chosen), value);
// A color transition is not a color: the colors are read when it has ended.
const settle = (page: Page) =>
  page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)));

/** What a list of badges is, without the comments that Svelte leaves for a false `{#if}` and around a snippet. */
const shapeOf = (page: Page, list: "svelte" | "react") =>
  page.locator(`[data-flavor-list="${list}"]`).evaluate((root) => {
    type Shape = string | { tag: string; attrs: [string, string][]; children: Shape[] };
    const shape = (node: Node): Shape[] => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent?.trim();
        return text ? [text] : [];
      }
      if (!(node instanceof Element)) return [];
      return [
        {
          tag: node.tagName.toLowerCase(),
          attrs: [...node.attributes]
            .map((attribute): [string, string] => [attribute.name, attribute.value])
            .sort(([a], [b]) => (a < b ? -1 : 1)),
          children: [...node.childNodes].flatMap(shape),
        },
      ];
    };
    return [...root.children].flatMap(shape);
  });

/** The colors of every badge of a list, as the browser computes them. */
const colorsOf = (page: Page, list: "svelte" | "react") =>
  page.locator(`[data-flavor-list="${list}"] > span`).evaluateAll((badges) =>
    badges.map((badge) => {
      const style = getComputedStyle(badge);
      const dot = badge.querySelector("span");
      return {
        color: style.color,
        background: style.backgroundColor,
        border: style.borderTopColor,
        dot: dot ? getComputedStyle(dot).backgroundColor : null,
      };
    }),
  );

test.describe("ToneBadge written in Svelte", () => {
  test("is the same element tree as the React badge: same tags, classes, attributes and text", async ({
    page,
  }) => {
    await page.goto(PAGE);
    const svelte = await shapeOf(page, "svelte");
    const react = await shapeOf(page, "react");
    expect(svelte).toHaveLength(6);
    expect(svelte).toEqual(react);
  });

  test("keeps the contract of the props: tone picks the classes, dot adds a hidden dot, className is added last", async ({
    page,
  }) => {
    await page.goto(PAGE);
    const badges = page.locator('[data-flavor-list="svelte"] > span');
    await expect(badges).toHaveText([
      "neutral",
      "brand",
      "success",
      "warn",
      "Published, with a class",
      "Draft",
    ]);
    // The default tone is neutral, and with no `dot` there is no dot.
    await expect(badges.nth(0)).toHaveClass(/border-border-strong bg-surface-2 text-fg-muted/);
    await expect(badges.nth(0).locator("span")).toHaveCount(0);
    for (const [index, tone] of [
      [1, "brand"],
      [2, "success"],
      [3, "warn"],
    ] as const) {
      await expect(badges.nth(index)).toHaveClass(
        new RegExp(`border-${tone}/30 bg-${tone}/10 text-${tone}`),
      );
      const dot = badges.nth(index).locator("span");
      await expect(dot).toHaveCount(1);
      await expect(dot).toHaveAttribute("aria-hidden", "true");
      await expect(dot).toHaveClass(new RegExp(`size-1.5 rounded-full bg-${tone}`));
    }
    // `className` comes after the classes of the tone, and the `dot` is on only for the badges that asked.
    const classes = await badges.nth(4).getAttribute("class");
    expect(classes?.endsWith(" mb-2")).toBe(true);
    await expect(badges.nth(5).locator("span")).toHaveCount(0);
    await expect(badges.nth(5)).toHaveClass(/border-warn\/30 bg-warn\/10 text-warn/);
  });

  test("is drawn by a layout that passes `className` to it: the badge of the hero on the home page", async ({
    page,
  }) => {
    await page.goto(BASE);
    const badge = page.locator("span.rounded-full.mb-8").first();
    await expect(badge).toBeVisible();
    await expect(badge).toHaveText("Svelte components");
    await expect(badge).toHaveClass(/border-border-strong bg-surface-2 text-fg-muted/);
    await expect(badge.locator("span[aria-hidden='true']")).toHaveCount(1);
  });

  test("is in the HTML that the server sends: no script runs for the badges, and none of them is an island", async ({
    browser,
  }) => {
    const context = await browser.newContext({ baseURL: SITE, javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(PAGE);
    for (const list of ["svelte", "react"]) {
      const badges = page.locator(`[data-flavor-list="${list}"] > span`);
      await expect(badges).toHaveCount(6);
      await expect(badges.first()).toBeVisible();
      await expect(page.locator(`[data-flavor-list="${list}"] astro-island`)).toHaveCount(0);
    }
    await expect(page.locator('[data-flavor-list="svelte"] > span').nth(1)).toHaveText("brand");
    await context.close();
  });

  test("sends no Svelte to the browser and makes no request to another host", async ({ page }) => {
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.url()));
    const bodies: string[] = [];
    page.on("response", async (response) => {
      if (response.url().endsWith(".js")) bodies.push(await response.text());
    });
    await page.goto(PAGE);
    await page.waitForLoadState("networkidle");
    expect(requests.filter((url) => !url.startsWith(SITE))).toEqual([]);
    expect(bodies.length).toBeGreaterThan(0);
    expect(
      bodies.filter((text) => /__svelte|svelte\.dev\/e\/|svelte\/internal/.test(text)),
    ).toEqual([]);
  });

  for (const width of WIDTHS) {
    test(`fits at ${width}px: no horizontal scroll and every badge inside the window`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(PAGE);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      const rights = await page
        .locator("[data-flavor-list] > span")
        .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().right));
      expect(rights).toHaveLength(12);
      for (const right of rights) expect(right).toBeLessThanOrEqual(width);
      // The two lists wrap the same way: each Svelte badge is as wide and as high as its React twin.
      const sizes = await page.locator("[data-flavor-list] > span").evaluateAll((nodes) =>
        nodes.map((node) => {
          const box = node.getBoundingClientRect();
          return [Math.round(box.width), Math.round(box.height)];
        }),
      );
      expect(sizes.slice(0, 6)).toEqual(sizes.slice(6));
    });
  }

  for (const value of ["dark", "light"] as const) {
    for (const width of [320, 1280]) {
      test(`reaches WCAG AA in the ${value} theme at ${width}px, and has the colors of the React badge`, async ({
        page,
      }) => {
        await theme(page, value);
        await page.setViewportSize({ width, height: 900 });
        await page.goto(PAGE);
        expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(value);
        await settle(page);
        const { offenders, uncertain, checked } = await measureContrast(page);
        expect(checked).toBeGreaterThan(10);
        expect(offenders).toEqual([]);
        expect(uncertain.filter((entry) => entry.includes("inline-flex"))).toEqual([]);
        const svelte = await colorsOf(page, "svelte");
        expect(svelte).toEqual(await colorsOf(page, "react"));
        // Four tones, four different colors of text: a status is not told by one color alone, and here it has its word too.
        expect(new Set(svelte.slice(0, 4).map((badge) => badge.color)).size).toBe(4);
      });
    }

    test(`has no accessibility violation in the ${value} theme`, async ({ page }) => {
      await theme(page, value);
      await page.goto(PAGE);
      await settle(page);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((violation) => violation.id)).toEqual([]);
    });
  }
});
