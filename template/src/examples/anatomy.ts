/**
 * The "Anatomy" block of a component page: how the parts of a component nest. It is written by hand in the notes of
 * the component, under `## Anatomy`, because the nesting is a design fact that `requires` cannot say. A hand-written
 * block can drift, so the rules live here as pure functions and a test applies them to every page. This file is kit
 * documentation, so it is not part of the package or of a generated site, and it has no dependency, so a unit test
 * can run it without Astro.
 */

/** The most lines a block may have. A longer one belongs in the example. */
export const ANATOMY_MAX_LINES = 12;

/** The HTML elements a block may name next to the components. `slot` is the element of Astro and of web components. */
export const HTML_ELEMENTS: ReadonlySet<string> = new Set([
  "a",
  "article",
  "aside",
  "button",
  "code",
  "dd",
  "div",
  "dl",
  "dt",
  "figure",
  "footer",
  "h1",
  "h2",
  "h3",
  "h4",
  "header",
  "img",
  "input",
  "label",
  "li",
  "main",
  "nav",
  "ol",
  "p",
  "pre",
  "section",
  "slot",
  "span",
  "svg",
  "table",
  "tbody",
  "td",
  "th",
  "thead",
  "tr",
  "ul",
]);

/** The notes of a component split around its Anatomy section. */
export interface AnatomySplit {
  /** The section as Markdown, from the line `## Anatomy` to the line before the next heading of level 1 or 2. */
  section: string;
  /** The notes without the section, so the layout can render it where it wants. */
  rest: string;
}

const HEADING = /^(#{1,2})[ \t]+(.*?)[ \t]*#*[ \t]*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;

/** Whether a line closes a fence that was opened with `fence`: the same character, at least as long, and nothing else. */
function closes(line: string, fence: string): boolean {
  const match = FENCE.exec(line);
  return (
    match !== null &&
    match[1]![0] === fence[0] &&
    match[1]!.length >= fence.length &&
    line.trim() === match[1]
  );
}

/**
 * Walks the lines of a Markdown text and says, for each, whether it starts a heading of level 1 or 2 outside a code
 * fence. A `## Anatomy` that is inside a fence, as in a guide that shows the syntax, is not a heading.
 */
function headingLines(lines: readonly string[]): { index: number; level: number; text: string }[] {
  const found: { index: number; level: number; text: string }[] = [];
  let fence: string | undefined;
  lines.forEach((line, index) => {
    if (fence) {
      if (closes(line, fence)) fence = undefined;
      return;
    }
    const opening = FENCE.exec(line);
    if (opening) {
      fence = opening[1];
      return;
    }
    const heading = HEADING.exec(line);
    if (heading) found.push({ index, level: heading[1]!.length, text: heading[2]! });
  });
  return found;
}

/**
 * Cuts the Anatomy section out of the notes of a component.
 *
 * @param markdown - The body of the notes, as the loader gives it.
 * @returns The section and the rest of the notes, or `undefined` when the notes have no `## Anatomy` heading.
 */
export function splitAnatomy(markdown: string): AnatomySplit | undefined {
  const lines = markdown.split("\n");
  const headings = headingLines(lines);
  const start = headings.find(({ level, text }) => level === 2 && text === "Anatomy");
  if (!start) return undefined;
  const end = headings.find(({ index }) => index > start.index)?.index ?? lines.length;
  return {
    section: lines.slice(start.index, end).join("\n"),
    rest: [...lines.slice(0, start.index), ...lines.slice(end)].join("\n"),
  };
}

/**
 * The code that each fenced block of the Anatomy section holds, in order, without the fence.
 *
 * @param markdown - The body of the notes.
 * @returns One text for each block, or an empty list when there is no section or no block.
 */
export function anatomyBlocks(markdown: string): string[] {
  const split = splitAnatomy(markdown);
  if (!split) return [];
  const blocks: string[] = [];
  let current: string[] | undefined;
  let fence = "";
  for (const line of split.section.split("\n")) {
    if (current === undefined) {
      const opening = FENCE.exec(line);
      if (opening) {
        fence = opening[1]!;
        current = [];
      }
    } else if (closes(line, fence)) {
      blocks.push(current.join("\n"));
      current = undefined;
    } else {
      current.push(line);
    }
  }
  return blocks;
}

/**
 * The names of the elements in a block: the word after each `<` or `</`.
 *
 * @param code - The code of one block.
 * @returns The names in order of appearance, with repeats.
 */
export function tagsOf(code: string): string[] {
  return [...code.matchAll(/<\/?([A-Za-z][A-Za-z0-9]*)/g)].map((match) => match[1]!);
}

/** What a block is checked against. */
export interface AnatomyContext {
  /** The names a block may use as components: the exports of the files of the registry. */
  components: ReadonlySet<string>;
  /** The component of the page, which must be in its own block. */
  own: string;
}

/**
 * The problems of one block, in plain words. An empty list means the block follows the rules: it is not too long,
 * every name that starts with a capital is a component of the registry, every other name is an HTML element, and the
 * component of the page is in it.
 *
 * @param code - The code of one block.
 * @param context - The names that are allowed and the component of the page.
 * @returns One sentence for each problem.
 */
export function anatomyProblems(code: string, context: AnatomyContext): string[] {
  const problems: string[] = [];
  const lines = code.split("\n").length;
  if (lines > ANATOMY_MAX_LINES) {
    problems.push(
      `has ${lines} lines, and ${ANATOMY_MAX_LINES} is the most: a longer one belongs in the example`,
    );
  }
  const tags = tagsOf(code);
  for (const name of new Set(tags)) {
    const known = /^[A-Z]/.test(name) ? context.components.has(name) : HTML_ELEMENTS.has(name);
    if (!known) {
      problems.push(
        /^[A-Z]/.test(name)
          ? `names ${name}, which is not a component that an entry of registry.json exports`
          : `names <${name}>, which is not a known HTML element`,
      );
    }
  }
  if (!tags.includes(context.own))
    problems.push(`does not name ${context.own}, the component of the page`);
  return problems;
}
