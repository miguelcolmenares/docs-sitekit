import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { measureContrast } from "../support/contrast";

// The default of the docs menu, `collections[].menu`. This is the generated site built a second time, with the
// tutorials collection set to `"hidden"` (see step 5d of verify-package) and docs left as it is, which is `"shown"`.
// It is served under `/widget/` on the port after the one of the project site, as nav-base.spec.ts has it.
const NAV = `http://127.0.0.1:${Number(process.env.E2E_PORT ?? 4401) + 2}`;
const BASE = "/widget/";
/** A page of a collection that starts without the menu, and one of a collection that shows it. */
const HIDDEN = `${BASE}tutorials/first-steps/`;
const OTHER_HIDDEN = `${BASE}tutorials/code-blocks/`;
const SHOWN = `${BASE}docs/guide/`;

test.use({ baseURL: NAV });

const menuButton = (page: Page) => page.locator('[data-sidebar-toggle="menu"]');
const menu = (page: Page) => page.locator("#docs-menu");
const attribute = (page: Page) =>
  page.evaluate(() => document.documentElement.getAttribute("data-docs-menu"));
const saved = (page: Page) => page.evaluate(() => localStorage.getItem("docs-menu"));
const proseWidth = (page: Page) =>
  page.locator("[data-prose]").evaluate((node) => node.getBoundingClientRect().width);
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const settled = (page: Page) =>
  page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)));
/** Saves the choice of a visitor before the page runs, on every navigation of this page. */
const chose = (page: Page, value: string) =>
  page.addInitScript((choice) => localStorage.setItem("docs-menu", choice), value);

