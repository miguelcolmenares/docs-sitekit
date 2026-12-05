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

// Batch A of the markup components (task #148 of the plan #142): Icon, SectionHeader, StatRow, PageInfo, FlowDiagram, CommandTable and
// ReferenceTable. verify-package.mjs adds the fixture page `flavor-batch-a`. Each section of it, `data-case`, holds the Svelte
// component in `data-flavor="svelte"` and the React file in `data-flavor="react"`, drawn with the same props. They must give
// the same elements, the same text, the same colors and the same sizes.
const BATCH = `${BASE}flavor-batch-a/`;
const CASES = [
  "icon",
  "section-header",
  "stat-row",
  "page-info",
  "flow-diagram",
  "command-table",
  "reference-table",
] as const;
const inCase = (page: Page, name: string, flavor: "svelte" | "react" = "svelte") =>
  page.locator(`[data-case="${name}"] > [data-flavor="${flavor}"]`);

/**
 * What the children of a wrapper are, without comments. The path data of a lucide icon is compared without spaces:
 * `lucide-react` writes an arc as `0 0 0-2.4` and `@lucide/svelte` as `0 00-2.4`, which is the same shape. `@lucide/svelte`
 * also adds the class `lucide-icon` to every icon, which `lucide-react` does not: it is read out of the comparison, as in
 * the spec of the islands.
 */
const shapeOfCase = (page: Page, name: string, flavor: "svelte" | "react") =>
  inCase(page, name, flavor).evaluate((root) => {
    type Shape = string | { tag: string; attrs: [string, string][]; children: Shape[] };
    const shape = (node: Node): Shape[] => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent?.trim();
        return text ? [text] : [];
      }
      if (!(node instanceof Element)) return [];
      const lucide = node.closest("svg")?.classList.contains("lucide") ?? false;
      return [
        {
          tag: node.tagName.toLowerCase(),
          attrs: [...node.attributes]
            .map((attribute): [string, string] => [
              attribute.name,
              lucide && node.tagName === "path" && attribute.name === "d"
                ? attribute.value.replace(/\s+/g, "")
                : lucide && node.tagName === "svg" && attribute.name === "class"
                  ? attribute.value.replace(/ ?\blucide-icon\b/, "")
                  : attribute.value,
            ])
            .sort(([a], [b]) => (a < b ? -1 : 1)),
          children: [...node.childNodes].flatMap(shape),
        },
      ];
    };
    return [...root.children].flatMap(shape);
  });

/** The colors and the font of every element of a wrapper, in tree order, as the browser computes them. */
const stylesOfCase = (page: Page, name: string, flavor: "svelte" | "react") =>
  inCase(page, name, flavor).evaluate((root) =>
    [...root.querySelectorAll("*")].map((element) => {
      const style = getComputedStyle(element);
      return [
        element.tagName.toLowerCase(),
        style.color,
        style.backgroundColor,
        style.borderTopColor,
        style.fontSize,
        style.fontFamily,
        element.tagName === "svg" ? style.stroke : "",
      ];
    }),
  );

/** The tag, the width and the height of every element of a wrapper, in tree order, rounded. */
const sizesOfCase = (page: Page, name: string, flavor: "svelte" | "react") =>
  inCase(page, name, flavor).evaluate((root) =>
    [...root.querySelectorAll("*")].map((element) => {
      const box = element.getBoundingClientRect();
      return [element.tagName.toLowerCase(), Math.round(box.width), Math.round(box.height)];
    }),
  );

