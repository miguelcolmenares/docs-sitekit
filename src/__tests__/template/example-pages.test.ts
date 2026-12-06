import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseCodeMeta, parseSiteConfig } from "../../../template/src/domain";

const ROOT = join(__dirname, "..", "..", "..");
const EXAMPLES = join(ROOT, "examples");

/** The pages of the Examples collection: `examples/<slug>/README.md`. */
const PAGES = readdirSync(EXAMPLES, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
const read = (slug: string) => readFileSync(join(EXAMPLES, slug, "README.md"), "utf8");

/** The fenced blocks of a page: the language, the meta string and the code. */
function fences(markdown: string) {
  return [...markdown.matchAll(/^(`{3,})(\w*)[ \t]*([^\n]*)\n([\s\S]*?)^\1[ \t]*$/gm)].map(
    (match) => ({ lang: match[2]!, meta: match[3]!, code: match[4]! }),
  );
}

const jsonBlocks = (slug: string) => fences(read(slug)).filter((block) => block.lang === "json");

/** The config of the basic example. A block that is a fragment is merged on it, so it is read as a whole file. */
const basic = JSON.parse(jsonBlocks("basic")[0]!.code) as Record<string, unknown>;

describe("the pages of the Examples collection", () => {
  it("are four to six pages besides the basic one, each in its own folder with a README", () => {
    expect(PAGES).toContain("basic");
    expect(PAGES.length - 1).toBeGreaterThanOrEqual(4);
    expect(PAGES.length - 1).toBeLessThanOrEqual(6);
    for (const slug of PAGES) expect(existsSync(join(EXAMPLES, slug, "README.md"))).toBe(true);
  });

  it.each(PAGES)(
    "%s: has a title, an order, and a first paragraph that says what it shows",
    (slug) => {
      const page = read(slug);
      expect(page).toMatch(/^---\norder: \d+\n---\n\n# \S/);
      const paragraphs = page
        .replace(/^---[\s\S]*?---\n/, "")
        .split("\n\n")
        .map((part) => part.trim())
        .filter((part) => !part.startsWith("#") && !part.startsWith("```"));
      expect(paragraphs[0]!.length).toBeGreaterThan(20);
      expect(paragraphs[0]).not.toMatch(/\]\(/);
    },
  );

  it("have a different order each, so the collection is not sorted by chance", () => {
    const orders = PAGES.map((slug) => Number(/^order: (\d+)$/m.exec(read(slug))![1]));
    expect(new Set(orders).size).toBe(PAGES.length);
  });

  it.each(PAGES)("%s: has a JSON block, and it is named sitekit.config.json", (slug) => {
    expect(jsonBlocks(slug).length).toBeGreaterThan(0);
    for (const block of jsonBlocks(slug)) {
      expect(parseCodeMeta(block.meta).title).toBe("sitekit.config.json");
    }
  });

  it.each(PAGES)("%s: every JSON block parses and passes the real schema", (slug) => {
    jsonBlocks(slug).forEach((block, index) => {
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(block.code);
      } catch (error) {
        throw new Error(`examples/${slug}, block ${index + 1}: ${(error as Error).message}`, {
          cause: error,
        });
      }
      // A block that is a fragment is merged on the basic config. A complete one replaces it, key by key.
      try {
        parseSiteConfig({ ...basic, ...parsed });
      } catch (error) {
        throw new Error(`examples/${slug}, block ${index + 1}: ${(error as Error).message}`, {
          cause: error,
        });
      }
    });
  });

  it.each(PAGES.filter((slug) => slug !== "basic"))(
    "%s: links the option pages it uses, and every link goes to a file and a heading that exist",
    (slug) => {
      const links = [...read(slug).matchAll(/\]\((\.\.\/\.\.\/docs\/[\w-]+\.md)(#[\w-]+)?\)/g)];
      expect(links.length).toBeGreaterThan(0);
      const heading = (markdown: string) =>
        [...markdown.matchAll(/^#{1,6} (.+)$/gm)].map((match) =>
          match[1]!
            .toLowerCase()
            .replace(/[^\w\s-]/g, "")
            .trim()
            .replace(/\s+/g, "-"),
        );
      for (const [, path, anchor] of links) {
        const file = resolve(dirname(join(EXAMPLES, slug, "README.md")), path!);
        if (!existsSync(file)) throw new Error(`examples/${slug}: ${path} does not exist`);
        if (anchor && !heading(readFileSync(file, "utf8")).includes(anchor.slice(1))) {
          throw new Error(`examples/${slug}: ${path}${anchor} has no such heading`);
        }
      }
    },
  );
});
