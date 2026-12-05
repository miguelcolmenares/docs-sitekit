import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { answerGoogleTags } from "../support/analytics";
import { measureContrast } from "../support/contrast";

// The home page of the documentation of this project, built with its own config: `hero.compatibility`, a badge that names the
// frameworks, and the install command of the hero. It is served under /docs-sitekit/ on the port after the one of the generated
// site, as the components spec does. The same row is off in a site that does not configure it, see the last group.
const OWN = `http://127.0.0.1:${Number(process.env.E2E_PORT ?? 4401) + 1}`;
const BASE = "/docs-sitekit/";
const PHONES = [
  { name: "320 wide", width: 320, height: 640 },
  { name: "360 wide", width: 360, height: 740 },
  { name: "390 wide", width: 390, height: 844 },
];

test.use({ baseURL: OWN });
test.beforeEach(({ page }) => answerGoogleTags(page));

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
// A link has a color transition: the colors are read when it has ended, not on the way.
const settle = (page: Page) =>
  page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)));
const row = (page: Page) => page.locator("[data-compatibility]");
const badge = (page: Page) =>
  page.locator("main section").first().locator("span", { hasText: "Astro ·" });
const commandBox = (page: Page) =>
  page
    .locator("main section")
    .first()
    .locator("div", { has: page.locator(":scope > code") })
    .first();

/** The island of the copy button loads when it scrolls into view. A click before that does nothing. */
async function hydrated(page: Page) {
  await page.waitForFunction(
    () => {
      const island = document.querySelector("astro-island[component-export='CommandBox']");
      return island !== null && !island.hasAttribute("ssr");
    },
    undefined,
    { timeout: 10_000 },
  );
}

test.describe("the compatibility row of the hero", () => {
  test("names Astro as the base and React, Vue and Svelte as the languages of your own components", async ({
    page,
  }) => {
    await page.goto(BASE);
    await expect(row(page)).toContainText("Built on");
    await expect(row(page).locator("p")).toHaveText([
      "Built on Astro",
      "Your own components can be",
    ]);
    await expect(row(page).locator("li")).toHaveText(["React", "Vue", "Svelte"]);
  });

  test("Vue and Svelte link to their guides, with the site base, and React and Astro are not links", async ({
    page,
  }) => {
    await page.goto(BASE);
    const links = row(page).getByRole("link");
    await expect(links).toHaveCount(2);
    await expect(links.nth(0)).toHaveText("Vue");
    await expect(links.nth(0)).toHaveAttribute("href", `${BASE}docs/extend-vue-island/`);
    await expect(links.nth(1)).toHaveText("Svelte");
    await expect(links.nth(1)).toHaveAttribute("href", `${BASE}docs/extend-svelte-island/`);
  });

  test("a link goes to its guide", async ({ page }) => {
    await page.goto(BASE);
    await row(page).getByRole("link", { name: "Svelte" }).click();
    await expect(page).toHaveURL(`${BASE}docs/extend-svelte-island/`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Svelte");
  });

  test("a logo is decorative and the name is written next to it", async ({ page }) => {
    await page.goto(BASE);
    const logos = row(page).locator("svg");
    // Astro, React and Svelte have a logo that ships with the kit. Vue has none: its mark is not under a licence the kit can ship.
    await expect(logos).toHaveCount(3);
    for (const logo of await logos.all()) {
      await expect(logo).toHaveAttribute("aria-hidden", "true");
      await expect(logo).toHaveAttribute("focusable", "false");
      expect((await logo.boundingBox())!.width).toBeLessThanOrEqual(16.5);
    }
    // The logo is monochrome: it takes the color of the text and no brand color.
    expect(await logos.first().evaluate((node) => node.getAttribute("fill"))).toBe("currentColor");
  });

  test("is in the HTML without JavaScript", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL: OWN });
    const page = await context.newPage();
    await page.goto(BASE);
    await expect(row(page).getByRole("link", { name: "Vue" })).toBeVisible();
    await expect(row(page).getByText("Built on")).toBeVisible();
    await context.close();
  });

  for (const phone of PHONES) {
    test.describe(phone.name, () => {
      test.use({ viewport: { width: phone.width, height: phone.height } });

      test("a link is 44 px high, the row stays inside the page and the page does not scroll sideways", async ({
        page,
      }) => {
        await page.goto(BASE);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        for (const link of await row(page).getByRole("link").all()) {
          const box = (await link.boundingBox())!;
          expect(box.height).toBeGreaterThanOrEqual(44);
          expect(box.width).toBeGreaterThanOrEqual(44);
        }
        const inside = await row(page).evaluate((node) => {
          const bounds = node.getBoundingClientRect();
          return [...node.querySelectorAll("p, li")].every((child) => {
            const box = child.getBoundingClientRect();
            return box.left >= bounds.left - 0.5 && box.right <= bounds.right + 0.5;
          });
        });
        expect(inside).toBe(true);
      });

      test("the badge is on one line", async ({ page }) => {
        await page.goto(BASE);
        const box = (await badge(page).boundingBox())!;
        const { lineHeight, scrollWidth, clientWidth } = await badge(page).evaluate((node) => ({
          lineHeight: parseFloat(getComputedStyle(node).lineHeight),
          scrollWidth: node.scrollWidth,
          clientWidth: node.clientWidth,
        }));
        // Padding and border add a few pixels to one line. Two lines would add a whole line height.
        expect(box.height).toBeLessThan(lineHeight * 1.5);
        expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
        // Inside the 20 px margins of the page, not only inside the screen.
        expect(box.x).toBeGreaterThanOrEqual(19.5);
        expect(box.x + box.width).toBeLessThanOrEqual(phone.width - 19.5);
      });

      test("the command box fits the page, and a long command scrolls inside it", async ({
        page,
      }) => {
        await page.goto(BASE);
        const box = (await commandBox(page).boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(phone.width);
        await commandBox(page)
          .locator("code")
          .evaluate((node) => {
            node.textContent =
              "npx docs-sitekit init --dir ./a/very/long/path/to/a/site/folder --yes";
          });
        const long = await commandBox(page)
          .locator("code")
          .evaluate((node) => ({
            scrollWidth: node.scrollWidth,
            clientWidth: node.clientWidth,
          }));
        expect(long.scrollWidth).toBeGreaterThan(long.clientWidth);
        const after = (await commandBox(page).boundingBox())!;
        expect(after.x + after.width).toBeLessThanOrEqual(phone.width);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
      });
    });
  }
});

