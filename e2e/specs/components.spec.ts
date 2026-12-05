import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { anatomyBlocks, splitAnatomy } from "../../template/src/examples/anatomy";
import { PAGES } from "../../template/src/examples/catalog";
import { relatedComponents } from "../../template/src/examples/related";
import { answerGoogleTags, isGoogleTag } from "../support/analytics";
import { measureContrast } from "../support/contrast";

// The pages of the components belong to the documentation site of this project, which verify-package builds from the
// template folder and the config serves on the port after the one of the generated site.
const OWN = `http://127.0.0.1:${Number(process.env.E2E_PORT ?? 4401) + 1}`;
const BASE = "/docs-sitekit";
const ROOT = join(import.meta.dirname, "..", "..");
const TEMPLATE = join(ROOT, "template");
const props = JSON.parse(
  readFileSync(join(TEMPLATE, "src", "examples", "props.json"), "utf8"),
) as Record<string, { label: string; rows: unknown[] }[]>;
const registry = JSON.parse(readFileSync(join(TEMPLATE, "registry.json"), "utf8")) as {
  components: Record<
    string,
    { files: string[]; requires: string[]; flavors?: Record<string, { files: string[] }> }
  >;
};
const flavorProps = (name: string) =>
  JSON.parse(
    readFileSync(join(TEMPLATE, "src", "examples", `props.${name}.json`), "utf8"),
  ) as Record<string, { label: string; rows: unknown[] }[]>;

// The main example of a page shows the preview and the code side by side when its box is 800 px wide (see `split.ts`).
// The box takes the room of the right column too, so with the sidebars shown that is from a window of 1100 px, and the
// tabs are what a window under it has. These tests start at 1024 px, so the tabs are what they find, and the group
// "side by side" and the tests that set a width of their own say which layout they are in.
test.use({ baseURL: OWN, viewport: { width: 1024, height: 720 } });
test.beforeEach(({ page }) => answerGoogleTags(page));

const url = (name: string) => `${BASE}/components/${name}/`;
const exampleText = (name: string, id: string) =>
  readFileSync(join(TEMPLATE, "src", "examples", name, `${id}.astro`), "utf8");
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
// A button has a color transition: the colors are read when it has ended, not on the way.
const settle = (page: Page) =>
  page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)));
const blocks = (page: Page) => page.locator("[data-example]");
const tab = (block: Locator, name: "Preview" | "Code") => block.getByRole("tab", { name });
/** The width of the window from which the main example shows both panels with the sidebars shown (a box of 800 px). */
const SPLIT = 1100;
/** The least a box needs, in pixels, and the most it has with both sidebars shown: the two columns of the page. */
const BOX_MIN = 800;
const BOX_DEFAULT = 820;
/** Show the code of a block: click its Code tab, when it has one. Side by side the code is already there and there is no tab. */
async function showCode(block: Locator) {
  const code = tab(block, "Code");
  if (await code.isVisible()) await code.click();
}

/**
 * What of a preview does not fit its half: text and the boxes of an image, an icon or a control that go past the stage, or
 * past an ancestor that clips them (a block with `overflow: hidden` cuts what it holds), or past the content box of the
 * nearest card or container around them, one that has a border or a background of its own (a word that crosses the edge of
 * its card is visible to a reader as much as one that is cut). What sits in a region that scrolls on purpose, a table or a
 * code block, is not counted, and neither is a decoration with no text. A card offender starts with `card:`. Each offender
 * is named.
 */
const clipped = (block: Locator) =>
  block.locator("[data-example-stage]").evaluate((stage) => {
    const bad: string[] = [];
    const outer = stage.getBoundingClientRect();
    const style = getComputedStyle(stage);
    const inner = {
      left: outer.left + parseFloat(style.paddingLeft),
      right: outer.right - parseFloat(style.paddingRight),
    };
    const textOf = (el: Element) => {
      const rects: DOMRect[] = [];
      for (const node of el.childNodes) {
        if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        rects.push(...range.getClientRects());
      }
      return rects;
    };
    for (const el of stage.querySelectorAll("*")) {
      const rects = [...textOf(el)];
      if (/^(IMG|SVG|BUTTON|INPUT|A)$/i.test(el.tagName)) rects.push(el.getBoundingClientRect());
      if (rects.length === 0) continue;
      let clip = { ...inner };
      let scrolls = false;
      for (let a = el.parentElement; a && a !== stage; a = a.parentElement) {
        const o = getComputedStyle(a);
        if (o.overflowX === "auto" || o.overflowX === "scroll") scrolls = true;
        if (o.overflowX !== "visible") {
          const r = a.getBoundingClientRect();
          clip = { left: Math.max(clip.left, r.left), right: Math.min(clip.right, r.right) };
        }
      }
      if (scrolls) continue;
      for (const r of rects) {
        if (r.width > 0 && (r.left < clip.left - 1 || r.right > clip.right + 1))
          bad.push(
            `${el.tagName}.${String(el.className).slice(0, 40)} ${Math.round(r.left - clip.left)}/${Math.round(r.right - clip.right)}`,
          );
      }
      // The nearest ancestor that is a box to the eye: a border or a background of its own. What is inside it stays inside
      // its content box, that is, inside its padding too.
      let card: Element | null = null;
      for (let a = el.parentElement; a && a !== stage && !card; a = a.parentElement) {
        const o = getComputedStyle(a);
        const border = parseFloat(o.borderLeftWidth) + parseFloat(o.borderRightWidth);
        const filled =
          o.backgroundColor !== "rgba(0, 0, 0, 0)" && o.backgroundColor !== "transparent";
        if (border > 0 || filled) card = a;
      }
      if (card) {
        const o = getComputedStyle(card);
        const box = card.getBoundingClientRect();
        const left = box.left + parseFloat(o.borderLeftWidth) + parseFloat(o.paddingLeft);
        const right = box.right - parseFloat(o.borderRightWidth) - parseFloat(o.paddingRight);
        for (const r of rects) {
          if (r.width > 0 && (r.left < left - 1 || r.right > right + 1))
            bad.push(
              `card:${el.tagName}.${String(el.className).slice(0, 40)} in ${card.tagName} ${Math.round(r.left - left)}/${Math.round(r.right - right)}`,
            );
        }
      }
    }
    return bad;
  });

const STORY = PAGES.find((page) => page.name === "stat-row")!;
/** A page whose main example splits, with variants: the one the group of the side by side layout drives. */
const WIDE = PAGES.find((page) => page.name === "button")!;

// The index at /components/ is the collection index of the kit's own site: every group has an icon in the config, so
// every card has the tile of its group. The checks run at the three phone widths, a tablet and a wide desktop.
const INDEX_WIDTHS = [
  { width: 320, columns: 1, tile: 56 },
  { width: 360, columns: 1, tile: 56 },
  { width: 390, columns: 1, tile: 56 },
  { width: 768, columns: 2, tile: 80 },
  { width: 1280, columns: 2, tile: 80 },
  { width: 1536, columns: 3, tile: 80 },
] as const;
// The cards of the index. The miniatures draw cards of their own (the ItemCard example), inside an inert box, so they
// are left out: a card is a link that is not inside a miniature.
const CARD = "a.group:not([inert] *)";
// The sections of the groups: a miniature can draw a `section` of its own (the hero), so those are left out.
const GROUPS = "main section:not([inert] *)";
const indexCards = (page: Page) => page.locator(`${GROUPS} ${CARD}`);

