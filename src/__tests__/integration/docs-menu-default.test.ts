import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createContext, runInContext } from "node:vm";
import { parseSiteConfig } from "../../../template/src/domain";
import { menuStartsHidden } from "../../../template/public/docs-page.js";

const TEMPLATE = join(__dirname, "..", "..", "..", "template");
const LAYOUT = readFileSync(join(TEMPLATE, "src/presentation/layouts/doc-page.astro"), "utf8");
const ROUTE = readFileSync(join(TEMPLATE, "src/pages/[collection]/[...slug].astro"), "utf8");

/** The script in the head of the layout, which runs before the first paint, as the source of the file. */
const HEAD_SCRIPT = /<script is:inline define:vars=\{\{ ([^}]*) \}\}>([\s\S]*?)<\/script>/.exec(
  LAYOUT,
);

/**
 * Runs the head script of the layout the way a browser does: the variables that Astro defines first, then the body,
 * with a document and a storage that are fakes. Returns what the script put on <html>.
 */
function runHeadScript(vars: { hasToc: boolean; menu: string }, storage: Record<string, string>) {
  const attributes: Record<string, string> = {};
  const context = createContext({
    document: {
      documentElement: {
        setAttribute: (name: string, value: string) => (attributes[name] = value),
      },
    },
    localStorage: { getItem: (key: string) => storage[key] ?? null },
  });
  const defined = `const hasToc = ${vars.hasToc}; const menu = ${JSON.stringify(vars.menu)};`;
  runInContext(`${defined}\n${HEAD_SCRIPT![2]}`, context);
  return attributes;
}

describe("the head script of the docs page, before the first paint", () => {
  it("is in the layout and takes the default of the collection as a variable", () => {
    expect(HEAD_SCRIPT).not.toBeNull();
    expect(HEAD_SCRIPT![1]).toContain("menu");
  });

  const stored: Array<string | undefined> = [undefined, "shown", "hidden", "", "other"];
  for (const menu of ["shown", "hidden"]) {
    for (const choice of stored) {
      const label = choice === undefined ? "no choice" : `the choice "${choice}"`;
      it(`agrees with menuStartsHidden for the default ${menu} and ${label}`, () => {
        const attributes = runHeadScript(
          { hasToc: false, menu },
          choice === undefined ? {} : { "docs-menu": choice },
        );
        expect(attributes["data-docs-menu"] === "hidden").toBe(
          menuStartsHidden(choice ?? null, menu),
        );
      });
    }
  }

  it("hides the menu of a cold visit when the default is hidden, and shows it when the default is shown", () => {
    expect(runHeadScript({ hasToc: true, menu: "hidden" }, {})).toEqual({
      "data-docs-menu": "hidden",
    });
    expect(runHeadScript({ hasToc: true, menu: "shown" }, {})).toEqual({});
  });

  it("lets a saved choice win over the default, in both directions", () => {
    expect(runHeadScript({ hasToc: false, menu: "hidden" }, { "docs-menu": "shown" })).toEqual({});
    expect(runHeadScript({ hasToc: false, menu: "shown" }, { "docs-menu": "hidden" })).toEqual({
      "data-docs-menu": "hidden",
    });
  });

  it("does not hide the table of contents because of the menu default", () => {
    expect(runHeadScript({ hasToc: true, menu: "hidden" }, {})).not.toHaveProperty("data-docs-toc");
    expect(runHeadScript({ hasToc: true, menu: "shown" }, { "docs-toc": "hidden" })).toEqual({
      "data-docs-toc": "hidden",
    });
  });

  it("works with storage blocked, and then follows the default", () => {
    const attributes: Record<string, string> = {};
    const context = createContext({
      document: {
        documentElement: {
          setAttribute: (name: string, value: string) => (attributes[name] = value),
        },
      },
      localStorage: {
        getItem: () => {
          throw new Error("blocked");
        },
      },
    });
    runInContext(`const hasToc = false; const menu = "hidden";\n${HEAD_SCRIPT![2]}`, context);
    expect(attributes).toEqual({ "data-docs-menu": "hidden" });
  });
});

describe("the layout and the route", () => {
  it("passes the setting of the collection to the layout, and the layout reads a missing one as shown", () => {
    expect(ROUTE).toContain("menu={collection.menu}");
    expect(LAYOUT).toMatch(/menu = "shown"/);
  });

  it("applies the default only with a script, so a page without one shows the menu", () => {
    // The only place that hides the menu is the attribute that a script sets: the HTML has no `hidden` on the menu.
    expect(LAYOUT).toMatch(/<nav id="docs-menu"/);
    expect(LAYOUT).not.toMatch(/<nav id="docs-menu"[^>]*\shidden/);
    expect(LAYOUT).toMatch(/data-sidebar-toggle="menu"/);
    expect(/<button[^>]*data-sidebar-toggle="menu"[\s\S]*?>/.exec(LAYOUT)![0]).toMatch(
      /\shidden\s/,
    );
  });
});

describe("the collections of this project's documentation", () => {
  const config = parseSiteConfig(
    JSON.parse(readFileSync(join(TEMPLATE, "sitekit.config.json"), "utf8")),
  );
  const menu = (id: string) => config.collections.find((entry) => entry.id === id)?.menu;

  it("keeps the docs menu where there are many pages, and hides it for the short collection", () => {
    expect(menu("docs")).toBe("shown");
    expect(menu("components")).toBe("shown");
    expect(menu("examples")).toBe("hidden");
  });
});