test.describe("the docs menu default on a desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("a cold visit to a collection that hides the menu shows the text with the button to bring it back", async ({
    page,
  }) => {
    await page.goto(HIDDEN);
    expect(await saved(page)).toBeNull();
    expect(await attribute(page)).toBe("hidden");
    await expect(menu(page)).toBeHidden();
    for (const link of await menu(page).locator("a").all()) await expect(link).toBeHidden();
    await expect(menuButton(page)).toBeVisible();
    await expect(menuButton(page)).toHaveAccessibleName("Show the docs menu");
    await expect(menuButton(page)).toHaveAttribute("aria-expanded", "false");
    await expect(menuButton(page)).toHaveAttribute("aria-controls", "docs-menu");
    const box = (await menuButton(page).boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  });

  test("a cold visit to a collection that shows the menu is as before", async ({ page }) => {
    await page.goto(SHOWN);
    expect(await attribute(page)).toBeNull();
    await expect(menu(page)).toBeVisible();
    await expect(menuButton(page)).toHaveAccessibleName("Hide the docs menu");
    await expect(menuButton(page)).toHaveAttribute("aria-expanded", "true");
  });

  test("the way to the other pages stays: breadcrumbs, Previous and Next, and the button", async ({
    page,
  }) => {
    await page.goto(HIDDEN);
    await expect(menu(page)).toBeHidden();
    const crumbs = page.getByRole("navigation", { name: "breadcrumb" });
    await expect(crumbs.getByRole("link", { name: "Tutorials" })).toBeVisible();
    const around = page.getByRole("navigation", { name: "Previous and next" });
    await expect(around.getByRole("link").first()).toBeVisible();
  });

  test("a visitor who chose to show the menu keeps it, where the default is hidden", async ({
    page,
  }) => {
    await chose(page, "shown");
    await page.goto(HIDDEN);
    expect(await attribute(page)).toBeNull();
    await expect(menu(page)).toBeVisible();
    await expect(menuButton(page)).toHaveAccessibleName("Hide the docs menu");
  });

  test("a visitor who chose to hide the menu keeps it, where the default is shown and where it is hidden", async ({
    page,
  }) => {
    await chose(page, "hidden");
    await page.goto(SHOWN);
    expect(await attribute(page)).toBe("hidden");
    await expect(menu(page)).toBeHidden();
    await expect(menuButton(page)).toHaveAccessibleName("Show the docs menu");
    await page.goto(HIDDEN);
    expect(await attribute(page)).toBe("hidden");
    await expect(menu(page)).toBeHidden();
  });

  test("the button brings the menu back, saves the choice, and the choice holds on the next page of the collection", async ({
    page,
  }) => {
    await page.goto(HIDDEN);
    const before = await proseWidth(page);
    await menuButton(page).click();
    await expect(menu(page)).toBeVisible();
    await expect(menuButton(page)).toHaveAccessibleName("Hide the docs menu");
    await expect(menuButton(page)).toHaveAttribute("aria-expanded", "true");
    expect(await saved(page)).toBe("shown");
    // The column moves over 200 ms, so the width is read until it has settled.
    await expect.poll(() => proseWidth(page)).toBeLessThan(before);
    await page.reload();
    await expect(menu(page)).toBeVisible();
    await page.goto(OTHER_HIDDEN);
    await expect(menu(page)).toBeVisible();
    await menuButton(page).click();
    await expect(menu(page)).toBeHidden();
    expect(await saved(page)).toBe("hidden");
  });

  test("the choice is one key for the whole site: showing it in one collection shows it in the other", async ({
    page,
  }) => {
    await page.goto(HIDDEN);
    await menuButton(page).click();
    await page.goto(SHOWN);
    await expect(menu(page)).toBeVisible();
    await menuButton(page).click();
    await page.goto(HIDDEN);
    await expect(menu(page)).toBeHidden();
  });

  test("the keyboard works on a menu that starts hidden, with a visible focus", async ({
    page,
  }) => {
    await page.goto(HIDDEN);
    await menuButton(page).focus();
    await expect(menuButton(page)).toBeFocused();
    const ring = await menuButton(page).evaluate((node) => {
      const style = getComputedStyle(node);
      return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
    });
    expect(ring.style).not.toBe("none");
    expect(ring.width).toBeGreaterThanOrEqual(2);
    await page.keyboard.press("Enter");
    await expect(menu(page)).toBeVisible();
    await expect(menuButton(page)).toBeFocused();
  });

  test("with storage blocked the default still applies, and the choice holds for the page", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const blocked = () => {
        throw new Error("blocked");
      };
      Storage.prototype.getItem = blocked;
      Storage.prototype.setItem = blocked;
      Storage.prototype.removeItem = blocked;
    });
    await page.goto(HIDDEN);
    await expect(menu(page)).toBeHidden();
    await menuButton(page).click();
    await expect(menu(page)).toBeVisible();
    await page.goto(SHOWN);
    await expect(menu(page)).toBeVisible();
  });

  test("the index of the collection has no menu, with either default", async ({ page }) => {
    for (const index of [`${BASE}tutorials/`, `${BASE}docs/`]) {
      await page.goto(index);
      await expect(menu(page)).toHaveCount(0);
      await expect(menuButton(page)).toHaveCount(0);
    }
  });
});