test.describe("the cards of the index of the components", () => {
  for (const { width, columns, tile } of INDEX_WIDTHS) {
    test.describe(`${width} px wide`, () => {
      test.use({ viewport: { width, height: 900 } });

      test("does not scroll sideways, and the title and the tile do not overlap", async ({
        page,
      }) => {
        await page.goto(`${BASE}/components/`);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        const count = await indexCards(page).count();
        expect(count).toBe(PAGES.length);
        const boxes = await indexCards(page).evaluateAll((cards) =>
          cards.map((card) => {
            const rect = (node: Element | null) => node!.getBoundingClientRect();
            const tileBox = rect(card.querySelector('span[aria-hidden="true"]'));
            const titleBox = rect(card.querySelector("h3"));
            const cardBox = rect(card);
            return {
              tileRight: tileBox.right,
              tileWidth: tileBox.width,
              tileHeight: tileBox.height,
              titleLeft: titleBox.left,
              titleRight: titleBox.right,
              cardRight: cardBox.right,
              cardHeight: cardBox.height,
            };
          }),
        );
        for (const box of boxes) {
          expect(box.tileRight).toBeLessThanOrEqual(box.titleLeft);
          expect(box.titleRight).toBeLessThanOrEqual(box.cardRight);
          expect(Math.round(box.tileWidth)).toBe(tile);
          expect(Math.round(box.tileHeight)).toBe(tile);
          expect(box.cardHeight).toBeGreaterThanOrEqual(44);
        }
      });

      test(`has ${columns} column${columns > 1 ? "s" : ""}, and the cards of a row have the same height`, async ({
        page,
      }) => {
        await page.goto(`${BASE}/components/`);
        const rows = await page.locator(GROUPS).evaluateAll((sections) =>
          sections.map((section) =>
            [...section.querySelectorAll("a.group:not([inert] *)")].map((card) => {
              const box = card.getBoundingClientRect();
              return { left: Math.round(box.left), top: Math.round(box.top), height: box.height };
            }),
          ),
        );
        for (const cards of rows) {
          const lefts = new Set(cards.map((card) => card.left));
          expect(lefts.size).toBe(Math.min(columns, cards.length));
          const byRow = new Map<number, number[]>();
          for (const card of cards)
            byRow.set(card.top, [...(byRow.get(card.top) ?? []), card.height]);
          for (const heights of byRow.values())
            expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(1);
        }
      });

      test("shows each description in two lines at most, with the whole text in the page", async ({
        page,
      }) => {
        await page.goto(`${BASE}/components/`);
        const lines = await indexCards(page).evaluateAll((cards) =>
          cards.map((card) => {
            const paragraph = card.querySelector("p")!;
            const style = getComputedStyle(paragraph);
            return {
              lines: Math.round(
                paragraph.getBoundingClientRect().height / parseFloat(style.lineHeight),
              ),
              text: paragraph.textContent!.trim(),
              clamp: style.webkitLineClamp,
            };
          }),
        );
        for (const line of lines) {
          expect(line.lines).toBeLessThanOrEqual(2);
          expect(line.clamp).toBe("2");
          expect(line.text.length).toBeGreaterThan(0);
          expect(line.text.endsWith("…")).toBe(false); // the string is not cut in code
        }
      });
    });
  }

  test("has no badge and no Read hint under the group headings", async ({ page }) => {
    await page.goto(`${BASE}/components/`);
    await expect(indexCards(page).getByText("Read", { exact: true })).toHaveCount(0);
    for (const heading of await page.locator(`${GROUPS} h2`).allTextContents()) {
      await expect(
        indexCards(page).getByText(heading, { exact: true }),
        `the badge "${heading}"`,
      ).toHaveCount(0);
    }
  });

  test("shows the tiles without JavaScript", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL: OWN });
    const page = await context.newPage();
    await page.goto(`${BASE}/components/`);
    await expect(indexCards(page).first().locator('span[aria-hidden="true"] svg')).toBeVisible();
    expect(await indexCards(page).count()).toBe(PAGES.length);
    await context.close();
  });

  test("gives each group its own icon, and the same icon to the cards of one group", async ({
    page,
  }) => {
    await page.goto(`${BASE}/components/`);
    const icons = await page
      .locator(GROUPS)
      .evaluateAll((sections) =>
        sections.map((section) => [
          ...new Set(
            [...section.querySelectorAll("a.group:not([inert] *) span[aria-hidden] svg")].map(
              (svg) =>
                [...svg.classList].find((name) => name.startsWith("lucide-") && name.length > 7),
            ),
          ),
        ]),
      );
    for (const group of icons) expect(group).toHaveLength(1);
    const flat = icons.flat();
    expect(new Set(flat).size).toBe(flat.length);
  });

  for (const theme of ["dark", "light"] as const) {
    test(`the icon reaches 3:1 on its tile, and the text reaches AA, in the ${theme} theme, also on hover`, async ({
      page,
    }) => {
      await page.addInitScript((value) => localStorage.setItem("theme", value), theme);
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(`${BASE}/components/`);
      await settle(page);
      const ratio = () =>
        page.evaluate(() => {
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
          const tile = document.querySelector(
            'main section a.group:not([inert] *) span[aria-hidden="true"]',
          )!;
          const icon = tile.querySelector("svg")!;
          const [hi, lo] = [
            luminance(rgb(getComputedStyle(icon).color)),
            luminance(rgb(getComputedStyle(tile).backgroundColor)),
          ].sort((a, b) => b - a) as [number, number];
          return (hi + 0.05) / (lo + 0.05);
        });
      expect(await ratio()).toBeGreaterThanOrEqual(3);
      expect((await measureContrast(page)).offenders).toEqual([]);
      await indexCards(page).first().hover();
      await settle(page);
      expect(await ratio()).toBeGreaterThanOrEqual(3);
      expect((await measureContrast(page)).offenders).toEqual([]);
    });
  }

  test("passes the serious and critical rules of axe at 320 px", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto(`${BASE}/components/`);
    const results = await new AxeBuilder({ page }).include("main").analyze();
    const serious = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(serious.map((violation) => violation.id)).toEqual([]);
  });

  test("keeps the focus ring on the card, not on the tile", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${BASE}/components/`);
    const first = indexCards(page).first();
    await first.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(first).toBeFocused();
    expect(await first.locator("[tabindex]").count()).toBe(0);
    const outline = await first.evaluate((node) => getComputedStyle(node).outlineStyle);
    expect(outline).not.toBe("none");
  });
});

test.describe("the index of the components", () => {
  test("links every page, and every link works", async ({ page, request }) => {
    await page.goto(`${BASE}/docs/components/`);
    for (const { name } of PAGES) {
      await expect(page.locator(`main a[href="${url(name)}"]`).first()).toBeVisible();
      expect((await request.get(url(name))).status()).toBe(200);
    }
  });

  test("has a heading for each entry that has no page, and the pages link to it", async ({
    page,
  }) => {
    const without = Object.keys(registry.components).filter(
      (name) => !PAGES.some((p) => p.name === name),
    );
    await page.goto(`${BASE}/docs/components/`);
    for (const name of without) await expect(page.locator(`main h3#${name}`)).toHaveCount(1);
  });
});

for (const spec of PAGES) {
  test.describe(`the page of ${spec.title}`, () => {
    test("has its title, a preview and the code of one example, the add command, its tables and its variants", async ({
      page,
    }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(String(error)));
      page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
      await page.goto(url(spec.name));
      // A preview of Hero or of SectionHeader as a page heading holds an h1 of its own, so the title is the first h1 of the
      // page: it comes before the example.
      await expect(page.locator("main h1").first()).toHaveText(spec.title);
      await expect(
        page.locator("main h1").first().locator("xpath=ancestor::*[@data-example]"),
      ).toHaveCount(0);
      await expect(blocks(page)).toHaveCount(1 + spec.variants.length);
      // The command of the add section: the text is in the page before the script runs.
      await expect(
        page.locator("main code", { hasText: `npx docs-sitekit add ${spec.name}` }).first(),
      ).toBeVisible();
      // One table of props per table of the catalog, with the rows the generated file has.
      const tables = props[spec.name]!;
      for (const table of tables) {
        // Exact: the Vue and Svelte tables of the same component have the label "<label> in Vue" and "<label> in Svelte".
        const region = page.getByRole("region", { name: table.label, exact: true });
        await expect(region.locator("tbody tr")).toHaveCount(table.rows.length);
      }
      for (const variant of spec.variants)
        await expect(page.locator(`h3#variant-${variant.id}`)).toHaveText(variant.title);
      // Each entry that the component requires is a link to its page, or to its place in the index.
      for (const required of registry.components[spec.name]!.requires) {
        const target = PAGES.some((p) => p.name === required)
          ? url(required)
          : `${BASE}/docs/components/#${required}`;
        await expect(page.locator(`#add ~ ul a[href="${target}"]`)).toHaveCount(1);
      }
      expect(errors).toEqual([]);
    });

    test("shows the text of its example files in the code panels, and the copy button copies exactly that", async ({
      page,
      context,
    }) => {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.goto(url(spec.name));
      const ids = ["example", ...spec.variants.map((variant) => variant.id)];
      const all = blocks(page);
      for (let at = 0; at < ids.length; at += 1) {
        const block = all.nth(at);
        await tab(block, "Code").click();
        // The code panel of the block, and nothing else: an example that shows a widget can hold code blocks of its own.
        const panel = block.locator('[role="tabpanel"][aria-label="Code"]');
        const code = panel.locator("code");
        const expected = exampleText(spec.name, ids[at]!).replace(/\n$/, "");
        expect(await code.evaluate((node) => node.textContent)).toBe(expected);
        await panel.getByRole("button", { name: "Copy code" }).click();
        await expect(panel.locator(".code-status")).toHaveText("Copied");
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expected);
      }
    });

    for (const width of [320, 360, 390, SPLIT - 1, SPLIT, 1280, 1440]) {
      test(`does not scroll sideways at ${width}px, with the preview or with the code`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(url(spec.name));
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        for (const block of await blocks(page).all()) await showCode(block);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
      });
    }

    for (const theme of ["dark", "light"] as const) {
      for (const width of [320, 1280]) {
        test(`all its text reaches WCAG AA in the ${theme} theme at ${width}px, in the preview, in the other theme and in the code`, async ({
          page,
        }) => {
          await page.addInitScript((value) => localStorage.setItem("theme", value), theme);
          await page.setViewportSize({ width, height: 900 });
          await page.goto(url(spec.name));
          expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
          const preview = await measureContrast(page);
          expect(preview.checked).toBeGreaterThan(20);
          expect(preview.offenders).toEqual([]);
          for (const toggle of await page
            .getByRole("button", { name: /^Preview in the (dark|light) theme$/ })
            .all()) {
            await toggle.click();
          }
          await settle(page);
          expect((await measureContrast(page)).offenders).toEqual([]);
          for (const block of await blocks(page).all()) await showCode(block);
          await settle(page);
          expect((await measureContrast(page)).offenders).toEqual([]);
        });
      }
    }

    for (const width of [SPLIT, 1440]) {
      test(`side by side at ${width}px: the preview fits its half without clipping and the code is bounded`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(url(spec.name));
        const block = blocks(page).first();
        if (spec.tabsOnly) {
          // A page that keeps its tabs says why, and the reason is true: forced into a half, its preview does clip.
          await expect(block).not.toHaveAttribute("data-split");
          await expect(block.getByRole("tablist")).toBeVisible();
          await block.evaluate((node) => node.setAttribute("data-split", ""));
          await block
            .locator('[data-example-panel="code"]')
            .evaluate((node) => ((node as HTMLElement).hidden = false));
          expect((await clipped(block)).length, spec.tabsOnly).toBeGreaterThan(0);
          return;
        }
        await expect(block).toHaveAttribute("data-split", "");
        expect(await clipped(block)).toEqual([]);
        // The stage is the left half, and it is not wider than it: nothing in it makes the box scroll.
        const stage = block.locator("[data-example-stage]");
        expect(
          await stage.evaluate((node) => node.scrollWidth - node.clientWidth),
        ).toBeLessThanOrEqual(0);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        // The code is bounded whatever the file: a file that collapses shows 20 lines and the peek, with the padding of the
        // block, and a file that does not is 22 lines or fewer. The two columns share one height.
        const pre = block.locator("[data-example-code] pre");
        const seen = await pre.evaluate((node) => ({
          shown: node.clientHeight,
          line: parseFloat(getComputedStyle(node).lineHeight),
          rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
        }));
        const collapsed =
          (await block.locator("[data-example-code]").getAttribute("data-collapse")) ===
          "collapsed";
        expect(collapsed).toBe(
          exampleText(spec.name, "example").replace(/\n$/, "").split("\n").length >= 23,
        );
        const lines = collapsed ? 20 : 22;
        expect(seen.shown).toBeLessThanOrEqual(
          1 * seen.rem + lines * seen.line + (collapsed ? 2 : 1) * seen.rem + 1,
        );
        const [left, right, box] = await Promise.all([
          block.locator('[data-example-panel="preview"]').boundingBox(),
          block.locator('[data-example-panel="code"]').boundingBox(),
          block.boundingBox(),
        ]);
        // The panels end on the same line, the bottom of the box, and the code column is at its top.
        expect(Math.abs(left!.y + left!.height - (right!.y + right!.height))).toBeLessThanOrEqual(
          1,
        );
        expect(Math.abs(right!.y - box!.y)).toBeLessThanOrEqual(2);
        expect(box!.width).toBeGreaterThanOrEqual(BOX_MIN);
        expect(box!.width).toBeLessThanOrEqual(BOX_DEFAULT + 1);
      });
    }

    test("keeps its controls at 44 px on a phone, and every control of a preview at 24 px or more", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 900 });
      await page.goto(url(spec.name));
      const high = (locator: Locator) =>
        locator.evaluateAll((nodes) =>
          nodes
            .map((node) => node.getBoundingClientRect())
            .filter((r) => r.width > 0 && r.height > 0)
            .map((r) => Math.round(r.height)),
        );
      for (const height of await high(
        page.locator("[data-example] [role=tab], [data-example] [data-example-theme]"),
      )) {
        expect(height).toBeGreaterThanOrEqual(44);
      }
      // A link inside a sentence is exempt, as in the rules of the kit: its parent holds text besides the link.
      const stage = await page
        .locator("[data-example-stage] :is(a, button, input, select, textarea)")
        .evaluateAll((nodes) =>
          nodes
            .filter(
              (node) =>
                node.tagName !== "A" ||
                node.parentElement?.textContent?.trim() === node.textContent?.trim(),
            )
            .map((node) => Math.round(node.getBoundingClientRect().height))
            .filter((height) => height > 0),
        );
      for (const height of stage) expect(height).toBeGreaterThanOrEqual(24);
      for (const block of await blocks(page).all()) await tab(block, "Code").click();
      for (const height of await high(page.locator("[data-example] .copy-code")))
        expect(height).toBeGreaterThanOrEqual(44);
    });
  });
}

