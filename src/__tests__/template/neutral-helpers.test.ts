import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { buttonVariants as fromReactFile } from "../../../template/src/presentation/components/ui/button";
import {
  buttonVariants,
  type ButtonVariantProps,
} from "../../../template/src/presentation/components/ui/button-variants";

const ROOT = join(__dirname, "..", "..", "..");
const SRC = join(ROOT, "template", "src");
const UI = join(SRC, "presentation", "components", "ui");

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? entry.name === "node_modules"
        ? []
        : files(join(dir, entry.name))
      : [join(dir, entry.name)],
  );

/** The value imports of the frontmatter of an `.astro` file: names and the path they come from. */
function valueImports(source: string): { names: string[]; path: string }[] {
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(source)?.[1] ?? "";
  return [
    ...frontmatter.matchAll(
      /^import\s+(?!type\b)([\w$]+\s*,?\s*)?(?:\{([^}]*)\})?\s*from\s+"([^"]+)"/gm,
    ),
  ].map((match) => ({
    path: match[3]!,
    names: [
      ...(match[1] ? [match[1].replace(/,/g, "").trim()] : []),
      ...(match[2] ?? "")
        .split(",")
        .map((part) => part.trim())
        .filter((part) => part && !part.startsWith("type "))
        .map((part) => part.split(/\s+as\s+/).pop()!),
    ],
  }));
}

/**
 * The names an `.astro` file imports from a `.tsx` file and never renders as `<Name`. Such an import is a helper
 * (a function, a constant, a class list) that sits in a React file, and a site with no React cannot import it.
 * `resolve` turns an import path into a file path, or `undefined` for a package.
 */
function helpersInReactFiles(
  source: string,
  resolve: (path: string) => string | undefined,
): string[] {
  const body = source.replace(/^---\r?\n[\s\S]*?\r?\n---/, "");
  return valueImports(source).flatMap(({ names, path }) => {
    const target = resolve(path);
    if (!target || !existsSync(`${target}.tsx`)) return [];
    return names.filter((name) => !new RegExp(`<${name}[\\s/>]`).test(body));
  });
}

describe("helpersInReactFiles, the rule that an `.astro` file imports a `.tsx` file only to render it", () => {
  const resolve = (path: string) =>
    path.startsWith("@/presentation/components/ui/") ? join(UI, path.split("/").pop()!) : undefined;

  it("flags a function imported from a React file", () => {
    const source = `---\nimport { buttonVariants } from "@/presentation/components/ui/button";\n---\n<a class={buttonVariants()}>x</a>\n`;
    expect(helpersInReactFiles(source, resolve)).toEqual(["buttonVariants"]);
  });

  it("accepts a component that is rendered, a type import and a `.ts` file", () => {
    const rendered = `---\nimport { Button } from "@/presentation/components/ui/button";\n---\n<Button>x</Button>\n`;
    const type = `---\nimport type { ButtonVariantProps } from "@/presentation/components/ui/button";\n---\n<a />\n`;
    const neutral = `---\nimport { buttonVariants } from "@/presentation/components/ui/button-variants";\n---\n<a class={buttonVariants()}>x</a>\n`;
    for (const source of [rendered, type, neutral]) {
      expect(helpersInReactFiles(source, resolve)).toEqual([]);
    }
  });

  it("flags the name that is not rendered when a file imports two", () => {
    const source = `---\nimport { Button, buttonVariants } from "@/presentation/components/ui/button";\n---\n<Button>x</Button>\n`;
    expect(helpersInReactFiles(source, resolve)).toEqual(["buttonVariants"]);
  });
});

describe("neutral code stays out of React files, enforced", () => {
  const alias = (path: string) => (path.startsWith("@/") ? join(SRC, path.slice(2)) : undefined);
  const relativeTo = (file: string) => (path: string) =>
    path.startsWith(".") ? join(file, "..", path) : alias(path);

  it("no `.astro` file of the template, its examples, the recipes or the flavors imports a helper from a `.tsx` file", () => {
    const offenders = [
      ...files(SRC),
      ...files(join(ROOT, "e2e", "recipes")),
      ...files(join(ROOT, "e2e", "flavors")),
      ...files(join(ROOT, "template", "flavors")),
    ]
      .filter((file) => file.endsWith(".astro"))
      .flatMap((file) =>
        helpersInReactFiles(readFileSync(file, "utf8"), relativeTo(file)).map(
          (name) => `${relative(ROOT, file)}: ${name}`,
        ),
      );
    expect(offenders).toEqual([]);
  });

  it("`button-variants.ts` imports no React, no Slot and no component", () => {
    const source = readFileSync(join(UI, "button-variants.ts"), "utf8");
    const specifiers = [...source.matchAll(/from\s+"([^"]+)"/g)].map((match) => match[1]);
    expect(specifiers).toEqual(["class-variance-authority"]);
  });

  it("`button.tsx` exports the same function again, so an import from `button` keeps working", () => {
    expect(fromReactFile).toBe(buttonVariants);
    expect(readFileSync(join(UI, "button.tsx"), "utf8")).toMatch(
      /export\s*\{\s*Button,\s*buttonVariants\s*\}/,
    );
  });

  it("the registry lists both files under `button`, and both exist", () => {
    const registry = JSON.parse(readFileSync(join(ROOT, "template", "registry.json"), "utf8")) as {
      components: Record<string, { files: string[] }>;
    };
    expect(registry.components.button!.files).toEqual([
      "src/presentation/components/ui/button.tsx",
      "src/presentation/components/ui/button-variants.ts",
    ]);
    for (const file of registry.components.button!.files) {
      expect(existsSync(join(ROOT, "template", file))).toBe(true);
    }
  });
});

describe("buttonVariants", () => {
  // The Playwright specs and the contrast meter run on these classes: a change here is a change in the browser.
  const BASE =
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-all outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

  it("keeps the class list of the default button byte for byte", () => {
    expect(buttonVariants()).toBe(
      `${BASE} bg-primary text-primary-foreground hover:bg-primary/90 h-9 px-4 py-2 has-[>svg]:px-3`,
    );
  });

  it("keeps the classes of the large outline button, the one of the secondary actions", () => {
    expect(buttonVariants({ size: "lg", variant: "outline" })).toBe(
      `${BASE} border bg-background hover:bg-accent hover:text-accent-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50 h-10 rounded-md px-6 has-[>svg]:px-4`,
    );
  });

  it("types its options, which `button.tsx` takes for its props", () => {
    const options: ButtonVariantProps = { size: "sm", variant: "ghost" };
    expect(buttonVariants(options)).toContain("h-8");
  });
});
