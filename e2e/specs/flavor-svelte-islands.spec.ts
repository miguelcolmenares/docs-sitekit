import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Browser, Locator, Page, Response } from "@playwright/test";
import { measureContrast } from "../support/contrast";
import { observeVitals, readVitals } from "../support/vitals";

/** The HTML without its comments, found with `indexOf`: a pattern that removes `<!--...-->` can leave a new `<!--` behind. */
const withoutComments = (html: string): string => {
  let out = "";
  let from = 0;
  for (;;) {
    const open = html.indexOf("<!--", from);
    if (open === -1) return out + html.slice(from);
    out += html.slice(from, open);
    const close = html.indexOf("-->", open + 4);
    if (close === -1) return out;
    from = close + 3;
  }
};

// The two interactive islands of the Svelte flavor, CommandBox and SourceToHtmlTabs (task #147 of the plan #142).
// verify-package.mjs, section 5i, applies the flavor to a site made by `init`, adds the fixture page `flavor-islands` and
// builds it. The page has each island twice: the Svelte component, which `{ CommandBox }` and `{ SourceToHtmlTabs }` reach
// from a path with no extension, and the React file, named with its extension. Every behavior below runs on both, so the
// React one proves that the test is right and the Svelte one has to give the same answer. What the React files do is listed
// in the pull requests of #136 and #147, and each item has a test here.
//
// The site is a repository called `flavor-svelte`, served under /flavor-svelte/ on `E2E_PORT + 9`, the port
// after the Vue fixture.
const SITE = `http://127.0.0.1:${Number(process.env.E2E_PORT ?? 4401) + 9}`;
const BASE = "/flavor-svelte/";
const PAGE = `${BASE}flavor-islands/`;
const WIDTHS = [320, 360, 390, 1280];
const FLAVORS = ["svelte", "react"] as const;
type Flavor = (typeof FLAVORS)[number];

test.use({ baseURL: SITE });

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const theme = (page: Page, value: "dark" | "light") =>
  page.addInitScript((chosen) => localStorage.setItem("theme", chosen), value);
// A color transition is not a color: the colors are read when it has ended.
const settle = (page: Page) =>
  page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)));

/** Every message of the console that is a warning or an error, and every error the page throws. */
function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (["warning", "error"].includes(message.type()))
      problems.push(`${message.type()}: ${message.text()}`);
  });
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  return problems;
}

/**
 * Scroll the real `SourceToHtml` to the reader, and wait until every island of the page has hydrated (Astro removes `ssr`
 * from it). A press before that does nothing, as on any page where a button waits for `client:visible`.
 */
async function hydrated(page: Page) {
  await page.locator('[data-flavor-list="svelte-source"] [data-st-bar]').scrollIntoViewIfNeeded();
  await page.waitForFunction(
    () => document.querySelector("astro-island[ssr]") === null,
    undefined,
    {
      timeout: 10_000,
    },
  );
}

type Shape = string | { tag: string; attrs: [string, string][]; children: Shape[] };

/**
 * What the islands of a list are, as a tree of tags, attributes and text, without the comments that Svelte leaves around a
 * list. The `astro-island` element itself is left out, because its address and its id differ for each component.
 */
const shapeOf = (page: Page, list: string) =>
  page.locator(`[data-flavor-list="${list}"]`).evaluate((root) => {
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
            // `@lucide/svelte` adds the class `lucide-icon` to every icon, which `lucide-react` does not. It is the one
            // difference in the classes of the two, and it is read out of the comparison.
            .map((attribute): [string, string] => [
              attribute.name,
              attribute.name === "class"
                ? attribute.value.replace(/ ?\blucide-icon\b/, "")
                : attribute.value,
            ])
            .sort(([a], [b]) => (a < b ? -1 : 1)),
          children: [...node.childNodes].flatMap(shape),
        },
      ];
    };
    return [...root.querySelectorAll("astro-island")].flatMap((island) =>
      [...island.childNodes].flatMap(shape),
    );
  });

