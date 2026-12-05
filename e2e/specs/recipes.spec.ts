import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { measureContrast } from "../support/contrast";

// The recipes of "Extending your site" (docs/extend-*.md). Each one is a folder in e2e/recipes/ that verify-package.mjs
// applied to a site made by `sitekit init`, built, and checked with `sitekit check`. This file drives the result. The
// commands the pages name (add, upgrade, check, build:tokens) are run by verify-package.mjs, section 5d.
//
// The site is a repository called `recipes`, served under /recipes/ on the third port after the one of the generated site.
const SITE = `http://127.0.0.1:${Number(process.env.E2E_PORT ?? 4401) + 3}`;
const BASE = "/recipes/";
// A recipe that adds a framework has a site of its own (OWN_SITE_RECIPES in scripts/recipes.mjs): the repository `vue-site`,
// served under /vue-site/ on the fifth port after the one of the generated site.
const VUE_SITE = `http://127.0.0.1:${Number(process.env.E2E_PORT ?? 4401) + 5}`;
const VUE_BASE = "/vue-site/";
// The same for `svelte-site`, on the sixth port after the one of the generated site.
const SVELTE_SITE = `http://127.0.0.1:${Number(process.env.E2E_PORT ?? 4401) + 6}`;
const SVELTE_BASE = "/svelte-site/";
// The site that has both recipes and a page with the three frameworks (COMBINATIONS in scripts/recipes.mjs): `three-site`, on the
// seventh port after the one of the generated site.
const THREE_SITE = `http://127.0.0.1:${Number(process.env.E2E_PORT ?? 4401) + 7}`;
const THREE_BASE = "/three-site/";

test.use({ baseURL: SITE });

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const theme = (page: Page, value: "dark" | "light") =>
  page.addInitScript((chosen) => localStorage.setItem("theme", chosen), value);
// A color transition is not a color: the colors are read when it has ended.
const settle = (page: Page) =>
  page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)));
/** A token as the browser computes it: `var(--sk-surface)` as the `rgb(...)` text a style reports. */
const token = (page: Page, name: string) =>
  page.evaluate((property) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${property})`;
    document.body.append(probe);
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
  }, name);

test.describe("recipe demo-previews: isolated prebuilt examples in a packed consumer", () => {
  const route = `${BASE}docs/prebuilt-counter/`;
  test("runs local classic assets under the base path and keeps the preview isolated", async ({
    page,
  }) => {
    await theme(page, "dark");
    await page.goto(route);
    const frame = page.frameLocator('iframe[title="Counter preview"]');
    await frame.getByRole("button", { name: "Count 0" }).click();
    await expect(frame.getByRole("button", { name: "Count 1" })).toBeVisible();
    await expect(frame.getByRole("status")).toHaveText("Count updated");
    expect(
      await frame.locator("body").evaluate((body) => getComputedStyle(body).backgroundColor),
    ).toBe("rgb(255, 255, 255)");
    expect(
      await frame.locator("body").evaluate(() => {
        try {
          return window.parent.document.title;
        } catch {
          return "isolated";
        }
      }),
    ).toBe("isolated");
    await expect(page.locator("iframe")).toHaveAttribute("sandbox", "allow-scripts");
    await expect(page.locator("iframe")).toHaveAttribute(
      "src",
      `${BASE}demo-assets/counter/index.html`,
    );
  });

  test("selects variants and bounded viewports with native controls", async ({ page }) => {
    await page.goto(route);
    await page.getByLabel("Variant", { exact: true }).selectOption("alternate");
    await expect(
      page
        .frameLocator('iframe[title="Alternate counter preview"]')
        .getByRole("button", { name: "Count 10" }),
    ).toBeVisible();
    await page.getByLabel("Viewport", { exact: true }).selectOption("360");
    await expect(page.locator("iframe")).toHaveCSS("width", "360px");
    await expect(page.locator("iframe")).toHaveAttribute("height", "240");
    await page.getByLabel("Viewport", { exact: true }).selectOption("");
    await expect(page.locator("iframe")).toHaveAttribute("height", "420");
  });

  test("keeps source escaped, API data visible and source disclosures keyboard operable", async ({
    page,
  }) => {
    await page.goto(route);
    const disclosure = page
      .locator("[data-demo-sources]:visible")
      .getByText("PHP source", { exact: true });
    await disclosure.focus();
    await disclosure.press("Space");
    await expect(disclosure.locator("..")).toHaveAttribute("open", "");
    await expect(disclosure.locator("..").locator("pre")).toContainText("<?php");
    await expect(page.getByRole("button", { name: /^Count \d/ })).toHaveCount(0);
    await expect(page.getByRole("table", { name: "Counter API" })).toContainText(
      "The visible count label.",
    );
  });

  for (const width of [320, 390, 1280]) {
    test(`contains preset overflow inside its viewport at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(route);
      await page.getByLabel("Viewport", { exact: true }).selectOption("782");
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      const region = page.getByRole("region", { name: "Counter preview viewport" });
      await expect(region).toHaveAttribute("tabindex", "0");
      for (const select of await page.locator("[data-demo-controls] select").all())
        expect((await select.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    });
  }
});