test.describe("the tabs", () => {
  test("the tabs of an example show the pointer, as the buttons of the site do", async ({
    page,
  }) => {
    await page.goto(url("command-box"));
    const block = blocks(page).first();
    for (const name of ["Preview", "Code"] as const) {
      expect(await tab(block, name).evaluate((node) => getComputedStyle(node).cursor)).toBe(
        "pointer",
      );
    }
  });

  const first = (page: Page) => blocks(page).first();

  test("are a tab list with aria-selected, a roving tabindex and panels that belong to them", async ({
    page,
  }) => {
    await page.goto(url(STORY.name));
    const block = first(page);
    await expect(block.getByRole("tablist")).toHaveCount(1);
    await expect(tab(block, "Preview")).toHaveAttribute("aria-selected", "true");
    await expect(tab(block, "Code")).toHaveAttribute("aria-selected", "false");
    await expect(tab(block, "Preview")).toHaveAttribute("tabindex", "0");
    await expect(tab(block, "Code")).toHaveAttribute("tabindex", "-1");
    for (const name of ["Preview", "Code"] as const) {
      const controls = await tab(block, name).getAttribute("aria-controls");
      await expect(page.locator(`#${controls}`)).toHaveAttribute("role", "tabpanel");
    }
    await expect(block.getByRole("tabpanel", { name: "Preview" })).toBeVisible();
    await expect(block.getByRole("tabpanel", { name: "Code" })).toBeHidden();
  });

  test("move with the arrow keys, Home and End, and select as they go", async ({ page }) => {
    await page.goto(url(STORY.name));
    const block = first(page);
    await tab(block, "Preview").focus();
    await page.keyboard.press("ArrowRight");
    await expect(tab(block, "Code")).toBeFocused();
    await expect(tab(block, "Code")).toHaveAttribute("aria-selected", "true");
    await expect(block.getByRole("tabpanel", { name: "Code" })).toBeVisible();
    await expect(block.getByRole("tabpanel", { name: "Preview" })).toBeHidden();
    await page.keyboard.press("ArrowRight");
    await expect(tab(block, "Preview")).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(tab(block, "Code")).toBeFocused();
    await page.keyboard.press("Home");
    await expect(tab(block, "Preview")).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(tab(block, "Code")).toBeFocused();
    await expect(tab(block, "Code")).toHaveAttribute("tabindex", "0");
    await expect(tab(block, "Preview")).toHaveAttribute("tabindex", "-1");
  });

  test("show both panels one after the other without JavaScript, with no tab bar", async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(`${OWN}${url(STORY.name)}`);
    const block = first(page);
    await expect(block.locator("[data-example-bar]")).toBeHidden();
    // The context has the width of a desktop, and still no side by side layout: that one needs the script.
    await expect(block).not.toHaveAttribute("data-split");
    await expect(block.getByRole("tabpanel", { name: "Preview" })).toBeVisible();
    await expect(block.getByRole("tabpanel", { name: "Code" })).toBeVisible();
    const preview = await block.getByRole("tabpanel", { name: "Preview" }).boundingBox();
    const code = await block.getByRole("tabpanel", { name: "Code" }).boundingBox();
    expect(code!.y).toBeGreaterThan(preview!.y + preview!.height - 1);
    await context.close();
  });

  test("keep the focus ring of the site", async ({ page }) => {
    await page.goto(url(STORY.name));
    await tab(first(page), "Preview").focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    const ring = await tab(first(page), "Preview").evaluate((node) => {
      const style = getComputedStyle(node);
      return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
    });
    expect(ring.style).not.toBe("none");
    expect(ring.width).toBeGreaterThanOrEqual(2);
  });
});

test.describe("the switch to the other theme", () => {
  for (const theme of ["dark", "light"] as const) {
    const other = theme === "dark" ? "light" : "dark";
    test(`shows the preview in the ${other} theme on a ${theme} page, and back`, async ({
      page,
    }) => {
      await page.addInitScript((value) => localStorage.setItem("theme", value), theme);
      await page.goto(url(STORY.name));
      const block = blocks(page).first();
      const stage = block.locator("[data-example-stage]");
      const toggle = block.getByRole("button", { name: `Preview in the ${other} theme` });
      const background = () => stage.evaluate((node) => getComputedStyle(node).backgroundColor);
      const same = await background();
      await expect(stage).not.toHaveAttribute("data-preview-theme");
      await expect(toggle).toHaveAttribute("aria-pressed", "false");
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-pressed", "true");
      await expect(stage).toHaveAttribute("data-preview-theme", other);
      const shown = await background();
      expect(shown).not.toBe(same);
      // A light card is light, a dark one dark: the background is read from the tokens of the theme.
      const lightness = (css: string) =>
        css
          .match(/\d+/g)!
          .slice(0, 3)
          .map(Number)
          .reduce((a, b) => a + b, 0);
      expect(lightness(shown) > lightness(same)).toBe(other === "light");
      expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
      await toggle.click();
      await expect(stage).not.toHaveAttribute("data-preview-theme");
      expect(await background()).toBe(same);
    });
  }

  test("follows the switch of the header while it is on, and is only there for the preview", async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem("theme", "dark"));
    await page.goto(url(STORY.name));
    const block = blocks(page).first();
    const stage = block.locator("[data-example-stage]");
    await block.getByRole("button", { name: "Preview in the light theme" }).click();
    await expect(stage).toHaveAttribute("data-preview-theme", "light");
    await page.locator("header [data-theme-switch]").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(stage).toHaveAttribute("data-preview-theme", "dark");
    await expect(block.getByRole("button", { name: "Preview in the dark theme" })).toBeVisible();
    await tab(block, "Code").click();
    await expect(block.getByRole("button", { name: /Preview in the/ })).toBeHidden();
  });
});

