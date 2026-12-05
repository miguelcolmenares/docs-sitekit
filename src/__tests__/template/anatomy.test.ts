import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ANATOMY_MAX_LINES,
  HTML_ELEMENTS,
  anatomyBlocks,
  anatomyProblems,
  splitAnatomy,
  tagsOf,
} from "../../../template/src/examples/anatomy";
import { PAGES } from "../../../template/src/examples/catalog";

const ROOT = join(__dirname, "..", "..", "..");
const TEMPLATE = join(ROOT, "template");
const registry = JSON.parse(readFileSync(join(TEMPLATE, "registry.json"), "utf8")) as {
  components: Record<string, { files: string[] }>;
};

const pascal = (name: string) =>
  name
    .split("-")
    .map((part) => part[0]!.toUpperCase() + part.slice(1))
    .join("");

/** What a block may name as a component: the exports of the files of the registry (an `.astro` file is its name). */
function exportedComponents(): Set<string> {
  const names = new Set<string>();
  for (const entry of Object.values(registry.components)) {
    for (const file of entry.files) {
      if (file.endsWith(".astro")) {
        names.add(
          pascal(
            file
              .split("/")
              .pop()!
              .replace(/\.astro$/, ""),
          ),
        );
      } else if (file.endsWith(".tsx")) {
        const source = readFileSync(join(TEMPLATE, file), "utf8");
        for (const match of source.matchAll(/^export (?:function|const) ([A-Z]\w*)/gm)) {
          names.add(match[1]!);
        }
      }
    }
  }
  return names;
}

const components = exportedComponents();
const notes = (name: string) =>
  readFileSync(join(ROOT, "docs", "components", `${name}.md`), "utf8");

describe("splitAnatomy", () => {
  const body = [
    "# Thing",
    "",
    "## About",
    "",
    "Text.",
    "",
    "## Anatomy",
    "",
    "```text",
    "<A />",
    "```",
    "",
    "## Source",
    "",
    "- link",
  ].join("\n");

  it("cuts the section from its heading to the next heading of level 2", () => {
    const split = splitAnatomy(body)!;
    expect(split.section).toBe("## Anatomy\n\n```text\n<A />\n```\n");
    expect(split.rest).not.toContain("Anatomy");
    expect(split.rest).toContain("## About");
    expect(split.rest).toContain("## Source");
  });

  it("ends at a heading of level 1, and at the end of the text", () => {
    expect(splitAnatomy("## Anatomy\n\ntext\n# Next\nmore")!.section).toBe("## Anatomy\n\ntext");
    expect(splitAnatomy("## About\n\n## Anatomy\n\ntext")!.section).toBe("## Anatomy\n\ntext");
  });

  it("keeps a heading of level 3 inside the section", () => {
    const split = splitAnatomy("## Anatomy\n\n### Parts\n\ntext\n\n## Source\n")!;
    expect(split.section).toContain("### Parts");
  });

  it("returns nothing when the notes have no section", () => {
    expect(splitAnatomy("# T\n\n## About\n\ntext\n")).toBeUndefined();
    expect(splitAnatomy("## Anatomy of a card\n")).toBeUndefined();
    expect(splitAnatomy("### Anatomy\n")).toBeUndefined();
  });

  it("does not take a heading that is inside a code fence", () => {
    const text = "## About\n\n````markdown\n## Anatomy\n\n```text\n<A />\n```\n````\n\n## Source\n";
    expect(splitAnatomy(text)).toBeUndefined();
  });

  it("does not end the section at a heading that is inside a fence of the block", () => {
    const text = "## Anatomy\n\n```text\n## not a heading\n```\n\n## Source\n";
    expect(splitAnatomy(text)!.section).toContain("## not a heading");
    expect(splitAnatomy(text)!.rest).toBe("## Source\n");
  });
});

describe("anatomyBlocks", () => {
  it("returns the code of each fenced block of the section, and nothing from the rest", () => {
    const text = [
      "```text",
      "<Outside />",
      "```",
      "## Anatomy",
      "```text {1}",
      "<A>",
      "  <B />",
      "</A>",
      "```",
      "words",
      "~~~text",
      "<C />",
      "~~~",
      "## Source",
      "```text",
      "<After />",
      "```",
    ].join("\n");
    expect(anatomyBlocks(text)).toEqual(["<A>\n  <B />\n</A>", "<C />"]);
  });

  it("returns an empty list without a section, and for a section with no block", () => {
    expect(anatomyBlocks("## About\n")).toEqual([]);
    expect(anatomyBlocks("## Anatomy\n\nOnly words.\n")).toEqual([]);
  });
});

