import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { KIT_ONLY_PATHS } from "../../infrastructure";
import {
  MINIATURE_MAX_WIDTH,
  MINIATURE_MIN_WIDTH,
  PAGES,
} from "../../../template/src/examples/catalog";

const TEMPLATE = join(__dirname, "..", "..", "..", "template");
const read = (path: string) => readFileSync(join(TEMPLATE, path), "utf8");

/** The `.astro` components of the template that a source imports, with their text. */
function importedAstro(source: string): { path: string; text: string }[] {
  return [...source.matchAll(/from "@\/(presentation\/[^"]+\.astro)"/g)].map((match) => ({
    path: `src/${match[1]}`,
    text: read(`src/${match[1]}`),
  }));
}

/** Whether drawing `source` would run a script: a client directive, or a script of a component it imports. */
function runsScript(source: string): boolean {
  if (/client:(load|idle|visible|media|only)/.test(source)) return true;
  return importedAstro(source).some(({ text }) => {
    if (/<script/.test(text)) return true;
    // A directive guarded by a prop (`{command && <CommandBox client:visible />}`) runs only when the example passes it.
    // Prettier may wrap the guard: `command && (` on the line before the tag.
    const lines = text.split("\n");
    return lines.some((line, index) => {
      if (!line.includes("client:")) return false;
      const guard =
        /\{(\w+) && </.exec(line)?.[1] ??
        /^\s*\{?\s*(\w+) && \($/.exec(lines[index - 1] ?? "")?.[1];
      return guard === undefined || new RegExp(`\\b${guard}=`).test(source);
    });
  });
}

describe("the miniatures of the cards of the index of the components", () => {
  it("has a decision for every page: a miniature, or null with its icon", () => {
    for (const page of PAGES) expect(page.miniature).not.toBeUndefined();
  });

  describe.each(PAGES.filter((page) => page.miniature !== null).map((page) => [page.name, page]))(
    "the miniature of %s",
    (name, page) => {
      const miniature = page.miniature!;
      const file = `src/examples/${name}/${miniature.example ?? "example"}.astro`;

      it("has a canvas between the floor and the ceiling, so the scale reaches neither a smudge nor a giant", () => {
        expect(Number.isInteger(miniature.width)).toBe(true);
        expect(miniature.width).toBeGreaterThanOrEqual(MINIATURE_MIN_WIDTH);
        expect(miniature.width).toBeLessThanOrEqual(MINIATURE_MAX_WIDTH);
      });

      it("draws a file of its folder that is the example or one of its variants", () => {
        expect(existsSync(join(TEMPLATE, file))).toBe(true);
        const id = miniature.example ?? "example";
        expect(["example", ...page.variants.map((variant) => variant.id)]).toContain(id);
      });

      it("is static: no client directive, and no script from a component it draws", () => {
        expect(runsScript(read(file))).toBe(false);
      });

      it("has no id, so twenty examples in one document cannot collide", () => {
        expect(read(file)).not.toMatch(/\bid=|\bfor=|aria-controls|aria-labelledby/);
      });
    },
  );

  describe.each(PAGES.filter((page) => page.miniature === null).map((page) => [page.name]))(
    "the page %s, which keeps its icon",
    (name) => {
      it("has an example that runs a script, which is the only reason for it", () => {
        expect(runsScript(read(`src/examples/${name}/example.astro`))).toBe(true);
      });
    },
  );

  it("draws a variant instead of the example only where the example runs a script", () => {
    for (const page of PAGES) {
      if (!page.miniature?.example) continue;
      expect(runsScript(read(`src/examples/${page.name}/example.astro`))).toBe(true);
    }
  });
});

describe("the layout of the index of the components", () => {
  const layout = read("src/presentation/layouts/collections/indexes/components.astro");
  const generic = read("src/presentation/layouts/collection-index.astro");
  const route = read("src/pages/[collection]/[...slug].astro");

  it("is a kit-only path: inside the folder of the layouts of collections, which never reaches a generated site", () => {
    expect(KIT_ONLY_PATHS).toContain("src/presentation/layouts/collections");
    expect(existsSync(join(TEMPLATE, "src/presentation/layouts/collections/indexes"))).toBe(true);
  });

  it("builds its previews from the catalog and the examples, and hands them to the generic index", () => {
    expect(layout).toContain("PAGE_BY_NAME");
    expect(layout).toContain("exampleFor(");
    expect(layout).toContain("<CollectionIndex");
    expect(layout).toContain("previews={previews}");
  });

  it("is found by the route by the id of the collection, and a site without it uses the generic index", () => {
    expect(route).toContain("layouts/collections/indexes/*.astro");
    expect(route).toContain("|| CollectionIndex");
  });

  it("keeps the generic index free of any import of the examples, so a generated site still builds", () => {
    expect(generic).not.toContain("@/examples");
    expect(generic).not.toContain("layouts/collections");
  });

  it("draws the miniature as decoration beside the link: hidden, inert, not clickable, clipped, with no script", () => {
    expect(generic).toMatch(/aria-hidden="true"\s+inert/);
    expect(generic).toContain("pointer-events-none");
    expect(generic).toContain("overflow-hidden");
    expect(generic).toContain("[contain:paint]");
    expect(generic).not.toMatch(/<script|client:|https?:\/\/|\bfetch\(/);
  });

  it("scales with CSS from the canvas to the tile of the card, 54 px inside the border on a phone and 78 px from md", () => {
    expect(generic).toContain("scale(calc(54/var(--w)))");
    expect(generic).toContain("md:[transform:scale(calc(78/var(--w)))]");
    expect(generic).toContain("size-14");
    expect(generic).toContain("md:size-20");
  });

  it("uses only the tokens of the site: no color of its own", () => {
    const wrapper = generic.slice(generic.indexOf("data-miniature"));
    expect(wrapper).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|hsl\(|text-(red|green|blue)/i);
  });
});