test.describe("the switch on a phone", () => {
  // The names are the ones of the switch on every width. On a phone the switch is an icon: a sun for the light theme and a
  // moon for the dark one, the icon of the theme the switch names, as the header switch draws them.
  const shownIcons = (node: Locator) =>
    node.evaluate((button) =>
      [...button.querySelectorAll("svg")]
        .filter((svg) => svg.getBoundingClientRect().width > 0)
        .map((svg) => svg.getAttribute("class") ?? ""),
    );
  const contrast = (foreground: string, background: string) => {
    const channels = (css: string) =>
      css
        .match(/\d+(\.\d+)?/g)!
        .slice(0, 3)
        .map(Number);
    const luminance = (css: string) =>
      channels(css)
        .map((v) => {
          const c = v / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        })
        .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index]!, 0);
    const [hi, lo] = [luminance(foreground), luminance(background)].sort((a, b) => b - a) as [
      number,
      number,
    ];
    return (hi + 0.05) / (lo + 0.05);
  };

  for (const width of [320, 360, 390]) {
    test(`is a sun on a dark page, on one row with the tabs, at ${width}px`, async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem("theme", "dark"));
      await page.setViewportSize({ width, height: 900 });
      await page.goto(url(STORY.name));
      const block = blocks(page).first();
      const bar = block.locator("[data-example-bar]");
      const toggle = block.getByRole("button", { name: "Preview in the light theme" });
      await expect(toggle).toHaveAttribute("aria-pressed", "false");
      await expect(toggle.locator("[data-example-theme-text]")).toBeHidden();
      expect(await shownIcons(toggle)).toHaveLength(1);
      expect((await shownIcons(toggle))[0]).toMatch(/lucide-sun/);
      // One row: the switch sits on the line of the tabs, and the bar is one control high, plus its border.
      const barBox = await bar.boundingBox();
      const tabBox = await tab(block, "Preview").boundingBox();
      const box = await toggle.boundingBox();
      expect(barBox!.height).toBeLessThanOrEqual(45);
      expect(Math.round(box!.y)).toBe(Math.round(tabBox!.y));
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      // 3:1 for the icon, in its two states, against the bar.
      const background = await bar.evaluate((node) => getComputedStyle(node).backgroundColor);
      const colorOf = () => toggle.evaluate((node) => getComputedStyle(node).color);
      expect(contrast(await colorOf(), background)).toBeGreaterThanOrEqual(3);
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-pressed", "true");
      // The name keeps the theme of the preview, and the icon with it: they do not disagree.
      expect(await shownIcons(toggle)).toHaveLength(1);
      expect(contrast(await colorOf(), background)).toBeGreaterThanOrEqual(3);
    });
  }

  test("is a moon on a light page, and follows the header switch", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("theme", "light"));
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto(url(STORY.name));
    const block = blocks(page).first();
    const toggle = block.getByRole("button", { name: "Preview in the dark theme" });
    expect((await shownIcons(toggle))[0]).toMatch(/lucide-moon/);
    await page.locator("header [data-theme-switch]").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(block.getByRole("button", { name: "Preview in the light theme" })).toBeVisible();
    expect(
      (await shownIcons(block.getByRole("button", { name: "Preview in the light theme" })))[0],
    ).toMatch(/lucide-sun/);
  });

  test("shows the sentence and no icon from `sm` up", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("theme", "dark"));
    await page.setViewportSize({ width: 640, height: 900 });
    await page.goto(url(STORY.name));
    const block = blocks(page).first();
    const toggle = block.getByRole("button", { name: "Preview in the light theme" });
    await expect(toggle.locator("[data-example-theme-text]")).toBeVisible();
    await expect(toggle.locator("[data-example-theme-text]")).toHaveText(
      "Preview in the light theme",
    );
    expect(await shownIcons(toggle)).toEqual([]);
  });
});

test.describe("the examples", () => {
  test("a long line of code scrolls inside its block, not the page, with the tab bar in place", async ({
    page,
  }) => {
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(url("site-footer"));
      const block = blocks(page).first();
      await tab(block, "Code").click();
      const pre = block.locator("pre");
      const box = await pre.evaluate((node) => ({
        scrolls: node.scrollWidth > node.clientWidth,
        right: node.getBoundingClientRect().right,
        tabindex: node.getAttribute("tabindex"),
      }));
      expect(box.scrolls).toBe(true);
      expect(box.right).toBeLessThanOrEqual(width);
      expect(box.tabindex).toBe("0");
      await expect(block.getByRole("tablist")).toBeVisible();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    }
  });

  test("the live filter of its preview works, and the side card collapses on a phone", async ({
    page,
  }) => {
    await page.goto(url("catalog-filter"));
    const block = blocks(page).first();
    await block.getByRole("button", { name: "Design" }).click();
    await expect(block.getByRole("status")).toHaveText("1 of 3 shown.");
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto(url("side-card"));
    const toggle = page.getByRole("button", { name: "All details" }).first();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
  });

  test("the command box of a preview copies its command", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(url("command-box"));
    await blocks(page)
      .first()
      .getByRole("button", { name: "Copy command: npx docs-sitekit add stat-row" })
      .click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      "npx docs-sitekit add stat-row",
    );
  });

  test("a page makes no request to another host", async ({ page }) => {
    const outside: string[] = [];
    page.on("request", (request) => {
      // The Google tags of the container of the kit's own site are the one allowed host, answered by answerGoogleTags.
      if (
        !request.url().startsWith(OWN) &&
        !request.url().startsWith("data:") &&
        !isGoogleTag(new URL(request.url()))
      )
        outside.push(request.url());
    });
    for (const name of ["button", "hero", "command-box", "catalog-filter"]) {
      await page.goto(url(name));
      await page.waitForLoadState("networkidle");
    }
    expect(outside).toEqual([]);
  });

  test("passes the serious and critical rules of axe on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    for (const name of ["button", "stat-row", "reference-table", "catalog-filter", "item-card"]) {
      await page.goto(url(name));
      const results = await new AxeBuilder({ page }).include("main").analyze();
      const serious = results.violations.filter(
        (v) => v.impact === "serious" || v.impact === "critical",
      );
      expect({ name, ids: serious.map((violation) => violation.id) }).toEqual({ name, ids: [] });
    }
  });
});