describe("tagsOf", () => {
  it("reads the name after each opening or closing angle bracket", () => {
    expect(tagsOf("<A>\n  <b-x />\n  <Card.Item>\n</A>")).toEqual(["A", "b", "Card", "A"]);
  });

  it("reads nothing from words that have no tag", () => {
    expect(tagsOf("repeats, one for each link, 1 < 2")).toEqual([]);
  });
});

describe("anatomyProblems", () => {
  const context = { components: new Set(["Hero", "CommandBox"]), own: "Hero" };

  it("passes a block of components of the registry and HTML elements, with the component of the page", () => {
    expect(
      anatomyProblems("<Hero>\n  <h1 />\n  <CommandBox />\n  <slot />\n</Hero>", context),
    ).toEqual([]);
  });

  it("fails on a capitalized name that no entry of the registry exports", () => {
    expect(anatomyProblems("<Hero>\n  <Invented />\n</Hero>", context)).toEqual([
      "names Invented, which is not a component that an entry of registry.json exports",
    ]);
  });

  it("fails on a lowercase name that is not an HTML element", () => {
    expect(anatomyProblems("<Hero>\n  <hero-part />\n</Hero>", context)).toEqual([
      "names <hero>, which is not a known HTML element",
    ]);
  });

  it("fails when the component of the page is not in its block", () => {
    expect(anatomyProblems("<CommandBox />", context)).toEqual([
      "does not name Hero, the component of the page",
    ]);
  });

  it("fails on a block that is too long, and reports each problem", () => {
    const long = [
      "<Hero>",
      ...Array.from({ length: ANATOMY_MAX_LINES }, () => "  <p />"),
      "</Hero>",
    ];
    expect(anatomyProblems(long.join("\n"), context)).toEqual([
      `has ${long.length} lines, and ${ANATOMY_MAX_LINES} is the most: a longer one belongs in the example`,
    ]);
    expect(anatomyProblems("<Nope />", context)).toHaveLength(2);
  });

  it("is case sensitive: a component named in lowercase is an element, so it fails", () => {
    expect(anatomyProblems("<Hero>\n  <commandbox />\n</Hero>", context)).toHaveLength(1);
  });

  it("knows the HTML elements the pages use", () => {
    for (const name of ["a", "h1", "h2", "p", "slot", "ul", "li", "article"]) {
      expect(HTML_ELEMENTS.has(name)).toBe(true);
    }
    expect(HTML_ELEMENTS.has("Hero")).toBe(false);
  });
});

describe("the Anatomy blocks of the component pages", () => {
  const withSection = PAGES.filter((spec) => splitAnatomy(notes(spec.name)) !== undefined);

  it("finds the components of the registry that the files export", () => {
    for (const name of [
      "ItemCard",
      "CardGrid",
      "CatalogFilter",
      "Hero",
      "CtaBand",
      "CommandBox",
      "ToneBadge",
    ]) {
      expect(components.has(name)).toBe(true);
    }
  });

  it("is on some pages and not on all of them", () => {
    expect(withSection.length).toBeGreaterThan(0);
    expect(withSection.length).toBeLessThan(PAGES.length);
  });

  for (const spec of PAGES) {
    const split = splitAnatomy(notes(spec.name));
    if (!split) continue;

    it(`${spec.title}: has one block, whose parts are components of the registry or HTML elements, and itself in it`, () => {
      const blocks = anatomyBlocks(notes(spec.name));
      expect(blocks).toHaveLength(1);
      expect(anatomyProblems(blocks[0]!, { components, own: spec.title })).toEqual([]);
    });

    it(`${spec.title}: gives the block the language text, so it is not colored as code`, () => {
      expect(split.section).toMatch(/^```text\b/m);
    });

    it(`${spec.title}: has the section once, so the notes that are left have no second one`, () => {
      expect(split.rest).not.toMatch(/^## Anatomy\s*$/m);
    });
  }
});