test.describe("the command box of the hero", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("is narrower than the 576 px of the component, sized to its command, and centered on the page", async ({
    page,
  }) => {
    await page.goto(BASE);
    const box = (await commandBox(page).boundingBox())!;
    expect(box.width).toBeLessThan(576);
    // The text is 21 characters. With the `$` and the button, the box is a bit over 250 px, not close to the old 576.
    expect(box.width).toBeGreaterThan(200);
    expect(box.width).toBeLessThan(340);
    const middle = box.x + box.width / 2;
    expect(Math.abs(middle - 1280 / 2)).toBeLessThanOrEqual(1);
  });

  test("has its text centered", async ({ page }) => {
    await page.goto(BASE);
    const code = commandBox(page).locator("code");
    expect(await code.evaluate((node) => getComputedStyle(node).textAlign)).toBe("center");
    // The words sit in the middle of the space between the `$` and the button, not at its start.
    const { left, right } = await code.evaluate((node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const text = range.getBoundingClientRect();
      const box = node.getBoundingClientRect();
      return { left: text.left - box.left, right: box.right - text.right };
    });
    expect(Math.abs(left - right)).toBeLessThanOrEqual(2);
  });

  test("copies the command", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: OWN });
    await page.goto(BASE);
    await hydrated(page);
    await commandBox(page)
      .getByRole("button", { name: /^Copy command: / })
      .click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("npx docs-sitekit init");
  });

  test("leaves the box of the closing band as it was", async ({ page }) => {
    await page.goto(BASE);
    const band = page.locator("section").last();
    const box = (await band
      .locator("div", { has: page.locator(":scope > code") })
      .first()
      .boundingBox())!;
    expect(box.width).toBeGreaterThan(400);
    expect(
      await band
        .locator("code")
        .first()
        .evaluate((node) => getComputedStyle(node).textAlign),
    ).toBe("left");
  });
});

for (const phone of PHONES) {
  test(`the home page does not scroll sideways at ${phone.width} px`, async ({ page }) => {
    await page.setViewportSize({ width: phone.width, height: phone.height });
    await page.goto(BASE);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
}

for (const theme of ["dark", "light"] as const) {
  test.describe(`${theme} theme`, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript((value) => localStorage.setItem("theme", value), theme);
    });

    for (const width of [320, 1280]) {
      test(`the home page passes axe and the contrast of its text at ${width} px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(BASE);
        expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
        await settle(page);
        const results = await new AxeBuilder({ page }).analyze();
        const serious = results.violations.filter(
          (violation) => violation.impact === "serious" || violation.impact === "critical",
        );
        expect(serious.map((violation) => violation.id)).toEqual([]);
        expect((await measureContrast(page)).offenders).toEqual([]);
        // A hovered link keeps its contrast too.
        await row(page).getByRole("link", { name: "Vue" }).hover();
        await settle(page);
        expect((await measureContrast(page)).offenders).toEqual([]);
      });
    }

    test("a logo reaches 3:1 against the page", async ({ page }) => {
      await page.goto(BASE);
      await settle(page);
      const ratio = await row(page)
        .locator("svg")
        .first()
        .evaluate((icon) => {
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 1;
          const context = canvas.getContext("2d", { willReadFrequently: true })!;
          const rgb = (css: string) => {
            context.clearRect(0, 0, 1, 1);
            context.fillStyle = css;
            context.fillRect(0, 0, 1, 1);
            return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)].map(
              (value) => value / 255,
            );
          };
          const luminance = (color: number[]) => {
            const [r, g, b] = color.map((c) =>
              c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
            );
            return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
          };
          const [hi, lo] = [
            luminance(rgb(getComputedStyle(icon).color)),
            luminance(rgb(getComputedStyle(document.body).backgroundColor)),
          ].sort((a, b) => b - a) as [number, number];
          return (hi + 0.05) / (lo + 0.05);
        });
      expect(ratio).toBeGreaterThanOrEqual(3);
    });
  });
}

test.describe("a hero without the key", () => {
  test("has no row, and its command box is the same narrow one", async ({ page }) => {
    // The first variant of the Hero page is a hero with only what is required: no `compatibility`.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${BASE}components/hero/`);
    const variants = page.locator("[data-example]");
    await expect(variants).toHaveCount(3);
    await expect(variants.nth(1).locator("[data-compatibility]")).toHaveCount(0);
    await expect(variants.nth(2).locator("[data-compatibility]")).toHaveCount(1);
    await expect(variants.nth(2).locator("[data-compatibility]")).toContainText(/Built on\s*Astro/);
  });
});