test.describe("the related components at the foot of a page", () => {
  const pageNames = new Set(PAGES.map((page) => page.name));
  const expected = (name: string) => relatedComponents(registry.components, name, pageNames);
  const section = (page: Page) => page.locator("main [data-related]");
  const cards = (page: Page) => section(page).locator("a");
  const titleOf = (name: string) => PAGES.find((page) => page.name === name)!.title;
  const withSection = PAGES.filter((page) => expected(page.name).length > 0);
  const without = PAGES.filter((page) => expected(page.name).length === 0);

  test("has both kinds of page in the project, so both directions are checked", () => {
    expect(withSection.length).toBeGreaterThan(0);
    expect(without.length).toBeGreaterThan(0);
    const kinds = new Set(
      withSection.flatMap((page) => expected(page.name).map((r) => r.relation)),
    );
    expect(kinds).toEqual(new Set(["requires", "required-by"]));
  });

  for (const spec of PAGES) {
    const related = expected(spec.name);
    test(`${spec.title}: ${related.length === 0 ? "has no section and no entry in On this page" : `shows ${related.length} card(s) in the order of the registry, and an entry in On this page`}`, async ({
      page,
    }) => {
      await page.goto(url(spec.name));
      const toc = page.locator('[data-on-this-page] a[href="#related"]');
      if (related.length === 0) {
        await expect(section(page)).toHaveCount(0);
        await expect(page.locator("#related")).toHaveCount(0);
        await expect(page.getByRole("heading", { name: "Related components" })).toHaveCount(0);
        await expect(toc).toHaveCount(0);
        return;
      }
      await expect(
        section(page).getByRole("heading", { level: 2, name: "Related components" }),
      ).toHaveCount(1);
      await expect(cards(page)).toHaveCount(related.length);
      expect(
        await cards(page).evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href"))),
      ).toEqual(related.map((entry) => url(entry.name)));
      for (let at = 0; at < related.length; at += 1) {
        await expect(cards(page).nth(at).getByRole("heading", { level: 3 })).toHaveText(
          titleOf(related[at]!.name),
        );
      }
      // Never a card for the page itself, and each name once.
      expect(related.map((entry) => entry.name)).not.toContain(spec.name);
      expect(new Set(related.map((entry) => entry.name)).size).toBe(related.length);
      await expect(toc).toHaveCount(1);
      await expect(toc).toHaveText("Related components");
    });
  }

  test("every card leads to a page that exists", async ({ page, request }) => {
    const checked = new Set<string>();
    for (const spec of withSection) {
      await page.goto(url(spec.name));
      for (const href of await cards(page).evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("href")!),
      )) {
        expect(href.startsWith(`${BASE}/components/`)).toBe(true);
        if (checked.has(href)) continue;
        checked.add(href);
        expect((await request.get(href)).status(), href).toBe(200);
      }
    }
    expect(checked.size).toBeGreaterThan(0);
  });

  test("lists, on the page of a component that others need, the ones that need it", async ({
    page,
  }) => {
    // ToneBadge requires only `cn`, which has no page, and ItemCard and Hero require ToneBadge.
    await page.goto(url("tone-badge"));
    await expect(cards(page).locator("h3")).toHaveText(["ItemCard", "Hero"]);
    await expect(
      cards(page).locator("span").filter({ hasText: "Uses this component" }),
    ).toHaveCount(2);
  });

  test("lists, on the page of a component that needs others, the ones it needs, and only those with a page", async ({
    page,
  }) => {
    // Hero requires button, tone-badge, icon and command-box, which have pages, in the order of the registry.
    await page.goto(url("hero"));
    await expect(cards(page).locator("h3")).toHaveText([
      "Button",
      "ToneBadge",
      "Icon",
      "CommandBox",
    ]);
    await expect(
      cards(page).locator("span").filter({ hasText: "Used by this component" }),
    ).toHaveCount(4);
    await page.goto(url("button"));
    await expect(cards(page).locator("h3")).toHaveText(["Hero", "CtaBand"]);
  });

  test("comes after the text and the page info, and before Previous and Next", async ({ page }) => {
    await page.goto(url("hero"));
    const box = async (locator: Locator) => (await locator.boundingBox())!;
    const related = await box(section(page));
    const nav = await box(page.getByRole("navigation", { name: "Previous and next" }));
    const notes = await box(page.locator("[data-prose]"));
    expect(related.y).toBeGreaterThan(notes.y + notes.height - 1);
    expect(nav.y).toBeGreaterThan(related.y + related.height - 1);
  });

  test("is in the HTML without JavaScript", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(`${OWN}${url("hero")}`);
    await expect(cards(page)).toHaveCount(4);
    await expect(cards(page).first()).toBeVisible();
    await context.close();
  });

  test("keeps the base path of the site in every link", async ({ page }) => {
    await page.goto(url("hero"));
    for (const href of await cards(page).evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("href")!),
    )) {
      expect(href.startsWith(`${BASE}/`)).toBe(true);
    }
  });

  // The page with the most cards, so the grid is measured with the most it has today.
  const widest = withSection.reduce((a, b) =>
    expected(b.name).length > expected(a.name).length ? b : a,
  );

  for (const width of [320, 360, 390, 1280]) {
    test(`at ${width}px does not scroll sideways, has cards of 44 px or more, and ${width < 768 ? "stacks them in one column" : "puts two in a row"}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      for (const spec of withSection) {
        await page.goto(url(spec.name));
        expect(await overflow(page), spec.name).toBeLessThanOrEqual(0);
        const boxes = await cards(page).evaluateAll((nodes) =>
          nodes.map((node) => {
            const r = node.getBoundingClientRect();
            return {
              x: Math.round(r.x),
              y: Math.round(r.y),
              width: Math.round(r.width),
              height: Math.round(r.height),
            };
          }),
        );
        for (const box of boxes) {
          expect(box.height).toBeGreaterThanOrEqual(44);
          expect(box.width).toBeGreaterThanOrEqual(44);
        }
        if (spec.name === widest.name) {
          const columns = new Set(boxes.map((box) => box.x)).size;
          expect(columns, spec.name).toBe(width < 768 ? 1 : Math.min(2, boxes.length));
          // The cards do not leave the viewport.
          for (const box of boxes) expect(box.x + box.width).toBeLessThanOrEqual(width);
        }
      }
    });
  }

  test("has a hint and a title that fit in a card at 320 px", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto(url(widest.name));
    for (const card of await cards(page).all()) {
      expect(
        await card.evaluate((node) => node.scrollWidth - node.clientWidth),
      ).toBeLessThanOrEqual(0);
    }
  });
});

test.describe("the anatomy of a component", () => {
  const notes = (name: string) =>
    readFileSync(join(ROOT, "docs", "components", `${name}.md`), "utf8");
  const withSection = PAGES.filter((page) => splitAnatomy(notes(page.name)) !== undefined);
  const without = PAGES.filter((page) => splitAnatomy(notes(page.name)) === undefined);
  const section = (page: Page) => page.locator("main [data-anatomy]");
  const entry = (page: Page, id: string) => page.locator(`[data-on-this-page] a[href="#${id}"]`);
  /** The line numbers of the fence that the author highlighted, `{1,6}` or `{2-3}`. */
  const highlighted = (name: string) => {
    const fence = /^```text\s*\{([\d,\s-]+)\}/m.exec(splitAnatomy(notes(name))!.section);
    const lines = new Set<number>();
    for (const part of (fence?.[1] ?? "").split(",")) {
      const [from, to] = part.split("-").map((number) => Number(number.trim()));
      for (let line = from!; line <= (to ?? from!); line += 1) lines.add(line);
    }
    return lines;
  };

  test("is on some pages and not on all, so both cases are checked", () => {
    expect(withSection.length).toBeGreaterThan(0);
    expect(without.length).toBeGreaterThan(0);
  });

  for (const spec of withSection) {
    test(`${spec.title}: has the section between Add to your site and Props, once, with an entry in On this page`, async ({
      page,
    }) => {
      await page.goto(url(spec.name));
      await expect(section(page)).toHaveCount(1);
      await expect(section(page).getByRole("heading", { level: 2, name: "Anatomy" })).toHaveCount(
        1,
      );
      // One heading, not one from the layout and one from the notes.
      await expect(page.locator("#anatomy")).toHaveCount(1);
      await expect(
        page.locator("[data-prose]").getByRole("heading", { name: "Anatomy" }),
      ).toHaveCount(0);
      const y = async (id: string) => (await page.locator(`#${id}`).boundingBox())!.y;
      expect(await y("add")).toBeLessThan(await y("anatomy"));
      expect(await y("anatomy")).toBeLessThan(await y("props"));
      // The same place in "On this page".
      await expect(entry(page, "anatomy")).toHaveText("Anatomy");
      const order = await page
        .locator("[data-on-this-page] a")
        .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href")));
      expect(order.indexOf("#add")).toBeLessThan(order.indexOf("#anatomy"));
      expect(order.indexOf("#anatomy")).toBeLessThan(order.indexOf("#props"));
      // The rest of the page is as it was: the notes keep their own headings.
      await expect(page.locator("[data-prose] h2#about")).toHaveCount(1);
    });

    test(`${spec.title}: shows the block as the notes write it, with the lines highlighted and a copy button that copies it`, async ({
      page,
      context,
    }) => {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.goto(url(spec.name));
      const [expected] = anatomyBlocks(notes(spec.name));
      const block = section(page).locator(".code-block");
      await expect(block).toHaveCount(1);
      expect(await block.locator("code").evaluate((node) => node.textContent)).toBe(expected);
      await expect(block.locator("pre")).toHaveAttribute("data-language", "text");
      const marked = await block
        .locator(".line")
        .evaluateAll((nodes) =>
          nodes.flatMap((node, at) => (node.hasAttribute("data-highlighted") ? [at + 1] : [])),
        );
      expect(new Set(marked)).toEqual(highlighted(spec.name));
      expect(marked.length).toBeGreaterThan(0);
      await block.getByRole("button", { name: "Copy code" }).click();
      await expect(block.locator(".code-status")).toHaveText("Copied");
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expected);
    });

    test(`${spec.title}: is in the HTML without JavaScript, with a block that can be focused and no copy button`, async ({
      browser,
    }) => {
      const context = await browser.newContext({ javaScriptEnabled: false });
      const page = await context.newPage();
      await page.goto(`${OWN}${url(spec.name)}`);
      await expect(section(page).locator("pre")).toBeVisible();
      await expect(section(page).locator("pre")).toHaveAttribute("tabindex", "0");
      await expect(section(page).getByRole("button", { name: "Copy code" })).toBeHidden();
      await context.close();
    });
  }

  for (const spec of without) {
    test(`${spec.title}: has no section and no entry in On this page`, async ({ page }) => {
      await page.goto(url(spec.name));
      await expect(section(page)).toHaveCount(0);
      await expect(page.locator("#anatomy")).toHaveCount(0);
      await expect(entry(page, "anatomy")).toHaveCount(0);
    });
  }

  for (const width of [320, 360, 390, 1280]) {
    test(`at ${width}px does not scroll the page sideways, and ${width < 400 ? "scrolls the longest block inside its own region" : "keeps the block in the column"}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      for (const spec of withSection) {
        await page.goto(url(spec.name));
        expect(await overflow(page), spec.name).toBeLessThanOrEqual(0);
        const pre = section(page).locator("pre");
        // The region that scrolls is focusable, set in the HTML.
        await expect(pre).toHaveAttribute("tabindex", "0");
        const box = await pre.evaluate((node) => {
          const r = node.getBoundingClientRect();
          return { right: r.right, scrolls: node.scrollWidth > node.clientWidth };
        });
        expect(box.right, spec.name).toBeLessThanOrEqual(width);
        if (width < 400 && spec.name === "hero") expect(box.scrolls).toBe(true);
      }
    });
  }

  test("the block of the widest page is a focusable region that scrolls with the arrow keys", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto(url("hero"));
    const pre = section(page).locator("pre");
    await pre.focus();
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => pre.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test("passes the serious and critical rules of axe on a phone, on a page with the section", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    for (const spec of withSection) {
      await page.goto(url(spec.name));
      const results = await new AxeBuilder({ page }).include("[data-anatomy]").analyze();
      expect(
        results.violations.filter((v) => v.impact === "serious" || v.impact === "critical"),
        spec.name,
      ).toEqual([]);
    }
  });
});

test.describe("the long code panel", () => {
  // A file collapses when the limit of the style (20 lines and a peek of the next one) hides two lines or more. In the type
  // size of the code that is 23 lines or more. `site-footer` has 28, so it collapses; `button` has 14, so it stays whole.
  const LONG = "site-footer";
  const SHORT = "button";
  const COLLAPSES_FROM = 23;
  const lineCount = (name: string, id: string) =>
    exampleText(name, id).replace(/\n$/, "").split("\n").length;
  const wrapper = (block: Locator) => block.locator("[data-example-code]");
  const more = (block: Locator) => block.locator("[data-example-more]");
  const toggle = (block: Locator) =>
    block.getByRole("button", { name: /^(Expand|Collapse) code$/ });
  /** Open the code tab of the first block and wait for the script to decide: the panel is measured when it shows. */
  async function openCode(page: Page, name: string, state?: "collapsed") {
    await page.goto(url(name));
    const block = blocks(page).first();
    await showCode(block);
    if (state) await expect(wrapper(block)).toHaveAttribute("data-collapse", state);
    return block;
  }
  /** What the visitor sees of the code, the fade and the copy button, in pixels of the page. */
  const geometry = (block: Locator) =>
    block.evaluate((node) => {
      const pre = node.querySelector<HTMLElement>("[data-example-code] pre")!;
      const codeBlock = node.querySelector<HTMLElement>("[data-example-code] .code-block")!;
      const fade = getComputedStyle(codeBlock, "::after");
      const box = codeBlock.getBoundingClientRect();
      const copy = node.querySelector<HTMLElement>(".copy-code")!.getBoundingClientRect();
      const fadeHeight = fade.content === "none" ? 0 : parseFloat(fade.height);
      const bar = pre.offsetHeight - pre.clientHeight;
      return {
        shown: pre.clientHeight,
        whole: pre.scrollHeight,
        fadeHeight,
        // The fade stands on the scrollbar, if there is one, so its top is the bottom of the block minus both.
        fadeTop: box.bottom - bar - fadeHeight,
        copyBottom: copy.bottom,
        copyHeight: copy.height,
        copyTop: copy.top,
        blockTop: box.top,
        overflowX: getComputedStyle(pre).overflowX,
        overflowY: getComputedStyle(pre).overflowY,
        tabindex: pre.getAttribute("tabindex"),
      };
    });

  test("collapses a long file with a fade and Expand code, tied to the code it controls", async ({
    page,
  }) => {
    const block = await openCode(page, LONG, "collapsed");
    const button = toggle(block);
    await expect(button).toHaveText("Expand code");
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await expect(button).toHaveAttribute("type", "button");
    const controls = await button.getAttribute("aria-controls");
    await expect(wrapper(block)).toHaveAttribute("id", controls!);
    await expect(block.locator(`#${controls} pre`)).toHaveCount(1);
    const seen = await geometry(block);
    expect(seen.shown).toBeLessThan(seen.whole);
    expect(seen.fadeHeight).toBeGreaterThan(0);
    // The panel still scrolls sideways, and a scrollable region has a tabindex in the HTML.
    expect(seen.overflowX).toBe("auto");
    expect(seen.overflowY).toBe("hidden");
    expect(seen.tabindex).toBe("0");
    // The text under the fade is in the page: nothing hides it from a screen reader.
    expect(await block.locator("[data-example-code] [aria-hidden]").count()).toBe(
      await block.locator("[data-example-code] svg[aria-hidden]").count(),
    );
    expect(await wrapper(block).getAttribute("aria-hidden")).toBeNull();
  });

  test("shows the whole file after a click, says Collapse code, and goes back", async ({
    page,
  }) => {
    const block = await openCode(page, LONG, "collapsed");
    const button = toggle(block);
    await button.click();
    await expect(wrapper(block)).toHaveAttribute("data-collapse", "expanded");
    await expect(button).toHaveText("Collapse code");
    await expect(button).toHaveAttribute("aria-expanded", "true");
    const open = await geometry(block);
    expect(open.shown).toBe(open.whole);
    expect(open.fadeHeight).toBe(0);
    await button.click();
    await expect(wrapper(block)).toHaveAttribute("data-collapse", "collapsed");
    await expect(button).toHaveText("Expand code");
    await expect(button).toHaveAttribute("aria-expanded", "false");
  });

  test("works with the keyboard: Enter and Space, with the focus ring of the site", async ({
    page,
  }) => {
    const block = await openCode(page, LONG, "collapsed");
    const button = toggle(block);
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(button).toHaveAttribute("aria-expanded", "true");
    await expect(button).toBeFocused();
    await page.keyboard.press("Space");
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    const ring = await button.evaluate((node) => {
      const style = getComputedStyle(node);
      return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
    });
    expect(ring.style).not.toBe("none");
    expect(ring.width).toBeGreaterThanOrEqual(2);
  });

  test("leaves a short file whole, with no fade and no button", async ({ page }) => {
    const block = await openCode(page, SHORT);
    await expect(wrapper(block)).not.toHaveAttribute("data-collapse");
    await expect(more(block)).toBeHidden();
    await expect(toggle(block)).toHaveCount(0);
    const seen = await geometry(block);
    expect(seen.shown).toBe(seen.whole);
    expect(seen.fadeHeight).toBe(0);
  });

  test("collapses exactly the examples that are 23 lines or more, in every page and variant", async ({
    page,
  }) => {
    for (const spec of PAGES) {
      await page.goto(url(spec.name));
      const ids = ["example", ...spec.variants.map((variant) => variant.id)];
      for (let at = 0; at < ids.length; at += 1) {
        const block = blocks(page).nth(at);
        await tab(block, "Code").click();
        const long = lineCount(spec.name, ids[at]!) >= COLLAPSES_FROM;
        if (long) await expect(wrapper(block)).toHaveAttribute("data-collapse", "collapsed");
        else {
          // The measure runs before the next paint: wait for it, then check it left the block whole.
          await page.evaluate(
            () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
          );
          await expect(wrapper(block)).not.toHaveAttribute("data-collapse");
        }
        expect(await toggle(block).count(), `${spec.name}/${ids[at]}`).toBe(long ? 1 : 0);
      }
    }
  });

  test("copies the whole file, collapsed or not", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const block = await openCode(page, LONG, "collapsed");
    const expected = exampleText(LONG, "example").replace(/\n$/, "");
    const copy = block.getByRole("button", { name: "Copy code" });
    await copy.click();
    await expect(block.locator(".code-status")).toHaveText("Copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expected);
    await toggle(block).click();
    await expect(wrapper(block)).toHaveAttribute("data-collapse", "expanded");
    await page.evaluate(() => navigator.clipboard.writeText("not the file"));
    await copy.click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(expected);
  });

  test("shows the whole file and no button without JavaScript", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(`${OWN}${url(LONG)}`);
    const block = blocks(page).first();
    await expect(wrapper(block)).not.toHaveAttribute("data-collapse");
    await expect(more(block)).toBeHidden();
    await expect(toggle(block)).toHaveCount(0);
    const seen = await geometry(block);
    expect(seen.shown).toBe(seen.whole);
    expect(seen.fadeHeight).toBe(0);
    await context.close();
  });

  for (const width of [320, 360, 390, 1280]) {
    test(`at ${width}px: no page scroll, the fade clear of the copy button, the sideways scroll by keyboard, a 44 px button`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      const block = await openCode(page, LONG, "collapsed");
      const seen = await geometry(block);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      // The copy button is at the top and the fade at the bottom, with the lines of the code between them.
      expect(seen.copyTop).toBeGreaterThanOrEqual(seen.blockTop);
      expect(seen.copyBottom).toBeLessThan(seen.fadeTop);
      expect(seen.copyHeight).toBeGreaterThanOrEqual(44);
      const pre = block.locator("[data-example-code] pre");
      expect(await pre.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true);
      await pre.focus();
      await expect(pre).toBeFocused();
      for (let step = 0; step < 6; step += 1) await page.keyboard.press("ArrowRight");
      // The browser scrolls a key press smoothly, so the position is read until it moves.
      await expect.poll(() => pre.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0);
      expect(await pre.evaluate((node) => node.scrollTop)).toBe(0);
      const box = await toggle(block).boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      await toggle(block).click();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  }

  test("is measured again when the width changes, because the lines wrap differently", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const block = await openCode(page, LONG, "collapsed");
    await toggle(block).click();
    await page.setViewportSize({ width: 320, height: 900 });
    // Under the width of the side by side layout the code is a tab again, and the preview is the one that shows. What the
    // visitor opened stays open when the code shows and is measured again.
    await tab(block, "Code").click();
    await expect(wrapper(block)).toHaveAttribute("data-collapse", "expanded");
    await toggle(block).click();
    await expect(wrapper(block)).toHaveAttribute("data-collapse", "collapsed");
  });

  test("expands when the browser scrolls the clipped box, as find in page does", async ({
    page,
  }) => {
    const block = await openCode(page, LONG, "collapsed");
    await block.locator("[data-example-code] pre").evaluate((node) => (node.scrollTop = 80));
    await expect(wrapper(block)).toHaveAttribute("data-collapse", "expanded");
    await expect(toggle(block)).toHaveText("Collapse code");
  });

  test("changes height at once, with no transition, so there is no motion to reduce", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const block = await openCode(page, LONG, "collapsed");
    const pre = block.locator("[data-example-code] pre");
    expect(await pre.evaluate((node) => getComputedStyle(node).transitionDuration)).toMatch(
      /^0s$|^1e-05s$/,
    );
    await toggle(block).click();
    const after = await pre.evaluate((node) => ({
      shown: node.clientHeight,
      whole: node.scrollHeight,
      animations: node.getAnimations().length,
    }));
    expect(after.shown).toBe(after.whole);
    expect(after.animations).toBe(0);
  });

  for (const theme of ["dark", "light"] as const) {
    for (const width of [320, 1280]) {
      test(`reaches WCAG AA and passes axe in the ${theme} theme at ${width}px, collapsed and expanded`, async ({
        page,
      }) => {
        await page.addInitScript((value) => localStorage.setItem("theme", value), theme);
        await page.setViewportSize({ width, height: 900 });
        const block = await openCode(page, LONG, "collapsed");
        const serious = async () =>
          (await new AxeBuilder({ page }).include("main").analyze()).violations
            .filter((v) => v.impact === "serious" || v.impact === "critical")
            .map((v) => v.id);
        await settle(page);
        const collapsed = await measureContrast(page);
        expect(collapsed.checked).toBeGreaterThan(20);
        expect(collapsed.offenders).toEqual([]);
        expect(await serious()).toEqual([]);
        // With the keyboard: a pointer over the button would start a color transition that the move of the button ends.
        await toggle(block).focus();
        await page.keyboard.press("Enter");
        await expect(wrapper(block)).toHaveAttribute("data-collapse", "expanded");
        await settle(page);
        expect((await measureContrast(page)).offenders).toEqual([]);
        expect(await serious()).toEqual([]);
      });
    }
  }
});