test.describe("recipe tool-page: an interactive page that is not markdown", () => {
  const PAGE = `${BASE}configurator/`;
  const SIZES = [
    { name: "320", width: 320, height: 640 },
    { name: "375", width: 375, height: 667 },
    { name: "1280", width: 1280, height: 800 },
  ];

  // What the form says before anyone types, and what it writes for a full set of choices.
  const DEFAULT_SNIPPET = `{
  "hero": {
    "title": "Documentation that looks like a product",
    "lede": "Guides, reference and examples in one place.",
    "primary": {
      "label": "Get started",
      "href": "/docs/getting-started/"
    }
  }
}`;
  const FULL_SNIPPET = `{
  "hero": {
    "badge": "Version 2",
    "title": "Docs for Acme",
    "lede": "Everything about Acme, in one place.",
    "primary": {
      "label": "Read the guide",
      "href": "/examples/"
    },
    "secondary": {
      "label": "Read the changelog",
      "href": "/changelog/"
    }
  }
}`;

  const snippet = (page: Page) => page.locator("[data-snippet]");
  // The <pre> around it: the block that scrolls when a line is long.
  const block = (page: Page) => snippet(page).locator("xpath=..");

  for (const size of SIZES) {
    test.describe(`at ${size.name} px`, () => {
      test.use({ viewport: { width: size.width, height: size.height } });

      test("fits the screen: no sideways scroll, the form, the preview and the snippet all in view", async ({
        page,
      }) => {
        await page.goto(PAGE);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        for (const locator of [
          page.getByRole("heading", { level: 1, name: "Hero configurator" }),
          page.getByLabel("Title"),
          page.getByLabel("Button goes to"),
          page.locator("[data-preview]"),
          block(page),
          page.getByRole("button", { name: "Copy the snippet" }),
        ]) {
          await locator.scrollIntoViewIfNeeded();
          const box = (await locator.boundingBox())!;
          expect(box.x).toBeGreaterThanOrEqual(0);
          expect(box.x + box.width).toBeLessThanOrEqual(size.width);
        }
      });

      test("puts the form and the output side by side on a wide screen, and one above the other on a phone", async ({
        page,
      }) => {
        await page.goto(PAGE);
        const form = (await page.locator("[data-form]").boundingBox())!;
        const preview = (await page.locator("[data-preview]").boundingBox())!;
        if (size.width >= 1024) {
          expect(preview.x).toBeGreaterThanOrEqual(form.x + form.width);
        } else {
          expect(preview.y).toBeGreaterThanOrEqual(form.y + form.height);
          expect(Math.abs(preview.x - form.x)).toBeLessThanOrEqual(1);
        }
      });

      test("a long line scrolls inside the snippet and the page stays still", async ({ page }) => {
        await page.goto(PAGE);
        await page.getByLabel("Lede").fill("w".repeat(200));
        const { scrolls, tab } = await block(page).evaluate((node) => ({
          scrolls: node.scrollWidth > node.clientWidth,
          tab: node.getAttribute("tabindex"),
        }));
        expect(scrolls).toBe(true);
        expect(tab).toBe("0");
        expect(await overflow(page)).toBeLessThanOrEqual(0);
      });
    });
  }

  test.describe("on a phone", () => {
    test.use({ viewport: { width: 320, height: 640 } });

    test("every field and the button are at least 44 px tall", async ({ page }) => {
      await page.goto(PAGE);
      for (const locator of [
        page.getByLabel("Title"),
        page.getByLabel("Lede"),
        page.getByLabel("Badge (optional)"),
        page.getByLabel("Button text"),
        page.getByLabel("Button goes to"),
        page.getByLabel("Add a second button"),
        page.getByRole("button", { name: "Copy the snippet" }),
      ]) {
        const target = locator.locator(
          "xpath=self::*[not(@type='checkbox')] | self::*[@type='checkbox']/..",
        );
        expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
    });
  });

  test.describe("the generated output", () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test("is the expected text before anything is typed", async ({ page }) => {
      await page.goto(PAGE);
      expect(await snippet(page).textContent()).toBe(DEFAULT_SNIPPET);
    });

    test("is the expected text for a full set of choices", async ({ page }) => {
      await page.goto(PAGE);
      await page.getByLabel("Title").fill("Docs for Acme");
      await page.getByLabel("Lede").fill("Everything about Acme, in one place.");
      await page.getByLabel("Badge (optional)").fill("Version 2");
      await page.getByLabel("Button text").fill("Read the guide");
      await page.getByLabel("Button goes to").selectOption({ label: "Examples" });
      await page.getByLabel("Add a second button").check();
      expect(await snippet(page).textContent()).toBe(FULL_SNIPPET);
    });

    test("goes back to the short form when the options are turned off again", async ({ page }) => {
      await page.goto(PAGE);
      await page.getByLabel("Badge (optional)").fill("Version 2");
      await page.getByLabel("Add a second button").check();
      await page.getByLabel("Badge (optional)").fill("  ");
      await page.getByLabel("Add a second button").uncheck();
      expect(await snippet(page).textContent()).toBe(DEFAULT_SNIPPET);
    });

    test("escapes what is typed, so the text is always JSON that holds exactly the input", async ({
      page,
    }) => {
      await page.goto(PAGE);
      const title = 'Say "hello" \\ and <b>more</b>';
      await page.getByLabel("Title").fill(title);
      const parsed = JSON.parse((await snippet(page).textContent())!);
      expect(parsed.hero.title).toBe(title);
    });

    test("says what the config would refuse, and the page still gives a snippet", async ({
      page,
    }) => {
      await page.goto(PAGE);
      await expect(page.locator("[data-problems]")).toHaveText("");
      await page.getByLabel("Title").fill("");
      await expect(page.locator("[data-problems]")).toHaveText("The title is empty.");
      await page.getByLabel("Button text").fill("");
      await expect(page.locator("[data-problems]")).toHaveText(
        "The title is empty. The button text is empty.",
      );
    });

    test("the preview follows the form, and shows the badge and the second button only when asked", async ({
      page,
    }) => {
      await page.goto(PAGE);
      const preview = page.locator("[data-preview]");
      await expect(page.locator("[data-preview-badge]")).toBeHidden();
      await expect(page.locator("[data-preview-secondary]")).toBeHidden();
      await page.getByLabel("Title").fill("A new title");
      await page.getByLabel("Badge (optional)").fill("Beta");
      await page.getByLabel("Add a second button").check();
      await expect(preview.locator("[data-preview-title]")).toHaveText("A new title");
      await expect(preview.locator("[data-preview-badge]")).toHaveText("Beta");
      await expect(preview.locator("[data-preview-secondary]")).toBeVisible();
    });

    test("the preview shows text, never HTML", async ({ page }) => {
      await page.goto(PAGE);
      await page.getByLabel("Title").fill("<img src=x onerror=alert(1)>");
      await expect(page.locator("[data-preview-title]")).toHaveText("<img src=x onerror=alert(1)>");
      await expect(page.locator("[data-preview] img")).toHaveCount(0);
    });

    test("the copy button puts the snippet on the clipboard", async ({ page, context }) => {
      await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: SITE });
      await page.goto(PAGE);
      await page.getByLabel("Title").fill("Copied title");
      const expected = await snippet(page).textContent();
      await page.getByRole("button", { name: "Copy the snippet" }).click();
      await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expected);
    });
  });

  test("shows the preview and the default snippet without JavaScript", async ({ browser }) => {
    const context = await browser.newContext({ baseURL: SITE, javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(PAGE);
    expect(await snippet(page).textContent()).toBe(DEFAULT_SNIPPET);
    await expect(page.locator("[data-preview-title]")).toHaveText(
      "Documentation that looks like a product",
    );
    await context.close();
  });

  test("is a page of the site: its header, its footer, its title and its skip link", async ({
    page,
  }) => {
    await page.goto(PAGE);
    await expect(page).toHaveTitle("Hero configurator · recipes");
    await expect(page.locator("header").getByRole("link", { name: "Docs" })).toBeVisible();
    await expect(page.locator("footer")).toContainText("MIT licensed");
    await expect(page.locator("main#main")).toContainText("Hero configurator");
  });

  test("fetches nothing: every request goes to the site, and nothing is logged as an error", async ({
    page,
  }) => {
    const requests: string[] = [];
    const errors: string[] = [];
    page.on("request", (request) => requests.push(request.url()));
    page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(PAGE);
    await page.getByLabel("Title").fill("Typing causes no request");
    await page.getByLabel("Add a second button").check();
    await page.waitForLoadState("networkidle");
    expect(requests.filter((url) => !url.startsWith(`${SITE}/`))).toEqual([]);
    expect(errors).toEqual([]);
  });

  for (const value of ["dark", "light"] as const) {
    test(`uses the tokens of the site, so it follows the ${value} theme and keeps AA contrast`, async ({
      page,
    }) => {
      await theme(page, value);
      await page.setViewportSize({ width: 375, height: 800 });
      await page.goto(PAGE);
      await settle(page);
      expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(value);
      const colors = await page.evaluate(() => {
        const input = getComputedStyle(document.querySelector("#title")!);
        const code = getComputedStyle(document.querySelector("[data-snippet]")!.parentElement!);
        return { field: input.backgroundColor, block: code.backgroundColor, text: input.color };
      });
      expect(colors.field).toBe(await token(page, "--sk-surface"));
      expect(colors.block).toBe(await token(page, "--sk-surface"));
      expect(colors.text).toBe(await token(page, "--sk-fg-bright"));
      await page.getByLabel("Title").fill("");
      await page.getByLabel("Add a second button").check();
      await page.getByLabel("Badge (optional)").fill("Beta");
      const { offenders, checked } = await measureContrast(page);
      expect(checked).toBeGreaterThan(15);
      expect(offenders).toEqual([]);
    });
  }
});

