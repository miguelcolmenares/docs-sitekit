import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PAGES } from "../../../template/src/examples/catalog";

const ROOT = join(__dirname, "..", "..", "..");
const HOST = join(ROOT, "template", "src", "examples", "host");
const read = (path: string) => readFileSync(join(HOST, path), "utf8");
const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

describe("the collapsed code panel of an example, in the files that make it", () => {
  const block = read("example-block.astro");

  it("writes the button hidden, and ties it to the code it controls", () => {
    expect(block).toMatch(/<div data-example-more hidden\b/);
    const button = block.match(/<button[^>]*data-example-expand[^>]*>/)![0];
    expect(button).toContain('type="button"');
    expect(button).toContain("aria-expanded=");
    // The id the button controls is the one of the wrapper of the code, which is always in the page.
    expect(button).toContain("aria-controls={`${id}-code`}");
    expect(block).toMatch(
      /<div id=\{`\$\{id\}-code`\} data-example-code set:html=\{codeHtml\} \/>/,
    );
  });

  it("is 44 px high and keeps a focus ring that the box does not clip", () => {
    expect(block).toMatch(/const more =\s*"[^"]*\bmin-h-11\b[^"]*\bw-full\b/);
    expect(block).toContain("focus-visible:-outline-offset-2");
  });

  it("never hides the clipped code from a screen reader", () => {
    const style = stripComments(read("preview-code.css"));
    for (const text of [block, style, read("example-collapse.ts")]) {
      expect(text).not.toMatch(
        /aria-hidden[^\n]*data-example-code|data-example-code[^\n]*aria-hidden/,
      );
    }
    expect(read("example-collapse.ts")).not.toMatch(/ariaHidden|aria-hidden|\.hidden = true.*pre/);
  });

  it("loads the script from the layout of the component pages, once", () => {
    const layout = readFileSync(
      join(ROOT, "template", "src", "presentation", "layouts", "collections", "components.astro"),
      "utf8",
    );
    expect(layout.match(/examples\/host\/example-collapse/g)).toHaveLength(1);
  });

  it("makes no request to another host", () => {
    for (const file of ["example-collapse.ts", "collapse.ts"]) {
      expect(read(file)).not.toMatch(/https?:\/\//);
      expect(read(file)).not.toMatch(/\bfetch\(|XMLHttpRequest|sendBeacon/);
    }
  });
});

describe("the style of the collapsed code panel", () => {
  const style = stripComments(read("preview-code.css"));
  // The rules of the collapse end where the rules of the side by side layout begin (see example-split.test.ts).
  const collapsed = style.slice(
    style.indexOf("[data-example-code]"),
    style.indexOf("[data-example][data-split]"),
  );

  it("clips the vertical axis only, so a long line still scrolls sideways", () => {
    expect(collapsed).toMatch(/overflow-y:\s*hidden/);
    expect(collapsed).toMatch(/overflow-x:\s*auto/);
    expect(collapsed).not.toMatch(/overflow:\s*hidden/);
  });

  it("does not animate: no transition and no animation, so the height never moves", () => {
    expect(collapsed).not.toMatch(/\btransition\b|\banimation\b|@keyframes/);
  });

  it("takes every color from the tokens, and draws the fade with the background of the code", () => {
    expect(collapsed).toMatch(/linear-gradient\([^)]*var\(--sk-surface\)\)/);
    expect(collapsed).not.toMatch(/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i);
    expect(collapsed).not.toMatch(/\bwhite\b|\bblack\b/);
  });

  it("does not take clicks on the fade, and keeps it away from the copy button at the top", () => {
    expect(collapsed).toMatch(/pointer-events:\s*none/);
    expect(collapsed).toMatch(/inset:\s*auto 0 /);
  });

  it("does not depend on the layout of the box: no rule mentions a tab panel or the bar", () => {
    expect(collapsed).not.toMatch(/data-example-panel|data-example-bar|role=|tabpanel/);
  });
});

describe("the real examples", () => {
  // A file collapses when its code is more than 20 lines and the peek of the next one, by at least two lines.
  // In the default type size that is 23 lines or more, so the files that collapse are named here and the rest are not.
  const lines = (name: string, id: string) =>
    readFileSync(join(ROOT, "template", "src", "examples", name, `${id}.astro`), "utf8")
      .replace(/\n$/, "")
      .split("\n").length;
  const all = PAGES.flatMap((page) =>
    ["example", ...page.variants.map((variant) => variant.id)].map((id) => ({
      name: page.name,
      id,
      lines: lines(page.name, id),
    })),
  );

  it("has long files to collapse and short ones to leave whole", () => {
    const long = all
      .filter((example) => example.lines >= 23)
      .map((example) => `${example.name}/${example.id}`);
    expect(long.sort()).toEqual([
      "catalog-filter/example",
      "item-card/example",
      "item-card/icon",
      "site-footer/example",
    ]);
    expect(all.filter((example) => example.lines <= 14).length).toBeGreaterThan(10);
  });
});