test.describe("side by side in the room of the right column", () => {
  const main = (page: Page) => blocks(page).first();
  const pane = (block: Locator, name: "Preview" | "Code") => block.getByRole("group", { name });
  const roles = (block: Locator) =>
    block.locator('[role="tablist"], [role="tab"], [role="tabpanel"]').count();
  const themeSwitch = (block: Locator) =>
    block.getByRole("button", { name: /^Preview in the (dark|light) theme$/ });
  const menuButton = (page: Page) => page.locator('[data-sidebar-toggle="menu"]');
  const tocButton = (page: Page) => page.locator('[data-sidebar-toggle="toc"]');

  for (const width of [SPLIT, 1280, 1440]) {
    test(`at ${width}px the main example shows the code and the preview together, with no tab roles`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(url(WIDE.name));
      const block = main(page);
      await expect(block).toHaveAttribute("data-split", "");
      expect(await roles(block)).toBe(0);
      await expect(block.getByRole("tablist")).toHaveCount(0);
      await expect(block.getByRole("tab")).toHaveCount(0);
      await expect(pane(block, "Preview")).toBeVisible();
      await expect(pane(block, "Code")).toBeVisible();
      const left = await pane(block, "Preview").boundingBox();
      const right = await pane(block, "Code").boundingBox();
      // Two halves of the box, the preview on the left and the code on the right, and the box is the two columns of the page.
      expect(left!.x + left!.width).toBeLessThanOrEqual(right!.x + 1);
      expect(Math.abs(left!.width - right!.width)).toBeLessThanOrEqual(2);
      const box = (await block.boundingBox())!.width;
      expect(box).toBeGreaterThanOrEqual(BOX_MIN);
      expect(box).toBeLessThanOrEqual(BOX_DEFAULT + 1);
      expect(left!.width).toBeGreaterThanOrEqual(BOX_MIN / 2 - 2);
    });
  }

  test("keeps the order of the page for the keyboard and for the eye: preview first, code second", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(url("side-card"));
    const block = main(page);
    const order = await block.evaluate((node) => {
      const stops = [
        ...node.querySelectorAll<HTMLElement>(
          'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((el) => el.getClientRects().length > 0);
      return stops.map((el) => ({
        pane: el.closest<HTMLElement>("[data-example-panel]")?.dataset.examplePanel ?? "bar",
        left: el.getBoundingClientRect().left,
      }));
    });
    const panes = order.map((stop) => stop.pane);
    // In the order of the DOM, which is the order of the Tab key: the bar, then the preview, then the code.
    expect(panes).toEqual(
      [...panes].sort(
        (a, b) => ["bar", "preview", "code"].indexOf(a) - ["bar", "preview", "code"].indexOf(b),
      ),
    );
    expect(panes).toContain("preview");
    expect(panes).toContain("code");
    // And on the screen every stop of the preview is left of every stop of the code, so the two orders agree.
    const previewRight = Math.max(...order.filter((s) => s.pane === "preview").map((s) => s.left));
    const codeLeft = Math.min(...order.filter((s) => s.pane === "code").map((s) => s.left));
    expect(previewRight).toBeLessThan(codeLeft);
  });

  test("keeps the theme switch on the preview, a 44 px target, and it works", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("theme", "dark"));
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(url(WIDE.name));
    const block = main(page);
    const toggle = block.getByRole("button", { name: "Preview in the light theme" });
    const switchBox = await toggle.boundingBox();
    const left = await pane(block, "Preview").boundingBox();
    const right = await pane(block, "Code").boundingBox();
    expect(switchBox!.x).toBeGreaterThanOrEqual(left!.x);
    expect(switchBox!.x + switchBox!.width).toBeLessThanOrEqual(left!.x + left!.width + 1);
    expect(switchBox!.x + switchBox!.width).toBeLessThanOrEqual(right!.x);
    expect(switchBox!.height).toBeGreaterThanOrEqual(44);
    await toggle.click();
    await expect(block.locator("[data-example-stage]")).toHaveAttribute(
      "data-preview-theme",
      "light",
    );
    // The code is not a preview: it keeps the theme of the page.
    await expect(pane(block, "Code")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe("dark");
  });

  test("the clipping check sees a half that is too narrow: the heading of Hero in a half of 361 px", async ({
    page,
  }) => {
    // The layout is forced under its width, as a check of the meter and not of the page.
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto(url("hero"));
    await main(page).evaluate((node) => node.setAttribute("data-split", ""));
    await main(page)
      .locator('[data-example-panel="code"]')
      .evaluate((node) => ((node as HTMLElement).hidden = false));
    const offenders = await clipped(main(page));
    expect(offenders.some((offender) => offender.startsWith("H1."))).toBe(true);
  });

  test("the clipping check sees a word that crosses the edge of its own card: ItemCard and StatRow in a half of 361 px", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    for (const name of ["item-card", "stat-row"]) {
      await page.goto(url(name));
      await main(page).evaluate((node) => node.setAttribute("data-split", ""));
      await main(page)
        .locator('[data-example-panel="code"]')
        .evaluate((node) => ((node as HTMLElement).hidden = false));
      const offenders = await clipped(main(page));
      expect(
        offenders.some((offender) => offender.startsWith("card:")),
        name,
      ).toBe(true);
    }
  });

  test("keeps the tabs of the variants at every width", async ({ page }) => {
    expect(WIDE.variants.length).toBeGreaterThan(0);
    for (const width of [320, SPLIT - 1, SPLIT, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(url(WIDE.name));
      const all = blocks(page);
      expect(await all.count()).toBe(1 + WIDE.variants.length);
      for (let at = 1; at < (await all.count()); at += 1) {
        const block = all.nth(at);
        await expect(block).not.toHaveAttribute("data-split");
        await expect(block.getByRole("tablist")).toBeVisible();
        await expect(block.getByRole("tab")).toHaveCount(2);
        await expect(block.getByRole("tabpanel", { name: "Preview" })).toBeVisible();
        await expect(block.getByRole("tabpanel", { name: "Code" })).toBeHidden();
      }
    }
  });

  test("follows the width of the window across the breakpoint, both ways, and keeps the tab and the theme", async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem("theme", "dark"));
    await page.setViewportSize({ width: SPLIT - 1, height: 900 });
    await page.goto(url(WIDE.name));
    const block = main(page);
    const stage = block.locator("[data-example-stage]");
    // Under the width: tabs, with their roles, and the preview open.
    await expect(block).not.toHaveAttribute("data-split");
    await expect(block.getByRole("tablist")).toBeVisible();
    await expect(tab(block, "Preview")).toHaveAttribute("aria-selected", "true");
    // The visitor shows the preview in the other theme, then opens the code.
    await block.getByRole("button", { name: "Preview in the light theme" }).click();
    await tab(block, "Code").click();
    await expect(block.getByRole("tabpanel", { name: "Code" })).toBeVisible();
    // Across the width: both panels, no roles, the switch is back, and the theme is still the one chosen.
    await page.setViewportSize({ width: SPLIT, height: 900 });
    await expect(block).toHaveAttribute("data-split", "");
    expect(await roles(block)).toBe(0);
    await expect(pane(block, "Preview")).toBeVisible();
    await expect(pane(block, "Code")).toBeVisible();
    await expect(stage).toHaveAttribute("data-preview-theme", "light");
    await expect(themeSwitch(block)).toHaveAttribute("aria-pressed", "true");
    // And back: the roles return, with the tab that was open, and the preview theme is kept for when it shows again.
    await page.setViewportSize({ width: SPLIT - 1, height: 900 });
    await expect(block).not.toHaveAttribute("data-split");
    await expect(block.getByRole("tablist")).toBeVisible();
    await expect(tab(block, "Code")).toHaveAttribute("aria-selected", "true");
    await expect(tab(block, "Code")).toHaveAttribute("tabindex", "0");
    await expect(tab(block, "Preview")).toHaveAttribute("tabindex", "-1");
    await expect(block.getByRole("tabpanel", { name: "Code" })).toBeVisible();
    await expect(block.getByRole("tabpanel", { name: "Preview" })).toBeHidden();
    await tab(block, "Preview").click();
    await expect(stage).toHaveAttribute("data-preview-theme", "light");
    await expect(themeSwitch(block)).toHaveAttribute("aria-pressed", "true");
    // The tab bar works again: the arrow keys move between the tabs.
    await tab(block, "Preview").focus();
    await page.keyboard.press("ArrowRight");
    await expect(tab(block, "Code")).toBeFocused();
    // A tablet that rotates: portrait is under the width and landscape is over it.
    await page.setViewportSize({ width: 820, height: 1180 });
    await expect(block.getByRole("tablist")).toBeVisible();
    await page.setViewportSize({ width: 1180, height: 820 });
    await expect(block).toHaveAttribute("data-split", "");
    expect(await roles(block)).toBe(0);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test("is decided before the first paint: no tab bar flashes and nothing moves when the page loads", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.addInitScript(() => {
      const w = window as unknown as { __shifts: number };
      w.__shifts = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as unknown as {
          value: number;
          hadRecentInput: boolean;
        }[])
          if (!entry.hadRecentInput) w.__shifts += entry.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto(url("side-card"));
    await page.waitForLoadState("networkidle");
    const shifts = await page.evaluate(() => (window as unknown as { __shifts: number }).__shifts);
    // The block is a few hundred pixels of a page of thousands: a layout that changed after the script would show here.
    expect(shifts).toBeLessThan(0.02);
  });

  test("keeps a short code in a column as tall as a tall preview, with the color of the code", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(url("source-to-html"));
    const block = main(page);
    const code = pane(block, "Code");
    const [panel, inside] = await Promise.all([
      code.boundingBox(),
      block.locator("[data-example-code] .code-block").boundingBox(),
    ]);
    // The code ends well above the bottom of the box, and the column goes on to the bottom in one color.
    expect(inside!.height).toBeLessThan(panel!.height - 100);
    const colors = await block.evaluate((node) => ({
      panel: getComputedStyle(node.querySelector('[data-example-panel="code"]')!).backgroundColor,
      code: getComputedStyle(node.querySelector("[data-example-code] .code-block")!)
        .backgroundColor,
    }));
    expect(colors.panel).toBe(colors.code);
    await expect(block.getByRole("button", { name: /^(Expand|Collapse) code$/ })).toHaveCount(0);
  });

  for (const theme of ["dark", "light"] as const) {
    test(`passes axe and the contrast meter in the ${theme} theme at 1280px, with the preview in the other theme`, async ({
      page,
    }) => {
      await page.addInitScript((value) => localStorage.setItem("theme", value), theme);
      await page.setViewportSize({ width: 1280, height: 900 });
      for (const name of ["button", "callout", "reference-table", "side-card"]) {
        await page.goto(url(name));
        await themeSwitch(main(page))
          .or(main(page).getByRole("button", { name: /^Preview in the light theme$/ }))
          .click();
        await settle(page);
        const results = await new AxeBuilder({ page }).include("main").analyze();
        const serious = results.violations.filter(
          (v) => v.impact === "serious" || v.impact === "critical",
        );
        expect({ name, ids: serious.map((v) => v.id) }).toEqual({ name, ids: [] });
        expect((await measureContrast(page)).offenders, name).toEqual([]);
      }
    });
  }

  test("keeps the docs menu at the top beside the title, the title in the text column, and the table of contents under the example", async ({
    page,
  }) => {
    for (const width of [1024, 1100, 1280, 1440, 1536]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(url(WIDE.name));
      const title = (await page.locator("article h1").first().boundingBox())!;
      const crumbs = (await page.getByRole("navigation", { name: "breadcrumb" }).boundingBox())!;
      const block = (await main(page).boundingBox())!;
      const menu = (await page.locator("#docs-menu").boundingBox())!;
      const toc = (await page.locator("#docs-toc").boundingBox())!;
      const preview = (await page.locator("h2#preview").boundingBox())!;
      // The menu starts at the height of the head of the page, not under the example.
      expect(menu.y).toBeLessThan(title.y);
      expect(menu.y + menu.height).toBeGreaterThan(block.y);
      expect(menu.x + menu.width).toBeLessThanOrEqual(title.x);
      // The head is in the text column, and the example under it is as wide as that column and the one of the table.
      expect(crumbs.y).toBeLessThan(title.y);
      expect(title.y).toBeLessThan(preview.y);
      expect(Math.abs(block.x - title.x)).toBeLessThanOrEqual(1);
      expect(block.width).toBeGreaterThan(title.width);
      // "On this page" starts under the example, in the column that the example takes.
      expect(toc.y).toBeGreaterThanOrEqual(block.y + block.height);
      expect(toc.x).toBeGreaterThanOrEqual(title.x + title.width);
      expect(block.x + block.width).toBeGreaterThan(toc.x);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    }
    await expect(page.locator('#docs-toc a[href="#preview"]')).toHaveCount(1);
  });

  test("keeps the tabs under 1100 px, where the box is under 800 px, with the sidebars shown", async ({
    page,
  }) => {
    for (const width of [1024, SPLIT - 1]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(url(WIDE.name));
      await expect(main(page)).not.toHaveAttribute("data-split");
      await expect(main(page).getByRole("tablist")).toBeVisible();
      expect((await main(page).boundingBox())!.width).toBeLessThan(BOX_MIN);
    }
  });

  test("gives the box more room when the docs menu is hidden, and keeps the split when the table of contents is", async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem("theme", "dark"));
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(url(WIDE.name));
    const block = main(page);
    const stage = block.locator("[data-example-stage]");
    const width = async () => (await block.boundingBox())!.width;
    await expect(block).toHaveAttribute("data-split", "");
    expect(await width()).toBeLessThanOrEqual(BOX_DEFAULT + 1);
    // The table of contents is hidden: the box already has its room, and it is the same box.
    await tocButton(page).click();
    await expect(block).toHaveAttribute("data-split", "");
    expect(Math.abs((await width()) - BOX_DEFAULT)).toBeLessThanOrEqual(2);
    // The docs menu too: the box is wider still, and it splits in wider halves.
    await menuButton(page).click();
    await expect.poll(width).toBeGreaterThan(BOX_DEFAULT + 100);
    await expect(block).toHaveAttribute("data-split", "");
    await expect(pane(block, "Code")).toBeVisible();
    expect(await roles(block)).toBe(0);
    // Both are shown again, and the box is what it was.
    await menuButton(page).click();
    await tocButton(page).click();
    await expect.poll(width).toBeLessThanOrEqual(BOX_DEFAULT + 1);
    await expect(block).toHaveAttribute("data-split", "");
    await expect(stage).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test("keeps the tabs of a page whose preview needs more than a half", async ({ page }) => {
    const tabsOnly = PAGES.filter((spec) => spec.tabsOnly).map((spec) => spec.name);
    expect([...tabsOnly].sort()).toEqual(
      ["catalog-filter", "command-table", "hero", "item-card", "site-footer", "stat-row"].sort(),
    );
    await page.setViewportSize({ width: 1280, height: 900 });
    for (const name of tabsOnly) {
      await page.goto(url(name));
      await expect(main(page)).not.toHaveAttribute("data-split");
      await expect(main(page).getByRole("tablist")).toBeVisible();
      await expect(main(page).getByRole("tabpanel", { name: "Preview" })).toBeVisible();
      await expect(main(page).getByRole("tabpanel", { name: "Code" })).toBeHidden();
    }
  });
});