test.describe("the first paint of a collection that starts without the menu", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("the attribute is on <html> before the first paint, and the text does not move afterwards", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const state = {
        attributeAt: null as number | null,
        paintAt: null as number | null,
        first: null as { x: number; width: number } | null,
      };
      (window as unknown as { __menu: typeof state }).__menu = state;
      new MutationObserver(() => {
        if (state.attributeAt === null && document.documentElement.hasAttribute("data-docs-menu")) {
          state.attributeAt = performance.now();
        }
      }).observe(document, {
        attributes: true,
        subtree: true,
        attributeFilter: ["data-docs-menu"],
      });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.name === "first-paint" && state.paintAt === null)
            state.paintAt = entry.startTime;
        }
      }).observe({ type: "paint", buffered: true });
      // The text column in the first frame that the page draws.
      const sample = () => {
        const prose = document.querySelector("[data-prose]");
        if (!prose) return void requestAnimationFrame(sample);
        const box = prose.getBoundingClientRect();
        state.first = { x: box.x, width: box.width };
      };
      document.addEventListener("DOMContentLoaded", () => requestAnimationFrame(sample));
    });
    await page.goto(HIDDEN);
    await page.waitForFunction(
      () => (window as unknown as { __menu: { paintAt: number | null } }).__menu.paintAt !== null,
    );
    await page.waitForFunction(
      () => (window as unknown as { __menu: { first: unknown } }).__menu.first !== null,
    );
    await settled(page);
    const state = await page.evaluate(
      () =>
        (
          window as unknown as {
            __menu: {
              attributeAt: number | null;
              paintAt: number;
              first: { x: number; width: number };
            };
          }
        ).__menu,
    );
    expect(state.attributeAt, "the attribute was never set").not.toBeNull();
    expect(state.attributeAt!).toBeLessThanOrEqual(state.paintAt);
    const last = await page.locator("[data-prose]").evaluate((node) => ({
      x: node.getBoundingClientRect().x,
      width: node.getBoundingClientRect().width,
    }));
    expect(Math.abs(last.x - state.first.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(last.width - state.first.width)).toBeLessThanOrEqual(1);
  });
});

for (const [name, width, height] of [
  ["320", 320, 640],
  ["360", 360, 740],
  ["390", 390, 844],
] as const) {
  test.describe(`a phone, ${name} wide: the setting changes nothing`, () => {
    test.use({ viewport: { width, height } });

    for (const [label, route] of [
      ["hidden by default", HIDDEN],
      ["shown by default", SHOWN],
    ] as const) {
      test(`${label}: no menu, no button, no horizontal scroll`, async ({ page }) => {
        await page.goto(route);
        await expect(menu(page)).toBeHidden();
        await expect(menuButton(page)).toBeHidden();
        expect(await overflow(page)).toBeLessThanOrEqual(0);
      });
    }

    test("the text is as wide with the menu chosen shown as with the default hidden", async ({
      page,
    }) => {
      await page.goto(HIDDEN);
      const byDefault = await proseWidth(page);
      await page.evaluate(() => localStorage.setItem("docs-menu", "shown"));
      await page.reload();
      await settled(page);
      expect(Math.abs((await proseWidth(page)) - byDefault)).toBeLessThanOrEqual(0.5);
      expect(byDefault).toBeLessThanOrEqual(width);
    });
  });
}

test.describe("the docs menu default at lg, where the menu first appears", () => {
  test.use({ viewport: { width: 1024, height: 800 } });

  test("the button is there, 44 px, and the page does not scroll sideways", async ({ page }) => {
    await page.goto(HIDDEN);
    await expect(menu(page)).toBeHidden();
    await expect(menuButton(page)).toBeVisible();
    const box = (await menuButton(page).boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
});

test.describe("the docs menu default without JavaScript", () => {
  test("the menu is shown and there is no button, on a collection that hides it by default", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      baseURL: NAV,
      javaScriptEnabled: false,
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();
    await page.goto(HIDDEN);
    await expect(menu(page)).toBeVisible();
    for (const link of await menu(page).locator("a").all()) await expect(link).toBeVisible();
    await expect(menuButton(page)).toBeHidden();
    await context.close();
  });
});

for (const theme of ["dark", "light"]) {
  for (const [name, width, height] of [
    ["320", 320, 640],
    ["390", 390, 844],
    ["desktop", 1440, 900],
  ] as const) {
    test.describe(`a menu that starts hidden, ${theme} theme, ${name} wide`, () => {
      test.use({ viewport: { width, height } });

      test("axe and the contrast meter find nothing, and nothing scrolls sideways", async ({
        page,
      }) => {
        await page.addInitScript((value) => localStorage.setItem("theme", value), theme);
        await page.goto(HIDDEN);
        await settled(page);
        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"])
          .analyze();
        expect(results.violations.map((violation) => violation.id)).toEqual([]);
        const { offenders } = await measureContrast(page);
        expect(offenders).toEqual([]);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
      });
    });
  }
}
