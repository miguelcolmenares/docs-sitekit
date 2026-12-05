import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PAGES, PAGE_BY_NAME } from "../../../template/src/examples/catalog";
import { RELATED_CAP, relatedComponents } from "../../../template/src/examples/related";

const ROOT = join(__dirname, "..", "..", "..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
const registry = JSON.parse(read("template/registry.json")) as {
  components: Record<string, { requires: string[] }>;
};

/** A registry written for the test: the order of its keys is the order of the expected lists. */
const small = {
  alpha: { requires: ["cn", "beta"] },
  beta: { requires: ["cn"] },
  gamma: { requires: ["alpha", "beta"] },
  delta: { requires: ["alpha"] },
  loner: { requires: ["cn"] },
  cn: { requires: [] },
};
const names = (list: ReturnType<typeof relatedComponents>) =>
  list.map(({ name, relation }) => `${name}:${relation}`);
const all = new Set(Object.keys(small));
const withoutCn = new Set(["alpha", "beta", "gamma", "delta", "loner"]);

describe("relatedComponents", () => {
  it("lists what the component requires", () => {
    expect(names(relatedComponents(small, "gamma", withoutCn))).toEqual([
      "alpha:requires",
      "beta:requires",
    ]);
  });

  it("lists what requires the component, the reverse of requires", () => {
    expect(names(relatedComponents(small, "beta", withoutCn))).toEqual([
      "alpha:required-by",
      "gamma:required-by",
    ]);
  });

  it("puts what it requires before what requires it, each in the order of the registry", () => {
    // alpha requires beta, and gamma and delta require alpha. The order of `requires` of gamma is alpha, beta.
    expect(names(relatedComponents(small, "alpha", withoutCn))).toEqual([
      "beta:requires",
      "gamma:required-by",
      "delta:required-by",
    ]);
    // The registry order wins over the order of the requires array: beta comes before alpha in this one.
    const flipped = { first: { requires: ["z", "a"] }, a: { requires: [] }, z: { requires: [] } };
    expect(names(relatedComponents(flipped, "first", new Set(["a", "z"])))).toEqual([
      "a:requires",
      "z:requires",
    ]);
  });

  it("lists a component that is in both directions once, under the first kind", () => {
    const mutual = { a: { requires: ["b"] }, b: { requires: ["a"] }, c: { requires: ["a"] } };
    expect(names(relatedComponents(mutual, "a", new Set(["a", "b", "c"])))).toEqual([
      "b:requires",
      "c:required-by",
    ]);
  });

  it("never lists the component itself", () => {
    const itself = { a: { requires: ["a", "b"] }, b: { requires: ["a"] } };
    expect(names(relatedComponents(itself, "a", new Set(["a", "b"])))).toEqual(["b:requires"]);
  });

  it("skips the entries that have no page", () => {
    // cn is required by three entries and has no page, so it is in no list. Without a page for alpha, gamma loses it too.
    expect(names(relatedComponents(small, "loner", withoutCn))).toEqual([]);
    expect(names(relatedComponents(small, "cn", all))).toEqual([
      "alpha:required-by",
      "beta:required-by",
      "loner:required-by",
    ]);
    expect(names(relatedComponents(small, "gamma", new Set(["beta", "delta"])))).toEqual([
      "beta:requires",
    ]);
  });

  it("returns nothing for a component with no relation, and for one the registry does not know", () => {
    expect(relatedComponents(small, "loner", new Set(["loner"]))).toEqual([]);
    expect(relatedComponents(small, "unknown", withoutCn)).toEqual([]);
    expect(relatedComponents(small, "alpha", new Set())).toEqual([]);
  });

  it("stops at the cap, keeping what the component requires before what requires it", () => {
    const wide: Record<string, { requires: string[] }> = {
      hub: { requires: ["r1", "r2"] },
      r1: { requires: [] },
      r2: { requires: [] },
    };
    for (let at = 1; at <= 8; at += 1) wide[`user${at}`] = { requires: ["hub"] };
    const pages = new Set(Object.keys(wide));
    expect(RELATED_CAP).toBe(6);
    const list = relatedComponents(wide, "hub", pages);
    expect(names(list)).toEqual([
      "r1:requires",
      "r2:requires",
      "user1:required-by",
      "user2:required-by",
      "user3:required-by",
      "user4:required-by",
    ]);
    expect(relatedComponents(wide, "hub", pages, 3)).toHaveLength(3);
    expect(relatedComponents(wide, "hub", pages, 100)).toHaveLength(10);
    expect(relatedComponents(wide, "hub", pages, 0)).toEqual([]);
  });

  it("gives the same list every time", () => {
    const again = relatedComponents(small, "alpha", withoutCn);
    expect(relatedComponents(small, "alpha", withoutCn)).toEqual(again);
  });
});

describe("the related components of the pages of this project", () => {
  const pages = new Set(PAGE_BY_NAME.keys());
  const of = (name: string) => names(relatedComponents(registry.components, name, pages));

  // A fixed expectation: moving an entry of the registry, or changing a requires, shows here as a changed list.
  it("are the ones of the registry today, in registry order", () => {
    expect(Object.fromEntries(PAGES.map((page) => [page.name, of(page.name)]))).toEqual({
      button: ["hero:required-by", "cta-band:required-by"],
      "tone-badge": ["item-card:required-by", "hero:required-by"],
      icon: ["item-card:required-by", "feature-grid:required-by", "hero:required-by"],
      "section-header": [],
      hero: ["button:requires", "tone-badge:requires", "icon:requires", "command-box:requires"],
      "cta-band": ["button:requires", "command-box:requires"],
      "site-footer": [],
      "item-card": ["tone-badge:requires", "icon:requires"],
      "feature-grid": ["icon:requires"],
      "stat-row": [],
      "source-to-html": [],
      "flow-diagram": [],
      callout: [],
      "side-card": ["catalog-filter:requires"],
      "reference-table": [],
      "command-table": [],
      "command-box": ["hero:required-by", "cta-band:required-by"],
      breadcrumbs: [],
      "catalog-filter": ["side-card:required-by"],
      "page-info": [],
    });
  });

  it("has a document for every card, so every link resolves, and none leads to the page itself", () => {
    for (const page of PAGES) {
      for (const related of relatedComponents(registry.components, page.name, pages)) {
        expect(existsSync(join(ROOT, "docs", "components", `${related.name}.md`))).toBe(true);
        expect(related.name).not.toBe(page.name);
      }
    }
  });

  it("covers both directions, and leaves some pages with no section", () => {
    const relations = PAGES.flatMap((page) =>
      relatedComponents(registry.components, page.name, pages).map(({ relation }) => relation),
    );
    expect(new Set(relations)).toEqual(new Set(["requires", "required-by"]));
    expect(PAGES.some((page) => of(page.name).length === 0)).toBe(true);
  });
});

describe("the layout of a component page", () => {
  const layout = read("template/src/presentation/layouts/collections/components.astro");
  const docPage = read("template/src/presentation/layouts/doc-page.astro");
  const docFoot = read("template/src/presentation/layouts/doc-foot.astro");

  it("derives the list from the registry, and writes no list of names by hand", () => {
    expect(layout).toContain("relatedComponents(registry.components, spec.name");
    expect(layout).not.toMatch(/["'](tone-badge|command-box|item-card)["']/);
  });

  it("links through site.href, and only to pages", () => {
    expect(layout).toContain("site.href(`components/${item.name}/`)");
  });

  it("adds the section to the table of contents only when it has cards", () => {
    expect(layout).toMatch(/related\.length > 0 \? \[\{ depth: 2, slug: "related"/);
    expect(layout).toMatch(/related\.length > 0 && \(\s*<section slot="after"/);
  });

  it("puts the section in a slot of the page, between its text and Previous and Next", () => {
    // The slot of the page is passed on to the foot, wherever the foot is drawn, and the foot puts it between the two.
    expect(docPage.match(/<slot name="after" slot="after" \/>/g)).toHaveLength(2);
    const slot = docFoot.indexOf('<slot name="after" />');
    expect(slot).toBeGreaterThan(docFoot.indexOf("<PageInfo"));
    expect(slot).toBeLessThan(docFoot.indexOf('aria-label="Previous and next"'));
  });

  it("keeps the derivation out of the package: it lives in the examples folder and the layout of the collection", () => {
    const { files } = JSON.parse(read("package.json")) as { files: string[] };
    expect(files).toContain("!template/src/examples");
    expect(files).toContain("!template/src/presentation/layouts/collections");
    expect(existsSync(join(ROOT, "template", "src", "examples", "related.ts"))).toBe(true);
  });
});