test.describe("Batch A written in Svelte", () => {
  for (const name of CASES) {
    test(`${name}: is the same element tree as the React component, with the same tags, classes, attributes and text`, async ({
      page,
    }) => {
      await page.goto(BATCH);
      const svelte = await shapeOfCase(page, name, "svelte");
      expect(svelte.length).toBeGreaterThan(0);
      expect(svelte).toEqual(await shapeOfCase(page, name, "react"));
    });
  }

  test("Icon: a lucide icon is hidden from assistive technology, or named when it has a label", async ({
    page,
  }) => {
    await page.goto(BATCH);
    const icons = inCase(page, "icon").locator("svg");
    await expect(icons).toHaveCount(8);
    const shield = icons.nth(0);
    await expect(shield).toHaveClass(/lucide-shield-check/);
    await expect(shield).toHaveAttribute("aria-hidden", "true");
    await expect(shield).not.toHaveAttribute("role", /.*/);
    await expect(shield).toHaveAttribute("width", "32");
    // A class is added, the stroke is the one that was asked for, and a color is the stroke.
    await expect(icons.nth(1)).toHaveClass(/size-8 text-brand/);
    await expect(icons.nth(1)).toHaveAttribute("stroke-width", "1");
    await expect(icons.nth(2)).toHaveAttribute("stroke", "red");
    await expect(icons.nth(2)).toHaveAttribute("role", "img");
    await expect(icons.nth(2)).toHaveAttribute("aria-label", "Fast");
    await expect(icons.nth(2)).not.toHaveAttribute("aria-hidden", /.*/);
    // A name that is no icon draws a circle.
    await expect(icons.nth(3)).toHaveClass(/lucide-circle/);
  });

  test("Icon: a brand logo is an inline SVG filled with the text color, with its own title when it has a label", async ({
    page,
  }) => {
    await page.goto(BATCH);
    const icons = inCase(page, "icon").locator("svg");
    const github = icons.nth(4);
    await expect(github).toHaveAttribute("fill", "currentColor");
    await expect(github).toHaveAttribute("focusable", "false");
    await expect(github).toHaveAttribute("role", "img");
    await expect(github).toHaveAttribute("aria-label", "GitHub");
    await expect(github.locator("title")).toHaveText("GitHub");
    await expect(github).toHaveClass(/text-fg-bright/);
    // Without a label it is decorative and has no title.
    await expect(icons.nth(5)).toHaveAttribute("aria-hidden", "true");
    await expect(icons.nth(5).locator("title")).toHaveCount(0);
    // A custom logo comes from the `brands` prop: two paths, the second with its fill rule. A name that is not there is a circle.
    await expect(icons.nth(6).locator("path")).toHaveCount(2);
    await expect(icons.nth(6).locator("path").nth(1)).toHaveAttribute("fill-rule", "evenodd");
    await expect(icons.nth(6).locator("path").nth(0)).not.toHaveAttribute("fill-rule", /.*/);
    await expect(icons.nth(7)).toHaveClass(/lucide-circle/);
    await expect(icons.nth(7)).toHaveAttribute("width", "20");
  });

  test("SectionHeader: `as` picks the heading, the lede and the eyebrow are optional, and the slot is the action", async ({
    page,
  }) => {
    await page.goto(BATCH);
    const headers = inCase(page, "section-header").locator(":scope > div");
    await expect(headers).toHaveCount(3);
    await expect(headers.nth(0).locator("h2")).toHaveText("Guides and reference");
    await expect(headers.nth(0).locator("p")).toHaveText([
      "Docs",
      "Short guides, and a reference for every key.",
    ]);
    await expect(headers.nth(1).locator("h1")).toHaveText("A page heading");
    await expect(headers.nth(1).locator("p")).toHaveCount(0);
    expect(await headers.nth(1).getAttribute("class")).toMatch(/gap-6 mt-4$/);
    // The action is a child of the wrapper, beside the block of text.
    await expect(headers.nth(2).locator(":scope > a")).toHaveText("See all");
    await expect(headers.nth(2).locator(":scope > div h2")).toHaveText("With an action");
  });

  test("StatRow: a description list whose columns follow the count, and one column on a phone", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(BATCH);
    const lists = inCase(page, "stat-row").locator(":scope > dl");
    await expect(lists).toHaveCount(4);
    const columns = () =>
      lists.evaluateAll((nodes) =>
        nodes.map((node) => getComputedStyle(node).gridTemplateColumns.split(" ").length),
      );
    expect(await columns()).toEqual([2, 3, 4, 5]);
    await expect(lists.nth(0).locator("dt")).toHaveText(["Node", "A long value"]);
    // The note is a second description of the same stat.
    await expect(lists.nth(1).locator("dd")).toHaveCount(5);
    await page.setViewportSize({ width: 320, height: 900 });
    expect(await columns()).toEqual([1, 1, 1, 1]);
  });

  test("PageInfo: the link is a 44px target, the date is a time element, and each part is optional", async ({
    page,
  }) => {
    await page.goto(BATCH);
    const lines = inCase(page, "page-info").locator(":scope > div");
    await expect(lines).toHaveCount(3);
    const link = lines.nth(0).locator("a");
    await expect(link).toHaveText("Edit this page");
    await expect(link).toHaveAttribute("href", /\/docs\/guide\.md$/);
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(link.locator("svg")).toHaveAttribute("aria-hidden", "true");
    await expect(lines.nth(0).locator("time")).toHaveAttribute("datetime", "2026-10-28");
    await expect(lines.nth(0).locator("time")).toHaveText("October 28, 2026");
    // Edit only: no date. Date only: no link, and a span keeps the date on the right.
    await expect(lines.nth(1).locator("time")).toHaveCount(0);
    await expect(lines.nth(2).locator("a")).toHaveCount(0);
    await expect(lines.nth(2).locator(":scope > span")).toHaveCount(1);
    // With neither part the Svelte component leaves a comment and no element.
    await expect(inCase(page, "page-info-empty").locator("*")).toHaveCount(0);
  });

  test("FlowDiagram: steps in a row from md up, stacked below it, with a connector between two steps", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(BATCH);
    const steps = inCase(page, "flow-diagram").locator("li");
    await expect(steps).toHaveCount(3);
    const tops = () =>
      steps.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().top));
    expect(new Set(await tops()).size).toBe(1);
    // Two connectors for three steps, and they are decoration.
    const connectors = inCase(page, "flow-diagram").locator("li > span[aria-hidden='true']");
    await expect(connectors).toHaveCount(2);
    await expect(connectors.first()).toBeVisible();
    await page.setViewportSize({ width: 320, height: 900 });
    expect(new Set(await tops()).size).toBe(3);
    await expect(connectors.first()).toBeHidden();
    // The command is optional, and so is the detail.
    await expect(inCase(page, "flow-diagram").locator("code")).toHaveText(["/spec", "/build"]);
  });

  test("CommandTable: two columns from md up, one below it, and the note only from lg", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(BATCH);
    const list = inCase(page, "command-table").locator("ul");
    const columns = () =>
      list.evaluate((node) => getComputedStyle(node).gridTemplateColumns.split(" ").length);
    expect(await columns()).toBe(2);
    const notes = inCase(page, "command-table").locator("li > span.hidden");
    await expect(notes).toHaveCount(2);
    await expect(notes.first()).toBeVisible();
    await page.setViewportSize({ width: 320, height: 900 });
    expect(await columns()).toBe(1);
    await expect(notes.first()).toBeHidden();
  });

  test("ReferenceTable: a focusable region in the HTML that scrolls on a phone, with row headers and a dash for a gap", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(BATCH);
    const region = inCase(page, "reference-table").locator("[role='region']");
    await expect(region).toHaveAttribute("tabindex", "0");
    await expect(region).toHaveAttribute("aria-label", "Keys of the search group");
    await expect(region.locator("caption")).toHaveText("Keys of the search group");
    await expect(region.locator("thead th")).toHaveText([
      "Key",
      "Type",
      "Default",
      "Allowed values",
      "Description",
    ]);
    await expect(region.locator("tbody th[scope='row']")).toHaveCount(3);
    // The table scrolls inside its region, and the page does not.
    expect(await region.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    // The third row has no default and no allowed values: a dash each.
    await expect(region.locator("tbody tr").nth(2).locator("td").nth(1)).toHaveText("-");
    await expect(region.locator("tbody tr").nth(2).locator("td").nth(2)).toHaveText("-");
    // A keyboard user reaches the region.
    await region.focus();
    await expect(region).toBeFocused();
  });

  test("is in the HTML that the server sends: no script runs for the components, and none of them is an island", async ({
    browser,
  }) => {
    const context = await browser.newContext({ baseURL: SITE, javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(BATCH);
    for (const name of CASES) {
      await expect(page.locator(`[data-case="${name}"] astro-island`)).toHaveCount(0);
      expect(await shapeOfCase(page, name, "svelte")).toEqual(
        await shapeOfCase(page, name, "react"),
      );
    }
    await expect(inCase(page, "stat-row").locator("dl").first()).toBeVisible();
    await context.close();
  });

  test("sends no Svelte and no icon set to the browser, and makes no request to another host", async ({
    page,
  }) => {
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.url()));
    const bodies: string[] = [];
    page.on("response", async (response) => {
      if (response.url().endsWith(".js")) bodies.push(await response.text());
    });
    await page.goto(BATCH);
    await page.waitForLoadState("networkidle");
    expect(requests.filter((url) => !url.startsWith(SITE))).toEqual([]);
    expect(bodies.length).toBeGreaterThan(0);
    expect(
      bodies.filter((text) => /__svelte|svelte\.dev\/e\/|svelte\/internal/.test(text)),
    ).toEqual([]);
    // `Icon` holds the whole lucide set and runs on the server only, so no script of the page carries an icon of it.
    expect(bodies.filter((text) => /ShieldCheck|shield-check|lucide-layers/.test(text))).toEqual(
      [],
    );
  });

  for (const width of WIDTHS) {
    test(`fits at ${width}px: no horizontal scroll, and each Svelte component is as wide and as high as its React twin`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(BATCH);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      for (const name of CASES) {
        const svelte = await sizesOfCase(page, name, "svelte");
        expect(svelte.length).toBeGreaterThan(0);
        expect({ name, sizes: svelte }).toEqual({
          name,
          sizes: await sizesOfCase(page, name, "react"),
        });
      }
    });
  }

  for (const value of ["dark", "light"] as const) {
    for (const width of [320, 1280]) {
      test(`reaches WCAG AA in the ${value} theme at ${width}px, and has the colors of the React components`, async ({
        page,
      }) => {
        await theme(page, value);
        await page.setViewportSize({ width, height: 900 });
        await page.goto(BATCH);
        expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(value);
        await settle(page);
        const { offenders, uncertain, checked } = await measureContrast(page);
        expect(checked).toBeGreaterThan(40);
        expect(offenders).toEqual([]);
        // The text of the batch is never over a gradient, so the meter measures all of it.
        expect(
          uncertain.filter((entry) =>
            /Guides and reference|Node|Define|sitekit init|search\.enabled|Edit this page|Last updated/.test(
              entry,
            ),
          ),
        ).toEqual([]);
        for (const name of CASES) {
          expect(await stylesOfCase(page, name, "svelte")).toEqual(
            await stylesOfCase(page, name, "react"),
          );
        }
      });
    }

    test(`has no accessibility violation in the ${value} theme`, async ({ page }) => {
      await theme(page, value);
      await page.goto(BATCH);
      await settle(page);
      // The page draws each component twice, the Svelte one and its React twin, with the same props, so the two
      // ReferenceTable scroll regions share their label. That is the comparison, not a defect of either flavor: the rule is
      // left out here, and the label is checked to come from the two twins and nothing else.
      const shared = page.locator('[role="region"][aria-label="Keys of the search group"]');
      await expect(shared).toHaveCount(2);
      const { violations } = await new AxeBuilder({ page })
        .disableRules(["landmark-unique"])
        .analyze();
      expect(violations.map((violation) => violation.id)).toEqual([]);
    });
  }
});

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
