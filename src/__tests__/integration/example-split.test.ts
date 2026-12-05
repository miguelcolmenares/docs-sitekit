import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..", "..");
const TEMPLATE = join(ROOT, "template", "src");
const HOST = join(TEMPLATE, "examples", "host");
const read = (path: string) => readFileSync(join(TEMPLATE, path), "utf8");
const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

describe("the side by side layout of the main example, in the files that make it", () => {
  const block = read("examples/host/example-block.astro");
  const tabs = read("examples/host/example-tabs.ts");
  const layout = read("presentation/layouts/collections/components.astro");
  const catalog = read("examples/catalog.ts");
  const page = read("presentation/layouts/doc-page.astro");
  const style = stripComments(read("examples/host/preview-code.css"));

  it("writes the width on the block only for the main example, from the one constant", () => {
    expect(block).toContain('import { SPLIT_MIN_WIDTH } from "./split"');
    expect(block).toContain("data-example-split={split ? SPLIT_MIN_WIDTH : undefined}");
    // The main example has `split`, unless its page says it keeps its tabs, and the variants do not.
    expect(layout.match(/<ExampleBlock\b[^>]*\bsplit\b/g)).toHaveLength(1);
    expect(layout).toMatch(/id=\{`\$\{spec\.name\}-main`\}[^>]*\bsplit=\{!spec\.tabsOnly\}/);
    expect(layout).not.toMatch(/<ExampleBlock[^>]*variant\.id[^>]*\bsplit\b/);
  });

  it("decides the layout before the first paint, from the width of the box, so nothing moves", () => {
    const inline = block.slice(block.indexOf("<script is:inline>"));
    expect(inline).toContain('block.getAttribute("data-example-split")');
    expect(inline).toContain("block.offsetWidth >= min");
    expect(inline).not.toContain("matchMedia");
    expect(inline).toContain('block.setAttribute("data-split", "")');
  });

  it("follows the width of the box with a ResizeObserver, and takes the roles off and puts them back", () => {
    // The box is measured and not the window: the sidebars decide how much room the text column has.
    expect(tabs).toContain("fitsSplit(block.offsetWidth, min)");
    expect(tabs).toMatch(
      /new ResizeObserver\(\(\) => \{\s*if \(fitsSplit\(block\.offsetWidth, min\) !== split\) render\(\);/,
    );
    expect(tabs).not.toMatch(/matchMedia\(query\)/);
    expect(tabs).toContain('removeAttribute("role")');
    expect(tabs).toContain('"tabpanel" : "group"');
    expect(tabs).toContain('setAttribute("role", "tablist")');
    // The tab that was open survives the resize: it is a variable, not read from the tabs that are about to lose their state.
    expect(tabs).toMatch(/let selected: Pane = "preview"/);
    // The theme of the preview is not touched when the layout changes.
    const render = tabs.slice(tabs.indexOf("const render"), tabs.indexOf("const select"));
    expect(render).not.toMatch(/previewTheme|aria-pressed/);
  });

  it("marks the tab list so the roles can go and come back", () => {
    expect(block).toMatch(/<div role="tablist" data-example-tablist\b/);
  });

  it("puts the preview first and the code second, in the DOM and on the screen, with no `order`", () => {
    expect(block.indexOf('data-example-panel="preview"')).toBeLessThan(
      block.indexOf('data-example-panel="code"'),
    );
    expect(style).not.toMatch(/\border\s*:/);
    // The preview is the left column and the code the right one.
    expect(style).toMatch(/\[data-example-panel="preview"\]\s*\{[^}]*grid-area: 2 \/ 1/);
    expect(style).toMatch(/\[data-example-panel="code"\]\s*\{[^}]*grid-area: 1 \/ 2 \/ 3 \/ 3/);
  });

  it("keys the layout on the attribute of the script, not on a media query, and keeps the page readable without JavaScript", () => {
    expect(style).toMatch(/\[data-example\]\[data-split\]\s*\{[^}]*display: grid/);
    expect(style).not.toMatch(/@media[^{]*min-width/);
    // The server writes no `data-split`, so a page without the script has the panels one after the other.
    const markup = block
      .slice(0, block.indexOf("<script is:inline>"))
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
    expect(markup).not.toContain("data-split");
  });

  it("uses only tokens for its colors, and no color of its own", () => {
    const rules = style.slice(style.indexOf("[data-example][data-split]"));
    expect(rules).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|hsl\(|oklch\(/i);
    expect(rules).toMatch(/var\(--sk-border\)/);
    expect(rules).toMatch(/var\(--sk-surface\)/);
  });

  it("gives the page a `wide` slot placed in the two columns of the text and the table, with the menu beside the title", () => {
    expect(page).toContain('Astro.slots.has("wide")');
    expect(page).toContain("const wide = !card && Astro.slots.has");
    expect(page).toContain('<slot name="wide" />');
    // Rows of the grid, from `lg` and only for a page with the slot: the menu spans the three, the head is in the text
    // column, the slot is in the text column and the next one, and the body and the table are under it.
    expect(page).toContain("lg:grid-rows-[auto_auto_1fr]");
    expect(page).toContain("lg:col-start-1 lg:row-span-3 lg:row-start-1");
    expect(page).toMatch(/lg:col-span-2 lg:col-start-2 lg:row-start-2/);
    expect(page).toContain("lg:col-start-3 lg:row-start-3");
    // The head is in the text column, once in the page: in the cell of row 1 or in the article, not above the grid.
    expect(page.match(/<DocHeader\b/g)).toHaveLength(2);
    expect(page.indexOf('<slot name="wide" />')).toBeGreaterThan(
      page.indexOf('class:list={[\n      "mx-auto grid'),
    );
    expect(layout).toMatch(/<section slot="wide" aria-labelledby="preview"/);
  });

  it("keeps the HTML of a page without the slot: the head and the foot are components that the article of a page uses as before", () => {
    expect(page).toMatch(/\) : \(\s*<>\s*<DocHeader/);
    expect(read("presentation/layouts/doc-header.astro")).toContain("<Breadcrumbs");
    expect(read("presentation/layouts/doc-foot.astro")).toContain('aria-label="Previous and next"');
    // Neither the head nor the foot is written twice in the page.
    expect(page).not.toContain("<Breadcrumbs");
    expect(page).not.toContain("Previous and next");
  });

  it("gives the page of a preview that needs more than a half a reason to keep its tabs", () => {
    // Each `tabsOnly` is a sentence with the width that was measured, so a reader knows why and a test can check it.
    const reasons = [...catalog.matchAll(/tabsOnly:\s*"([^"]+)"/g)].map((match) => match[1]!);
    expect(reasons).toHaveLength(6);
    for (const reason of reasons) expect(reason).toMatch(/needs a stage of \d+ px/);
  });

  it("makes no request to another host", () => {
    for (const file of ["split.ts", "example-tabs.ts", "example-block.astro", "preview-code.css"]) {
      expect(readFileSync(join(HOST, file), "utf8")).not.toMatch(/https?:\/\//);
    }
  });
});