/** The same list as seen by a browser that runs no script: the HTML the server sent. */
async function serverShape(browser: Browser, list: string) {
  const context = await browser.newContext({ baseURL: SITE, javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(PAGE);
  const shape = await shapeOf(page, list);
  await context.close();
  return shape;
}

const boxes = (page: Page, flavor: Flavor) =>
  page.locator(`[data-flavor-list="${flavor}-box"] > astro-island`);
const copyButton = (box: Locator) => box.getByRole("button");
/** What a user can tell about a box: the name of its button, what the live region says, and whether the check is shown. */
const stateOf = (box: Locator) =>
  box.evaluate((root) => {
    const button = root.querySelector("button")!;
    return {
      name: button.getAttribute("aria-label"),
      status: button.querySelector("[aria-live]")?.textContent ?? null,
      checked: button.querySelector("svg")?.classList.contains("text-brand") ?? false,
    };
  });

test.describe("CommandBox written in Svelte", () => {
  test("is the same element tree as the React box: in the HTML of the server, and after it hydrates", async ({
    browser,
    page,
  }) => {
    const svelteServer = await serverShape(browser, "svelte-box");
    expect(svelteServer).toHaveLength(4);
    expect(svelteServer).toEqual(await serverShape(browser, "react-box"));
    await page.goto(PAGE);
    await hydrated(page);
    // Hydrating changes nothing the server sent: a production build of Svelte prints no mismatch warning, so this is where
    // a mismatch would show.
    expect(await shapeOf(page, "svelte-box")).toEqual(svelteServer);
    expect(await shapeOf(page, "react-box")).toEqual(svelteServer);
  });

  test("has the command in the HTML that the server sends, and the button of the box is there too", async ({
    browser,
  }) => {
    const context = await browser.newContext({ baseURL: SITE, javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(PAGE);
    for (const flavor of FLAVORS) {
      const first = boxes(page, flavor).first();
      await expect(first.locator("code")).toHaveText("npx docs-sitekit init");
      await expect(first.locator("code")).toHaveAttribute("tabindex", "0");
      await expect(first.locator("[aria-hidden='true']").first()).toHaveText("$");
      await expect(copyButton(first)).toHaveCount(1);
      await expect(first.locator("[aria-live='polite']")).toHaveText("");
    }
    await context.close();
  });

  for (const flavor of FLAVORS) {
    test.describe(`the ${flavor} box`, () => {
      test("copies its command, says Copied in the live region, shows the check, and goes back", async ({
        page,
        context,
      }) => {
        await context.grantPermissions(["clipboard-read", "clipboard-write"]);
        await page.goto(PAGE);
        await hydrated(page);
        const box = boxes(page, flavor).first();
        expect(await stateOf(box)).toEqual({
          name: "Copy command: npx docs-sitekit init",
          status: "",
          checked: false,
        });
        await copyButton(box).click();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
          "npx docs-sitekit init",
        );
        await expect(box.locator("[aria-live='polite']")).toHaveText("Copied");
        expect((await stateOf(box)).checked).toBe(true);
        // It goes back after 1800 ms.
        await expect(box.locator("[aria-live='polite']")).toHaveText("", { timeout: 4000 });
        expect((await stateOf(box)).checked).toBe(false);
      });

      test("starts the time again on a second copy", async ({ page, context }) => {
        await context.grantPermissions(["clipboard-read", "clipboard-write"]);
        await page.goto(PAGE);
        await hydrated(page);
        const box = boxes(page, flavor).first();
        await copyButton(box).click();
        await page.waitForTimeout(1200);
        await copyButton(box).click();
        // 2200 ms after the first copy and 1000 ms after the second: the first time would have ended, the second has not.
        await page.waitForTimeout(1000);
        await expect(box.locator("[aria-live='polite']")).toHaveText("Copied");
        await expect(box.locator("[aria-live='polite']")).toHaveText("", { timeout: 3000 });
      });

      test("shows nothing, and throws nothing, when the browser refuses the copy", async ({
        page,
      }) => {
        const problems = watchConsole(page);
        await page.addInitScript(() => {
          Object.defineProperty(navigator, "clipboard", {
            configurable: true,
            value: {
              writeText: () => Promise.reject(new DOMException("denied", "NotAllowedError")),
            },
          });
        });
        await page.goto(PAGE);
        await hydrated(page);
        const box = boxes(page, flavor).first();
        await copyButton(box).click();
        await page.waitForTimeout(300);
        expect(await stateOf(box)).toEqual({
          name: "Copy command: npx docs-sitekit init",
          status: "",
          checked: false,
        });
        await expect(box.locator("code")).toHaveText("npx docs-sitekit init");
        expect(problems).toEqual([]);
      });

      test("shows nothing, and throws nothing, when the page has no clipboard", async ({
        page,
      }) => {
        const problems = watchConsole(page);
        await page.addInitScript(() => {
          Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
        });
        await page.goto(PAGE);
        await hydrated(page);
        const box = boxes(page, flavor).first();
        await copyButton(box).click();
        await page.waitForTimeout(300);
        expect((await stateOf(box)).status).toBe("");
        expect(problems).toEqual([]);
      });

      test("names its button by `label` when there is one, and by the command when there is not", async ({
        page,
      }) => {
        await page.goto(PAGE);
        await expect(copyButton(boxes(page, flavor).nth(0))).toHaveAccessibleName(
          "Copy command: npx docs-sitekit init",
        );
        await expect(copyButton(boxes(page, flavor).nth(1))).toHaveAccessibleName(
          "Copy the install command",
        );
        await expect(copyButton(boxes(page, flavor).nth(2))).toHaveAccessibleName(
          "Copy command: npm run build",
        );
      });

      test("adds `className` after its own classes", async ({ page }) => {
        await page.goto(PAGE);
        const classes = await boxes(page, flavor).nth(2).locator("> div").getAttribute("class");
        expect(classes?.startsWith("flex w-full max-w-xl")).toBe(true);
        expect(classes?.endsWith(" mt-2")).toBe(true);
        expect(await boxes(page, flavor).nth(0).locator("> div").getAttribute("class")).not.toMatch(
          /mt-2/,
        );
      });

      test("takes the focus on the command and then on the button, and Enter copies", async ({
        page,
        context,
      }) => {
        await context.grantPermissions(["clipboard-read", "clipboard-write"]);
        await page.goto(PAGE);
        await hydrated(page);
        const box = boxes(page, flavor).nth(1);
        await box.locator("code").focus();
        await expect(box.locator("code")).toBeFocused();
        await page.keyboard.press("Tab");
        await expect(copyButton(box)).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(box.locator("[aria-live='polite']")).toHaveText("Copied");
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("npm install");
      });

      test("scrolls a long command inside the box, and the page does not widen", async ({
        page,
      }) => {
        await page.setViewportSize({ width: 320, height: 800 });
        await page.goto(PAGE);
        const code = boxes(page, flavor).nth(3).locator("code");
        const scrolls = await code.evaluate((node) => node.scrollWidth > node.clientWidth);
        expect(scrolls).toBe(true);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
      });
    });
  }

  test("copies from the box of the hero, which hydrates when it is visible", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const problems = watchConsole(page);
    await page.goto(BASE);
    const box = page.locator("astro-island[component-export='CommandBox']").first();
    // The wrapper of a Svelte island has no box of its own, so Playwright does not scroll to it: the command inside does.
    await box.locator("code").scrollIntoViewIfNeeded();
    await page.waitForFunction(
      () => {
        const island = document.querySelector("astro-island[component-export='CommandBox']");
        return island !== null && !island.hasAttribute("ssr");
      },
      undefined,
      { timeout: 10_000 },
    );
    const command = (await box.locator("code").textContent()) ?? "";
    expect(command.length).toBeGreaterThan(0);
    await copyButton(box).click();
    await expect(box.locator("[aria-live='polite']")).toHaveText("Copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(command);
    expect(problems).toEqual([]);
  });
});

test.describe("SourceToHtmlTabs written in Svelte", () => {
  const tabs = (page: Page, flavor: string) => page.locator(`[data-flavor-list="${flavor}"]`);
  const activePanels = (root: Locator) =>
    root.evaluate((node) =>
      [...node.querySelectorAll("[data-st-panel]")]
        .filter((panel) => panel.hasAttribute("data-active"))
        .map(
          (panel) =>
            `${(panel as HTMLElement).dataset.stPanel}:${(panel as HTMLElement).dataset.sample}`,
        ),
    );

  test("is the same element tree as the React bar: in the HTML of the server, and after it hydrates", async ({
    browser,
    page,
  }) => {
    const svelteServer = await serverShape(browser, "svelte-tabs");
    expect(svelteServer.length).toBeGreaterThan(0);
    // The bar is the first thing in the wrapper. The panels after it are the page's own, the same text for both.
    const bar = (shape: Shape[]) =>
      shape.filter(
        (item) => typeof item !== "string" && item.attrs.some(([name]) => name === "data-st-bar"),
      );
    expect(bar(svelteServer)).toHaveLength(1);
    const reactServer = await serverShape(browser, "react-tabs");
    // The ids of the tabs hold the scope, which differs for the two bars: it is read out of the comparison.
    const unscoped = (shape: Shape[], scope: string) =>
      JSON.parse(JSON.stringify(shape).split(scope).join("SCOPE"));
    expect(unscoped(bar(svelteServer), "svelte-tabs")).toEqual(
      unscoped(bar(reactServer), "react-tabs"),
    );
    await page.goto(PAGE);
    await hydrated(page);
    expect(await shapeOf(page, "svelte-tabs")).toEqual(svelteServer);
  });

  for (const flavor of ["svelte-tabs", "react-tabs"]) {
    test.describe(`the ${flavor.split("-")[0]} bar`, () => {
      test("starts on the first sample and the preview, and the panels follow", async ({
        page,
      }) => {
        await page.goto(PAGE);
        await hydrated(page);
        const root = tabs(page, flavor);
        await expect(root.getByRole("button", { name: "Heading and list" })).toHaveAttribute(
          "aria-pressed",
          "true",
        );
        await expect(root.getByRole("tab", { name: "Preview" })).toHaveAttribute(
          "aria-selected",
          "true",
        );
        await expect(root.getByRole("tab", { name: "HTML" })).toHaveAttribute(
          "aria-selected",
          "false",
        );
        expect(await activePanels(root)).toEqual(["source:0", "preview:0"]);
      });

      test("changes the source and the preview together when a sample is chosen, and moves the ids of the tabs", async ({
        page,
      }) => {
        await page.goto(PAGE);
        await hydrated(page);
        const root = tabs(page, flavor);
        await root.getByRole("button", { name: "Callout and link" }).click();
        await expect(root.getByRole("button", { name: "Callout and link" })).toHaveAttribute(
          "aria-pressed",
          "true",
        );
        await expect(root.getByRole("button", { name: "Heading and list" })).toHaveAttribute(
          "aria-pressed",
          "false",
        );
        expect(await activePanels(root)).toEqual(["source:1", "preview:1"]);
        await expect(root.getByRole("tab", { name: "Preview" })).toHaveAttribute(
          "aria-controls",
          `${flavor}-panel-1-preview`,
        );
        await root.getByRole("tab", { name: "HTML" }).click();
        expect(await activePanels(root)).toEqual(["source:1", "html:1"]);
        await expect(root.getByRole("tab", { name: "HTML" })).toHaveAttribute(
          "aria-controls",
          `${flavor}-panel-1-html`,
        );
        // The panel that a tab controls is in the page.
        await expect(page.locator(`#${flavor}-panel-1-html`)).toHaveCount(1);
      });

      test("moves between the tabs with the arrow keys, Home and End, and the focus follows", async ({
        page,
      }) => {
        await page.goto(PAGE);
        await hydrated(page);
        const root = tabs(page, flavor);
        const preview = root.getByRole("tab", { name: "Preview" });
        const html = root.getByRole("tab", { name: "HTML" });
        await preview.focus();
        // Only the chosen tab is in the tab order.
        await expect(preview).toHaveAttribute("tabindex", "0");
        await expect(html).toHaveAttribute("tabindex", "-1");
        const walk: [string, "Preview" | "HTML"][] = [
          ["ArrowRight", "HTML"],
          ["ArrowRight", "Preview"],
          ["ArrowDown", "HTML"],
          ["ArrowDown", "Preview"],
          ["ArrowLeft", "HTML"],
          ["ArrowLeft", "Preview"],
          ["ArrowUp", "HTML"],
          ["ArrowUp", "Preview"],
          ["End", "HTML"],
          ["End", "HTML"],
          ["Home", "Preview"],
          ["Home", "Preview"],
        ];
        for (const [key, expected] of walk) {
          await page.keyboard.press(key);
          const chosen = root.getByRole("tab", { name: expected });
          await expect(chosen).toHaveAttribute("aria-selected", "true");
          await expect(chosen).toBeFocused();
          await expect(chosen).toHaveAttribute("tabindex", "0");
        }
        await page.keyboard.press("ArrowRight");
        expect(await activePanels(root)).toEqual(["source:0", "html:0"]);
      });

      test("ignores a key that is not one of the tab keys", async ({ page }) => {
        await page.goto(PAGE);
        await hydrated(page);
        const root = tabs(page, flavor);
        const preview = root.getByRole("tab", { name: "Preview" });
        await preview.focus();
        for (const key of ["a", "Enter", "Escape", "PageDown"]) {
          await page.keyboard.press(key);
          await expect(preview).toHaveAttribute("aria-selected", "true");
        }
        expect(await activePanels(root)).toEqual(["source:0", "preview:0"]);
      });
    });
  }

  test("ends in the same state as the React bar after the same presses", async ({ page }) => {
    await page.goto(PAGE);
    await hydrated(page);
    const states: unknown[] = [];
    for (const flavor of ["svelte-tabs", "react-tabs"]) {
      const root = tabs(page, flavor);
      await root.getByRole("button", { name: "Code block" }).click();
      await root.getByRole("tab", { name: "Preview" }).focus();
      await page.keyboard.press("ArrowRight");
      await root.getByRole("button", { name: "Callout and link" }).click();
      await page.keyboard.press("Home");
      const bar = await root.locator("[data-st-bar]").evaluate((node) => node.outerHTML);
      // The comments that Svelte leaves around a list are not part of what the bar is.
      states.push({
        bar: withoutComments(bar).split(flavor).join("SCOPE"),
        panels: await activePanels(root),
      });
    }
    expect(states[0]).toEqual(states[1]);
  });

  test("in the real SourceToHtml, hides the bar without JavaScript and shows every panel", async ({
    browser,
  }) => {
    const context = await browser.newContext({ baseURL: SITE, javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(PAGE);
    const root = tabs(page, "svelte-source");
    await expect(root.locator("[data-st-bar]")).toBeHidden();
    await expect(root.locator("[data-st-panel]")).toHaveCount(9);
    for (const panel of await root.locator("[data-st-panel]").all())
      await expect(panel).toBeVisible();
    await context.close();
  });

  test("in the real SourceToHtml, shows the bar once it hydrates and chooses panels in the grid", async ({
    page,
  }) => {
    const problems = watchConsole(page);
    await page.goto(PAGE);
    await hydrated(page);
    const root = tabs(page, "svelte-source");
    await expect(root.locator("[data-st-bar]")).toBeVisible();
    expect(await activePanels(root)).toEqual(["source:0", "preview:0"]);
    await root.getByRole("button", { name: "Code block" }).click();
    await root.getByRole("tab", { name: "HTML" }).click();
    expect(await activePanels(root)).toEqual(["source:2", "html:2"]);
    await expect(root.locator("[data-st-panel='html'][data-active]")).toContainText("astro-code");
    await expect(root.locator("[data-st-panel='preview'][data-active]")).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test("changing the sample or the view moves nothing on the page (CLS 0)", async ({ page }) => {
    await observeVitals(page);
    await page.goto(PAGE);
    await page.waitForLoadState("networkidle");
    await hydrated(page);
    const root = tabs(page, "svelte-source");
    const before = await root.locator(".st-stack").first().boundingBox();
    await root.getByRole("button", { name: "Code block" }).click();
    await root.getByRole("tab", { name: "HTML" }).click();
    await page.waitForTimeout(300);
    const after = await root.locator(".st-stack").first().boundingBox();
    expect(after?.height).toBe(before?.height);
    expect((await readVitals(page)).cls).toBeLessThan(0.001);
  });

  test("has no element with an id that another one has", async ({ page }) => {
    await page.goto(PAGE);
    await hydrated(page);
    const duplicates = await page.evaluate(() => {
      const ids = [...document.querySelectorAll("[id]")].map((node) => node.id);
      return ids.filter((id, index) => ids.indexOf(id) !== index);
    });
    expect(duplicates).toEqual([]);
  });
});

test.describe("the islands, together", () => {
  test("hydrate each on its own directive, with no warning and no error in the console", async ({
    page,
  }) => {
    const problems = watchConsole(page);
    await page.goto(PAGE);
    await hydrated(page);
    const islands = await page
      .locator("astro-island")
      .evaluateAll((nodes) =>
        nodes.map(
          (node) => `${node.getAttribute("component-export")}:${node.getAttribute("client")}`,
        ),
      );
    expect(islands.filter((island) => island === "CommandBox:load")).toHaveLength(8);
    expect(islands.filter((island) => island === "SourceToHtmlTabs:visible")).toHaveLength(1);
    expect(islands.filter((island) => island === "SourceToHtmlTabs:load")).toHaveLength(2);
    expect(problems).toEqual([]);
  });

  test("make no request to another host", async ({ page }) => {
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.url()));
    await page.goto(PAGE);
    await hydrated(page);
    await page.waitForLoadState("networkidle");
    expect(requests.filter((url) => !url.startsWith(SITE) && !url.startsWith("data:"))).toEqual([]);
  });

  test("load Svelte on the page that has them, and a page that has none does not", async ({
    page,
  }) => {
    const loaded = async (path: string) => {
      const bodies: string[] = [];
      const listener = async (response: Response) => {
        if (response.url().endsWith(".js")) bodies.push(await response.text());
      };
      page.on("response", listener);
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      page.off("response", listener);
      return bodies.filter((text) => /__svelte|svelte\.dev\/e\//.test(text)).length;
    };
    expect(await loaded(PAGE)).toBeGreaterThan(0);
    expect(await loaded(`${BASE}flavor-tone-badge/`)).toBe(0);
    expect(await loaded(`${BASE}docs/getting-started/`)).toBe(0);
  });

  for (const width of WIDTHS) {
    test(`fit at ${width}px: no horizontal scroll, and the buttons of the tabs are 44 px high`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(PAGE);
      await hydrated(page);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      const heights = await page
        .locator("[data-st-bar] button")
        .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height));
      expect(heights.length).toBeGreaterThan(0);
      for (const height of heights) expect(height).toBeGreaterThanOrEqual(44);
      // The two flavors wrap the same way: each Svelte box is as wide and as high as its React twin.
      const sizes = (flavor: Flavor) =>
        page
          .locator(`[data-flavor-list="${flavor}-box"] > astro-island > div`)
          .evaluateAll((nodes) =>
            nodes.map((node) => {
              const box = node.getBoundingClientRect();
              return [Math.round(box.width), Math.round(box.height)];
            }),
          );
      expect(await sizes("svelte")).toEqual(await sizes("react"));
    });
  }

  for (const value of ["dark", "light"] as const) {
    for (const width of [320, 1280]) {
      test(`reach WCAG AA in the ${value} theme at ${width}px`, async ({ page }) => {
        await theme(page, value);
        await page.setViewportSize({ width, height: 900 });
        await page.goto(PAGE);
        await hydrated(page);
        expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(value);
        await settle(page);
        const { offenders, checked } = await measureContrast(page);
        expect(checked).toBeGreaterThan(10);
        expect(offenders).toEqual([]);
      });
    }

    test(`have no accessibility violation in the ${value} theme`, async ({ page }) => {
      await theme(page, value);
      await page.goto(PAGE);
      await hydrated(page);
      await settle(page);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((violation) => violation.id)).toEqual([]);
    });
  }
});
