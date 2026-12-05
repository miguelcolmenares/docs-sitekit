import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { findBrand, parseIconName, parseSiteConfig } from "../../../template/src/domain";
import { CardGrid, ItemCard } from "../../../template/src/presentation/components/site/item-card";

// react-dom lives in the template, which has its own dependencies. The components are plain functions of their
// props, so they are called directly and their elements are rendered to markup.
const ROOT = join(__dirname, "..", "..", "..");
const requireFromTemplate = createRequire(join(ROOT, "template", "package.json"));
const { renderToStaticMarkup } = requireFromTemplate("react-dom/server") as {
  renderToStaticMarkup: (element: unknown) => string;
};
const { icons } = requireFromTemplate("lucide-react") as { icons: Record<string, unknown> };
const card = (props: Partial<Parameters<typeof ItemCard>[0]> = {}) =>
  renderToStaticMarkup(
    ItemCard({ href: "/docs/a/", title: "SourceToHtml", description: "A sentence.", ...props }),
  );

describe("ItemCard without an icon", () => {
  it("is the card it always was: a column, a badge, a hint and an arrow, and no tile", () => {
    const html = card({ badge: "Start", tone: "brand", hint: "Read" });
    expect(html).toContain("flex h-full flex-col");
    expect(html).toContain("Start");
    expect(html).toContain("<span>Read</span>");
    expect(html).toContain("lucide-arrow-right");
    expect(html).not.toContain("line-clamp");
    expect(html).not.toContain("size-14");
  });

  it("keeps the arrow row when there is no hint, as before", () => {
    expect(card()).toContain("<span></span>");
  });
});

describe("ItemCard with an icon", () => {
  it("draws a tile of 56 px, 80 px from md, hidden from assistive technology, with the icon in it", () => {
    const html = card({ icon: "rocket" });
    expect(html).toMatch(/<span class="[^"]*size-14[^"]*md:size-20[^"]*" aria-hidden="true">/);
    expect(html).toContain("lucide-rocket");
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(html).toContain("bg-surface-2");
    expect(html).toContain("text-fg-muted");
  });

  it("uses a brand logo for a brand icon, and a custom logo when the page passes it in", () => {
    expect(card({ icon: "brand:github" })).toContain("<path");
    expect(card({ icon: "brand:github" })).not.toContain("lucide-circle");
    const custom = card({
      icon: "brand:custom/mark",
      brands: { "brand:custom/mark": { viewBox: "0 0 10 10", paths: [{ d: "M0 0h10v10H0z" }] } },
    });
    expect(custom).toContain('d="M0 0h10v10H0z"');
  });

  it("cuts the description to two lines with CSS and keeps the whole text in the HTML", () => {
    const text = "word ".repeat(60).trim();
    const html = card({ icon: "rocket", description: text });
    expect(html).toContain("line-clamp-2");
    expect(html).toContain(text);
  });

  it("lets the title wrap, so a long mono name does not push the page sideways", () => {
    const html = card({ icon: "rocket", title: "AVeryLongComponentNameWithNoSpaces" });
    expect(html).toMatch(/<h3 class="[^"]*wrap-anywhere/);
    expect(html).toContain("min-w-0");
  });

  it("has no foot row without a hint, only the arrow at the end of the title", () => {
    const html = card({ icon: "rocket" });
    expect(html).not.toContain("border-t");
    expect(html.match(/lucide-arrow-right/g)).toHaveLength(1);
    expect(html.indexOf("lucide-arrow-right")).toBeGreaterThan(html.indexOf("<h3"));
  });

  it("keeps the foot row, and a single arrow, when it has a hint", () => {
    const html = card({ icon: "rocket", hint: "Read" });
    expect(html).toContain("border-t");
    expect(html).toContain("<span>Read</span>");
    expect(html.match(/lucide-arrow-right/g)).toHaveLength(1);
  });

  it("keeps the badge over the title", () => {
    const html = card({ icon: "rocket", badge: "Start" });
    expect(html.indexOf("Start")).toBeLessThan(html.indexOf("<h3"));
  });

  it("is one link, and passes the attributes of the filter to it", () => {
    const filter = {
      "data-filter-item": "",
      "data-filter-tags": '["ui"]',
      "data-filter-text": "sourcetohtml a sentence",
    };
    const html = card({ icon: "rocket", ...filter });
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toMatch(/^<a [^>]*data-filter-item=""/);
    expect(html).toContain('data-filter-tags="[&quot;ui&quot;]"');
    expect(html).toContain('data-filter-text="sourcetohtml a sentence"');
    expect(html).toContain('href="/docs/a/"');
  });

  it("puts the tile inside the link, never as a second focus stop", () => {
    const html = card({ icon: "rocket" });
    expect(html).not.toContain("tabindex");
    expect(html).not.toContain("<button");
  });
});

describe("CardGrid", () => {
  const grid = (tiles?: boolean) =>
    renderToStaticMarkup(CardGrid({ children: "x", ...(tiles === undefined ? {} : { tiles }) }));

  it("keeps three columns from lg by default", () => {
    expect(grid()).toContain("grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3");
  });

  it("gives cards with a tile two columns from md and three from 2xl", () => {
    const html = grid(true);
    expect(html).toContain("md:grid-cols-2 2xl:grid-cols-3");
    expect(html).not.toContain("lg:grid-cols-3");
  });
});

describe("the groups of the kit's own config", () => {
  const config = parseSiteConfig(
    JSON.parse(readFileSync(join(ROOT, "template", "sitekit.config.json"), "utf8")),
  );
  const groups = config.collections.flatMap((collection) =>
    collection.groups.map((group) => ({ id: `${collection.id}/${group.name}`, icon: group.icon })),
  );

  it("has groups to check", () => {
    expect(groups.length).toBeGreaterThan(0);
  });

  it.each(groups)("has an icon that resolves: $id", ({ icon }) => {
    expect(icon).toBeDefined();
    const ref = parseIconName(icon!)!;
    if (ref.kind === "lucide") {
      const pascal = ref.name.replace(/(^|-)([a-z0-9])/g, (_, __, char: string) =>
        char.toUpperCase(),
      );
      expect(icons).toHaveProperty(pascal);
    } else {
      expect(ref.kind).toBe("brand");
      expect(findBrand((ref as { slug: string }).slug)).toBeDefined();
    }
  });

  it("gives two groups of one collection two different icons, so the cards can be told apart", () => {
    for (const collection of config.collections) {
      const used = collection.groups.map((group) => group.icon);
      expect(new Set(used).size).toBe(used.length);
    }
  });
});