test.describe("the footer of the kit's own site", () => {
  test("names the site docs-sitekit, with the license and the version, and no copyright sign", async ({
    page,
  }) => {
    await page.goto(`${BASE}/docs/components/`);
    const legal = page.locator("footer").locator("span").filter({ hasText: "MIT licensed" });
    await expect(legal).toHaveText(/^docs-sitekit · MIT licensed · v\d+\.\d+\.\d+$/);
    await expect(legal).not.toContainText("©");
  });
});

// The Vue and Svelte versions of a component are shown as text: its files, its props and its source. This site renders
// only React, so nothing of either framework may reach the page.
const ASTRO_ONLY = PAGES.filter(
  (spec) => !registry.components[spec.name]!.files.some((file) => file.endsWith(".tsx")),
);
const FLAVOR_PAGES = [
  { name: "vue", label: "Vue", extension: ".vue", runtime: "vue" },
  { name: "svelte", label: "Svelte", extension: ".svelte", runtime: "svelte" },
] as const;

for (const flavor of FLAVOR_PAGES) {
  const written = PAGES.filter((spec) => registry.components[spec.name]!.flavors?.[flavor.name]);
  const tables = flavorProps(flavor.name);
  const sourcesOf = (name: string) =>
    registry.components[name]!.flavors![flavor.name]!.files.filter((file) =>
      file.endsWith(flavor.extension),
    );
  const textOf = (file: string) =>
    readFileSync(join(TEMPLATE, "flavors", flavor.name, file), "utf8").replace(/\n$/, "");
  const section = `section[aria-labelledby=${flavor.name}]`;
  const nameRule = new RegExp(flavor.runtime, "i");

  test.describe(`the ${flavor.label} section of a component page`, () => {
    test("covers every page: written in the flavor, or an Astro file that a site of it has too", () => {
      expect(written.length + ASTRO_ONLY.length).toBe(PAGES.length);
      expect(written.length).toBeGreaterThan(10);
    });

    for (const spec of written) {
      test.describe(spec.title, () => {
        test("lists the files, the tables of props, and one closed disclosure per source", async ({
          page,
        }) => {
          await page.goto(url(spec.name));
          await expect(page.locator(`h2#${flavor.name}`)).toHaveText(`In ${flavor.label}`);
          const files = registry.components[spec.name]!.flavors![flavor.name]!.files;
          await expect(page.locator(`${section} ul code`)).toHaveText(files);
          for (const table of tables[spec.name]!) {
            const region = page.getByRole("region", {
              name: `${table.label} in ${flavor.label}`,
              exact: true,
            });
            await expect(region.locator("tbody tr")).toHaveCount(table.rows.length);
          }
          const details = page.locator(`${section} details`);
          await expect(details).toHaveCount(sourcesOf(spec.name).length);
          for (const item of await details.all())
            await expect(item).not.toHaveAttribute("open", "");
          // The page links to the section from the table of contents.
          await expect(page.locator(`a[href="#${flavor.name}"]`).first()).toBeAttached();
        });

        test(`shows the text of the ${flavor.extension} file when a disclosure is open`, async ({
          page,
        }) => {
          await page.goto(url(spec.name));
          const details = page.locator(`${section} details`);
          const sources = sourcesOf(spec.name);
          for (let at = 0; at < sources.length; at += 1) {
            await details.nth(at).locator("summary").click();
            const code = details.nth(at).locator("code").last();
            expect(await code.evaluate((node) => node.textContent)).toBe(textOf(sources[at]!));
          }
        });

        test(`loads no ${flavor.label}: no script and no request names it`, async ({ page }) => {
          const requests: string[] = [];
          page.on("request", (request) => requests.push(request.url()));
          await page.goto(url(spec.name));
          await page.waitForLoadState("networkidle");
          expect(requests.filter((request) => nameRule.test(request))).toEqual([]);
          const html = await page.content();
          expect(html).not.toMatch(new RegExp(`<script[^>]+src="[^"]*${flavor.runtime}`, "i"));
          expect(html).not.toContain(`@astrojs/${flavor.name}`);
        });

        for (const width of [320, 1280]) {
          test(`does not scroll sideways at ${width}px with every disclosure open`, async ({
            page,
          }) => {
            await page.setViewportSize({ width, height: 900 });
            await page.goto(url(spec.name));
            for (const summary of await page.locator(`${section} summary`).all())
              await summary.click();
            expect(await overflow(page)).toBeLessThanOrEqual(0);
          });
        }

        for (const theme of ["dark", "light"] as const) {
          test(`reaches WCAG AA in the ${theme} theme at 320px with every disclosure open`, async ({
            page,
          }) => {
            await page.addInitScript((value) => localStorage.setItem("theme", value), theme);
            await page.setViewportSize({ width: 320, height: 900 });
            await page.goto(url(spec.name));
            for (const summary of await page.locator(`${section} summary`).all())
              await summary.click();
            await settle(page);
            expect((await measureContrast(page)).offenders).toEqual([]);
          });
        }
      });
    }

    test("reads without JavaScript: the section is there and a disclosure opens with no script", async ({
      browser,
    }) => {
      const context = await browser.newContext({ javaScriptEnabled: false });
      const page = await context.newPage();
      await page.goto(`${OWN}${url("tone-badge")}`);
      await expect(page.locator(`h2#${flavor.name}`)).toBeVisible();
      const summary = page.locator(`${section} summary`).first();
      await expect(summary).toBeVisible();
      await expect(page.locator(`${section} details code`).last()).toBeHidden();
      await summary.click();
      await expect(page.locator(`${section} details code`).last()).toBeVisible();
      await context.close();
    });

    test("keeps a disclosure at 44 px high on a phone, with the pointer of the buttons", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 900 });
      await page.goto(url("tone-badge"));
      const summary = page.locator(`${section} summary`).first();
      expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await summary.evaluate((node) => getComputedStyle(node).cursor)).toBe("pointer");
    });

    for (const spec of ASTRO_ONLY) {
      test(`${spec.title} says that it is an Astro file that a ${flavor.label} site has too, and shows no source`, async ({
        page,
      }) => {
        await page.goto(url(spec.name));
        await expect(page.locator(`h2#${flavor.name}`)).toHaveText(`In ${flavor.label}`);
        await expect(page.locator(section)).toContainText("Astro file");
        await expect(page.locator(`${section} details`)).toHaveCount(0);
      });
    }
  });
}

test("a page shows the sections in the order of the flavors, Vue and then Svelte, after the variants", async ({
  page,
}) => {
  await page.goto(url("tone-badge"));
  const ids = await page.locator("main h2").evaluateAll((nodes) => nodes.map((node) => node.id));
  expect(ids.indexOf("vue")).toBeGreaterThan(-1);
  expect(ids.indexOf("svelte")).toBe(ids.indexOf("vue") + 1);
  expect(ids.indexOf("vue")).toBeGreaterThan(ids.indexOf("variants"));
});