test.describe("recipe collection: a collection with its own order and groups", () => {
  test("is in the header after the collections that were there, before the changelog", async ({
    page,
  }) => {
    await page.goto(BASE);
    const links = await page.locator("header nav a").allTextContents();
    expect(links.map((text) => text.trim()).filter((text) => text)).toEqual([
      "Docs",
      "Examples",
      "Notes",
      "Changelog",
    ]);
  });

  test("the index has one section for each group, in the order of the config, and the pages in the order of items", async ({
    page,
  }) => {
    await page.goto(`${BASE}notes/`);
    await expect(page.getByRole("heading", { level: 1, name: "Notes" })).toBeVisible();
    await expect(
      page.getByText("Short notes the team keeps next to the code.").first(),
    ).toBeVisible();
    const order = await page
      .locator("main h2, main a[href^='/recipes/notes/']")
      .evaluateAll((nodes) =>
        nodes.map((node) =>
          node.tagName === "H2" ? `# ${node.textContent!.trim()}` : node.getAttribute("href")!,
        ),
      );
    const groups = order.filter((entry) => entry.startsWith("# "));
    expect(groups).toEqual(["# Start", "# Process"]);
    const pages = order.filter((entry) => !entry.startsWith("# "));
    expect([...new Set(pages)]).toEqual([
      "/recipes/notes/welcome/",
      "/recipes/notes/glossary/",
      "/recipes/notes/release-process/",
    ]);
  });

  test("the sidebar of a page names the groups and lists the pages in the same order", async ({
    page,
  }) => {
    await page.goto(`${BASE}notes/glossary/`);
    const sidebar = page.getByRole("navigation", { name: "Notes" });
    const lines = await sidebar.locator("p, a").allTextContents();
    expect(lines.map((line) => line.trim())).toEqual([
      "Notes",
      "Start",
      "Welcome",
      "Glossary",
      "Process",
      "Release process",
    ]);
    await expect(sidebar.getByRole("link", { name: "Glossary" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("a link between two notes goes to the page", async ({ page }) => {
    await page.goto(`${BASE}notes/welcome/`);
    await page.getByRole("link", { name: "glossary", exact: true }).click();
    await expect(page).toHaveURL(`${SITE}${BASE}notes/glossary/`);
  });

  test("does not scroll sideways on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    for (const route of [`${BASE}notes/`, `${BASE}notes/welcome/`]) {
      await page.goto(route);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    }
  });
});

test.describe("recipe component: a component you changed, kept by add and by upgrade", () => {
  for (const value of ["dark", "light"] as const) {
    test(`the stat values use the accent in the ${value} theme, and keep AA contrast`, async ({
      page,
    }) => {
      await theme(page, value);
      await page.goto(BASE);
      await settle(page);
      const values = page.locator("dl dd.font-mono");
      await expect(values).toHaveText(["1.0", "22+", "MIT"]);
      const accent = await token(page, "--sk-accent");
      for (const color of await values.evaluateAll((nodes) =>
        nodes.map((node) => getComputedStyle(node).color),
      )) {
        expect(color).toBe(accent);
      }
      const { offenders } = await measureContrast(page);
      expect(offenders).toEqual([]);
    });
  }

  test("the labels and the notes keep the look the kit gave them", async ({ page }) => {
    await page.goto(BASE);
    const first = page.locator("dl > div").first();
    await expect(first.locator("dt")).toHaveText("Version");
    await expect(first.locator("dd").last()).toHaveText("The latest release");
    expect(
      await first
        .locator("dd")
        .last()
        .evaluate((node) => getComputedStyle(node).color),
    ).toBe(await token(page, "--sk-fg-muted"));
  });
});

test.describe("recipe tokens: a new accent", () => {
  const ACCENT = { dark: "rgb(45, 212, 191)", light: "rgb(11, 95, 89)" };
  for (const value of ["dark", "light"] as const) {
    test(`the accent is the new one in the ${value} theme, on the page and in the pages' colors`, async ({
      page,
    }) => {
      await theme(page, value);
      await page.goto(BASE);
      await settle(page);
      expect(await token(page, "--sk-accent")).toBe(ACCENT[value]);
      // The stat values draw the accent as text (see the recipe component).
      const color = await page
        .locator("dl dd.font-mono")
        .first()
        .evaluate((node) => getComputedStyle(node).color);
      expect(color).toBe(ACCENT[value]);
    });

    for (const route of [
      "",
      "docs/",
      "docs/getting-started/",
      "notes/",
      "configurator/",
      "changelog/",
    ]) {
      test(`${route || "the home page"} reaches AA in the ${value} theme with it`, async ({
        page,
      }) => {
        await theme(page, value);
        await page.goto(`${BASE}${route}`);
        await settle(page);
        const { offenders, checked } = await measureContrast(page);
        expect(checked).toBeGreaterThan(10);
        expect(offenders).toEqual([]);
      });
    }
  }
});

test.describe("recipe brand-and-layout: a logo and a layout of your own", () => {
  test("the logo of the site's brands folder is drawn inline, in the color of the text", async ({
    page,
  }) => {
    await page.goto(BASE);
    const path = page.locator('svg path[d="M12 2l9 5v10l-9 5-9-5V7z"]');
    await expect(path).toHaveCount(1);
    const logo = await path.evaluate((node) => {
      const svg = node.closest("svg")!;
      return {
        ariaHidden: svg.getAttribute("aria-hidden"),
        fillAttribute: svg.getAttribute("fill"),
        fill: getComputedStyle(svg).fill,
        color: getComputedStyle(svg.parentElement!).color,
        viewBox: svg.getAttribute("viewBox"),
        images: svg.parentElement!.querySelectorAll("img, image, use").length,
      };
    });
    expect(logo).toMatchObject({
      ariaHidden: "true",
      fillAttribute: "currentColor",
      viewBox: "0 0 24 24",
      images: 0,
    });
    expect(logo.fill).toBe(logo.color);
    await expect(page.getByText("A logo that ships with the site")).toBeVisible();
  });

  test("the pages of the collection that has a layout show its note, and the pages of the others do not", async ({
    page,
  }) => {
    await page.goto(`${BASE}examples/basic/`);
    await expect(page.locator("[data-example-note]")).toHaveText(
      "This is an example. Copy the folder examples/ from the repository and adapt it.",
    );
    // It is still the page of the kit: the title, the breadcrumbs and the previous and next links are there.
    await expect(page.getByRole("heading", { level: 1, name: "Basic example" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toBeVisible();
    for (const route of ["docs/getting-started/", "notes/welcome/"]) {
      await page.goto(`${BASE}${route}`);
      await expect(page.locator("[data-example-note]")).toHaveCount(0);
    }
  });

  for (const value of ["dark", "light"] as const) {
    test(`the note does not scroll sideways on a phone and reaches AA in the ${value} theme`, async ({
      page,
    }) => {
      await theme(page, value);
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(`${BASE}examples/basic/`);
      await settle(page);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      expect((await measureContrast(page)).offenders).toEqual([]);
    });
  }
});

test.describe("recipe vue-island: a Vue component next to a React one", () => {
  const PAGE = `${VUE_BASE}vue-island/`;
  const COMMAND = "npx docs-sitekit check";
  test.use({ baseURL: VUE_SITE });

  // The island that holds the Vue component, and the one that holds the React `CommandBox`.
  const vueIsland = (page: Page) =>
    page.locator("astro-island", { has: page.locator("[data-vue-counter]") });
  const reactIsland = (page: Page) => page.locator('astro-island[component-export="CommandBox"]');
  // A client:visible island is hydrated once it is in view, and Astro takes `ssr` off it when it has. A click before that is lost.
  const hydrated = async (page: Page) => {
    await vueIsland(page).scrollIntoViewIfNeeded();
    await expect(vueIsland(page)).not.toHaveAttribute("ssr");
    await expect(reactIsland(page)).not.toHaveAttribute("ssr");
  };
  // The sign of the Vue runtime in a file of the build. The name of a chunk moves with each release, its text does not.
  const VUE_RUNTIME = "__VUE_SSR_SETTERS__";
  const scriptsWithVue = (page: Page) => {
    const found: Array<Promise<string | undefined>> = [];
    page.on("response", (response) => {
      if (!/\.m?js(\?|$)/.test(response.url())) return;
      found.push(
        response.text().then((text) => (text.includes(VUE_RUNTIME) ? response.url() : undefined)),
      );
    });
    return async () => (await Promise.all(found)).filter((url) => url !== undefined);
  };

  test("is in the HTML the server sends: the text of the island and the content of its slot, with no JavaScript", async ({
    browser,
  }) => {
    const context = await browser.newContext({ baseURL: VUE_SITE, javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(PAGE);
    await expect(page.locator("[data-vue-button]")).toHaveText("Add one");
    await expect(page.locator("[data-vue-count]")).toHaveText("Count: 3");
    await expect(page.locator("[data-vue-note]")).toHaveText(
      "This note is the named slot of the island. It is in the HTML the server sends.",
    );
    // The React island is there too, as text.
    await expect(reactIsland(page).locator("code")).toHaveText(COMMAND);
    await context.close();
  });

  test("hydrates: a click changes the count, and the console has no error and no warning", async ({
    page,
  }) => {
    const logged: string[] = [];
    page.on("console", (message) => {
      if (["error", "warning"].includes(message.type()))
        logged.push(`${message.type()}: ${message.text()}`);
    });
    page.on("pageerror", (error) => logged.push(`pageerror: ${error.message}`));
    await page.goto(PAGE);
    await hydrated(page);
    // Hydrating keeps what the server sent: the count and the slot are the same before the first click.
    await expect(page.locator("[data-vue-count]")).toHaveText("Count: 3");
    await expect(page.locator("[data-vue-note]")).toContainText("named slot of the island");
    await page.locator("[data-vue-button]").click();
    await expect(page.locator("[data-vue-count]")).toHaveText("Count: 4");
    await page.locator("[data-vue-button]").click();
    await expect(page.locator("[data-vue-count]")).toHaveText("Count: 5");
    expect(logged).toEqual([]);
  });

  for (const width of [320, 360, 390]) {
    test(`does not scroll sideways at ${width} px, and the button is a 44 px target`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 700 });
      await page.goto(PAGE);
      await hydrated(page);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      const box = (await page.locator("[data-vue-button]").boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
      for (const island of [vueIsland(page), reactIsland(page)]) {
        const area = (await island.locator(":scope > *").first().boundingBox())!;
        expect(area.x).toBeGreaterThanOrEqual(0);
        expect(area.x + area.width).toBeLessThanOrEqual(width);
      }
      await page.locator("[data-vue-button]").click();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  }

  for (const value of ["dark", "light"] as const) {
    test(`reaches AA in the ${value} theme, measured, and axe finds no violation in the island`, async ({
      page,
    }) => {
      await theme(page, value);
      await page.setViewportSize({ width: 375, height: 800 });
      await page.goto(PAGE);
      await hydrated(page);
      await settle(page);
      expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(value);
      // The island uses the tokens: its text is the color of the token, so the meter below measures the pairs the kit tested.
      const colors = await page.evaluate(() => {
        const color = (selector: string) =>
          getComputedStyle(document.querySelector(selector)!).color;
        return {
          note: color("[data-vue-note]"),
          button: color("[data-vue-button]"),
          count: color("[data-vue-count]"),
        };
      });
      expect(colors.note).toBe(await token(page, "--sk-fg-muted"));
      expect(colors.button).toBe(await token(page, "--sk-fg-bright"));
      expect(colors.count).toBe(await token(page, "--sk-fg"));
      const { offenders, checked } = await measureContrast(page);
      expect(checked).toBeGreaterThan(10);
      expect(offenders).toEqual([]);
      const tags = ["wcag2a", "wcag2aa", "wcag21aa"];
      const inIsland = await new AxeBuilder({ page })
        .include("[data-vue-counter]")
        .withTags(tags)
        .analyze();
      expect(inIsland.violations.map((violation) => violation.id)).toEqual([]);
      const onPage = await new AxeBuilder({ page }).withTags(tags).analyze();
      const serious = onPage.violations.filter(
        (violation) => violation.impact === "serious" || violation.impact === "critical",
      );
      expect(serious.map((violation) => violation.id)).toEqual([]);
    });
  }

  test("a page that has no Vue island requests no Vue file, and the page that has one does", async ({
    page,
  }) => {
    const onHome = scriptsWithVue(page);
    await page.goto(VUE_BASE);
    await page.waitForLoadState("networkidle");
    expect(await onHome()).toEqual([]);

    const other = await page.context().newPage();
    const onIsland = scriptsWithVue(other);
    await other.goto(`${VUE_SITE}${PAGE}`);
    await hydrated(other);
    await other.waitForLoadState("networkidle");
    // The same detector finds the runtime where it should be, so the empty list above means something.
    expect((await onIsland()).length).toBeGreaterThan(0);
  });

  test("the React CommandBox on the same page still copies", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: VUE_SITE });
    await page.goto(PAGE);
    await hydrated(page);
    await page.getByRole("button", { name: `Copy command: ${COMMAND}` }).click();
    await expect(reactIsland(page).locator(".sr-only")).toHaveText("Copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(COMMAND);
    // And the Vue island next to it still counts.
    await page.locator("[data-vue-button]").click();
    await expect(page.locator("[data-vue-count]")).toHaveText("Count: 4");
  });

  test("is a page of the site: its header, its footer and its title", async ({ page }) => {
    await page.goto(PAGE);
    await expect(page).toHaveTitle("Vue island · vue-site");
    await expect(page.locator("header").getByRole("link", { name: "Docs" })).toBeVisible();
    await expect(page.locator("footer")).toContainText("MIT licensed");
    await expect(page.locator("main#main h1")).toHaveText("Vue island");
  });
});

test.describe("recipe svelte-island: a Svelte component next to a React one", () => {
  const PAGE = `${SVELTE_BASE}svelte-island/`;
  const COMMAND = "npx docs-sitekit check";
  test.use({ baseURL: SVELTE_SITE });

  // The island that holds the Svelte component, and the one that holds the React `CommandBox`.
  const svelteIsland = (page: Page) =>
    page.locator("astro-island", { has: page.locator("[data-svelte-counter]") });
  const reactIsland = (page: Page) => page.locator('astro-island[component-export="CommandBox"]');
  // A client:visible island is hydrated once it is in view, and Astro takes `ssr` off it when it has. A click before that is lost.
  const hydrated = async (page: Page) => {
    // The island is `display: contents` and has no box of its own, and Playwright does not call it visible when Svelte puts a
    // comment before its first element. So the page scrolls to the component inside it.
    await page.locator("[data-svelte-counter]").scrollIntoViewIfNeeded();
    await expect(svelteIsland(page)).not.toHaveAttribute("ssr");
    await expect(reactIsland(page)).not.toHaveAttribute("ssr");
  };
  // The sign of the Svelte runtime in a file of the build. The name of a chunk moves with each release, its text does not.
  const SVELTE_RUNTIME = "svelte.dev/e/hydration_mismatch";
  const scriptsWithSvelte = (page: Page) => {
    const found: Array<Promise<string | undefined>> = [];
    page.on("response", (response) => {
      if (!/\.m?js(\?|$)/.test(response.url())) return;
      found.push(
        response
          .text()
          .then((text) => (text.includes(SVELTE_RUNTIME) ? response.url() : undefined)),
      );
    });
    return async () => (await Promise.all(found)).filter((url) => url !== undefined);
  };

  test("is in the HTML the server sends: the text of the island and the content of its slot, with no JavaScript", async ({
    browser,
  }) => {
    const context = await browser.newContext({ baseURL: SVELTE_SITE, javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(PAGE);
    await expect(page.locator("[data-svelte-button]")).toHaveText("Add one");
    await expect(page.locator("[data-svelte-count]")).toHaveText("Count: 3");
    await expect(page.locator("[data-svelte-note]")).toHaveText(
      "This note is the named slot of the island. It is in the HTML the server sends.",
    );
    await expect(page.locator("[data-svelte-footer]")).toHaveText(
      "This text is the default slot of the island.",
    );
    // The React island is there too, as text.
    await expect(reactIsland(page).locator("code")).toHaveText(COMMAND);
    await context.close();
  });

  test("hydrates: a click changes the count, and the console has no error and no warning", async ({
    page,
  }) => {
    const logged: string[] = [];
    page.on("console", (message) => {
      if (["error", "warning"].includes(message.type()))
        logged.push(`${message.type()}: ${message.text()}`);
    });
    page.on("pageerror", (error) => logged.push(`pageerror: ${error.message}`));
    await page.goto(PAGE);
    await hydrated(page);
    // Hydrating keeps what the server sent: the count and the slots are the same before the first click.
    await expect(page.locator("[data-svelte-count]")).toHaveText("Count: 3");
    await expect(page.locator("[data-svelte-note]")).toContainText("named slot of the island");
    await expect(page.locator("[data-svelte-footer]")).toContainText("default slot of the island");
    await page.locator("[data-svelte-button]").click();
    await expect(page.locator("[data-svelte-count]")).toHaveText("Count: 4");
    await page.locator("[data-svelte-button]").click();
    await expect(page.locator("[data-svelte-count]")).toHaveText("Count: 5");
    expect(logged).toEqual([]);
  });

  for (const width of [320, 360, 390]) {
    test(`does not scroll sideways at ${width} px, and the button is a 44 px target`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 700 });
      await page.goto(PAGE);
      await hydrated(page);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      const box = (await page.locator("[data-svelte-button]").boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
      for (const island of [svelteIsland(page), reactIsland(page)]) {
        const area = (await island.locator(":scope > *").first().boundingBox())!;
        expect(area.x).toBeGreaterThanOrEqual(0);
        expect(area.x + area.width).toBeLessThanOrEqual(width);
      }
      await page.locator("[data-svelte-button]").click();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  }

  for (const value of ["dark", "light"] as const) {
    test(`reaches AA in the ${value} theme, measured, and axe finds no violation in the island`, async ({
      page,
    }) => {
      await theme(page, value);
      await page.setViewportSize({ width: 375, height: 800 });
      await page.goto(PAGE);
      await hydrated(page);
      await settle(page);
      expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(value);
      // The island uses the tokens: its text is the color of the token, so the meter below measures the pairs the kit tested.
      const colors = await page.evaluate(() => {
        const color = (selector: string) =>
          getComputedStyle(document.querySelector(selector)!).color;
        return {
          note: color("[data-svelte-note]"),
          footer: color("[data-svelte-footer]"),
          button: color("[data-svelte-button]"),
          count: color("[data-svelte-count]"),
        };
      });
      expect(colors.note).toBe(await token(page, "--sk-fg-muted"));
      expect(colors.footer).toBe(await token(page, "--sk-fg-muted"));
      expect(colors.button).toBe(await token(page, "--sk-fg-bright"));
      expect(colors.count).toBe(await token(page, "--sk-fg"));
      const { offenders, checked } = await measureContrast(page);
      expect(checked).toBeGreaterThan(10);
      expect(offenders).toEqual([]);
      const tags = ["wcag2a", "wcag2aa", "wcag21aa"];
      const inIsland = await new AxeBuilder({ page })
        .include("[data-svelte-counter]")
        .withTags(tags)
        .analyze();
      expect(inIsland.violations.map((violation) => violation.id)).toEqual([]);
      const onPage = await new AxeBuilder({ page }).withTags(tags).analyze();
      const serious = onPage.violations.filter(
        (violation) => violation.impact === "serious" || violation.impact === "critical",
      );
      expect(serious.map((violation) => violation.id)).toEqual([]);
    });
  }

  test("a page that has no Svelte island requests no Svelte file, and the page that has one does", async ({
    page,
  }) => {
    const onHome = scriptsWithSvelte(page);
    await page.goto(SVELTE_BASE);
    await page.waitForLoadState("networkidle");
    expect(await onHome()).toEqual([]);

    const other = await page.context().newPage();
    const onIsland = scriptsWithSvelte(other);
    await other.goto(`${SVELTE_SITE}${PAGE}`);
    await hydrated(other);
    await other.waitForLoadState("networkidle");
    // The same detector finds the runtime where it should be, so the empty list above means something.
    expect((await onIsland()).length).toBeGreaterThan(0);
  });

  test("the React CommandBox on the same page still copies", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: SVELTE_SITE });
    await page.goto(PAGE);
    await hydrated(page);
    await page.getByRole("button", { name: `Copy command: ${COMMAND}` }).click();
    await expect(reactIsland(page).locator(".sr-only")).toHaveText("Copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(COMMAND);
    // And the Svelte island next to it still counts.
    await page.locator("[data-svelte-button]").click();
    await expect(page.locator("[data-svelte-count]")).toHaveText("Count: 4");
  });

  test("is a page of the site: its header, its footer and its title", async ({ page }) => {
    await page.goto(PAGE);
    await expect(page).toHaveTitle("Svelte island · svelte-site");
    await expect(page.locator("header").getByRole("link", { name: "Docs" })).toBeVisible();
    await expect(page.locator("footer")).toContainText("MIT licensed");
    await expect(page.locator("main#main h1")).toHaveText("Svelte island");
  });
});

test.describe("three frameworks: a React, a Vue and a Svelte island on one page", () => {
  const PAGE = `${THREE_BASE}three-frameworks/`;
  const COMMAND = "npx docs-sitekit check";
  test.use({ baseURL: THREE_SITE });

  const vueIsland = (page: Page) =>
    page.locator("astro-island", { has: page.locator("[data-vue-counter]") });
  const svelteIsland = (page: Page) =>
    page.locator("astro-island", { has: page.locator("[data-svelte-counter]") });
  const reactIsland = (page: Page) => page.locator('astro-island[component-export="CommandBox"]');
  // A client:visible island is hydrated once it is in view, and Astro takes `ssr` off it when it has. A click before that is lost.
  // A Svelte island is `display: contents` with a comment before its first element, so Playwright does not call it visible: the
  // page scrolls to the component inside each island.
  const hydrated = async (page: Page) => {
    await page.locator("[data-vue-counter]").scrollIntoViewIfNeeded();
    await page.locator("[data-svelte-counter]").scrollIntoViewIfNeeded();
    for (const island of [vueIsland(page), svelteIsland(page), reactIsland(page)]) {
      await expect(island).not.toHaveAttribute("ssr");
    }
  };
  // The sign of each runtime in a file of the build. The name of a chunk moves with each release, its text does not.
  const RUNTIMES = {
    react: "__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE",
    vue: "__VUE_SSR_SETTERS__",
    svelte: "svelte.dev/e/hydration_mismatch",
  };
  type Runtime = keyof typeof RUNTIMES;
  /** Open a page and say which of the three runtimes it requested, once the network is quiet. */
  const runtimesOn = async (page: Page, path: string, scroll: string[] = []) => {
    const seen = new Set<Runtime>();
    const pending: Array<Promise<void>> = [];
    page.on("response", (response) => {
      if (!/\.m?js(\?|$)/.test(response.url())) return;
      pending.push(
        response.text().then((text) => {
          for (const [name, sign] of Object.entries(RUNTIMES)) {
            if (text.includes(sign)) seen.add(name as Runtime);
          }
        }),
      );
    });
    await page.goto(path);
    for (const selector of scroll) await page.locator(selector).scrollIntoViewIfNeeded();
    await page.waitForLoadState("networkidle");
    await Promise.all(pending);
    return [...seen].sort();
  };

  test("is in the HTML the server sends: the three islands, with their slots, with no JavaScript", async ({
    browser,
  }) => {
    const context = await browser.newContext({ baseURL: THREE_SITE, javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(PAGE);
    await expect(reactIsland(page).locator("code")).toHaveText(COMMAND);
    await expect(page.locator("[data-vue-button]")).toHaveText("Add one");
    await expect(page.locator("[data-vue-count]")).toHaveText("Count: 3");
    await expect(page.locator("[data-vue-note]")).toContainText("named slot of the island");
    await expect(page.locator("[data-svelte-button]")).toHaveText("Add one");
    await expect(page.locator("[data-svelte-count]")).toHaveText("Count: 3");
    await expect(page.locator("[data-svelte-note]")).toContainText("named slot of the island");
    await expect(page.locator("[data-svelte-footer]")).toHaveText(
      "This text is the default slot of the island.",
    );
    await context.close();
  });

  test("hydrates all three: each one works on its own, and the console has no error and no warning", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: THREE_SITE });
    const logged: string[] = [];
    page.on("console", (message) => {
      if (["error", "warning"].includes(message.type()))
        logged.push(`${message.type()}: ${message.text()}`);
    });
    page.on("pageerror", (error) => logged.push(`pageerror: ${error.message}`));
    await page.goto(PAGE);
    await hydrated(page);
    // Hydrating keeps what the server sent.
    await expect(page.locator("[data-vue-count]")).toHaveText("Count: 3");
    await expect(page.locator("[data-svelte-count]")).toHaveText("Count: 3");
    await expect(page.locator("[data-svelte-footer]")).toContainText("default slot of the island");
    // Each island has its own state: a click on one does not move the others.
    await page.locator("[data-vue-button]").click();
    await page.locator("[data-vue-button]").click();
    await expect(page.locator("[data-vue-count]")).toHaveText("Count: 5");
    await expect(page.locator("[data-svelte-count]")).toHaveText("Count: 3");
    await page.locator("[data-svelte-button]").click();
    await expect(page.locator("[data-svelte-count]")).toHaveText("Count: 4");
    await expect(page.locator("[data-vue-count]")).toHaveText("Count: 5");
    await page.getByRole("button", { name: `Copy command: ${COMMAND}` }).click();
    await expect(reactIsland(page).locator(".sr-only")).toHaveText("Copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(COMMAND);
    expect(logged).toEqual([]);
  });

  for (const width of [320, 360, 390]) {
    test(`does not scroll sideways at ${width} px, and the two buttons are 44 px targets`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 700 });
      await page.goto(PAGE);
      await hydrated(page);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      for (const button of ["[data-vue-button]", "[data-svelte-button]"]) {
        const box = (await page.locator(button).boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.width).toBeGreaterThanOrEqual(44);
      }
      for (const island of [reactIsland(page), vueIsland(page), svelteIsland(page)]) {
        const area = (await island.locator(":scope > *").first().boundingBox())!;
        expect(area.x).toBeGreaterThanOrEqual(0);
        expect(area.x + area.width).toBeLessThanOrEqual(width);
      }
      await page.locator("[data-vue-button]").click();
      await page.locator("[data-svelte-button]").click();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  }

  for (const value of ["dark", "light"] as const) {
    test(`reaches AA in the ${value} theme, measured, and axe finds no violation on the page`, async ({
      page,
    }) => {
      await theme(page, value);
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(PAGE);
      await hydrated(page);
      await settle(page);
      expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(value);
      const { offenders, checked } = await measureContrast(page);
      expect(checked).toBeGreaterThan(10);
      expect(offenders).toEqual([]);
      const tags = ["wcag2a", "wcag2aa", "wcag21aa"];
      const onPage = await new AxeBuilder({ page }).withTags(tags).analyze();
      const serious = onPage.violations.filter(
        (violation) => violation.impact === "serious" || violation.impact === "critical",
      );
      expect(serious.map((violation) => violation.id)).toEqual([]);
    });
  }

  test("a page loads the runtime of the islands it has and no other, and a page with no island loads none of the three", async ({
    page,
  }) => {
    const open = async (path: string, scroll: string[] = []) => {
      const tab = await page.context().newPage();
      const seen = await runtimesOn(tab, path, scroll);
      await tab.close();
      return seen;
    };
    // The page with the three islands loads the three. The same detector finds each runtime where it should be, so the
    // lists below mean something.
    expect(await open(PAGE, ["[data-vue-counter]", "[data-svelte-counter]"])).toEqual([
      "react",
      "svelte",
      "vue",
    ]);
    // A page with an island of one framework loads that runtime, and not the other two frameworks of the site.
    expect(await open(`${THREE_BASE}vue-island/`, ["[data-vue-counter]"])).toEqual([
      "react",
      "vue",
    ]);
    expect(await open(`${THREE_BASE}svelte-island/`, ["[data-svelte-counter]"])).toEqual([
      "react",
      "svelte",
    ]);
    // The home page has a React island of the kit and no Vue or Svelte one.
    expect(await open(THREE_BASE)).not.toContain("vue");
    expect(await open(THREE_BASE)).not.toContain("svelte");
    // A route with no island at all loads none of the three.
    expect(await open(`${THREE_BASE}docs/getting-started/`)).toEqual([]);
  });

  test("is a page of the site: its header, its footer and its title", async ({ page }) => {
    await page.goto(PAGE);
    await expect(page).toHaveTitle("Three frameworks · three-site");
    await expect(page.locator("header").getByRole("link", { name: "Docs" })).toBeVisible();
    await expect(page.locator("footer")).toContainText("MIT licensed");
    await expect(page.locator("main#main h1")).toHaveText("Three frameworks");
  });
});
