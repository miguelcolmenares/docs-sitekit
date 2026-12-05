import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const ROOT = join(__dirname, "..", "..", "..");
const TEMPLATE = join(ROOT, "template");
const SRC = join(TEMPLATE, "src");
const VUE = join(TEMPLATE, "flavors", "vue");
const VUE_SITE = join(VUE, "src", "presentation", "components", "site");

const read = (file: string) => readFileSync(file, "utf8");
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)],
  );

interface Entry {
  files: string[];
  requires: string[];
  flavors?: Record<string, { files: string[] }>;
}
const registry = JSON.parse(read(join(TEMPLATE, "registry.json"))) as {
  components: Record<string, Entry>;
};
const manifest = JSON.parse(read(join(TEMPLATE, "package.json"))) as {
  dependencies: Record<string, string>;
};
const flavor = JSON.parse(read(join(VUE, "flavor.json"))) as {
  name: string;
  dependencies: Record<string, string>;
};

/** The packages that a React site carries and a Vue one must not: React, its renderer, Radix and lucide for React. */
const REACT_FAMILY =
  /^(react|react\/.+|react-dom|react-dom\/.+|radix-ui|@radix-ui\/.+|@astrojs\/react|lucide-react)$/;

/** The package a specifier names: `clsx`, `@scope/name`. A relative or `@/` path is not one. */
function packageOf(specifier: string): string | undefined {
  if (specifier.startsWith(".") || specifier.startsWith("@/") || specifier.startsWith("node:"))
    return undefined;
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

/** The text a file holds that a bundler reads: the script blocks of a `.vue` file, or the whole of a `.ts` file. */
const codeOf = (file: string, source: string) =>
  file.endsWith(".vue")
    ? [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("\n")
    : source;

/** The specifiers of the imports that survive the build: `import type` and `export type` are erased. */
function valueSpecifiers(file: string): string[] {
  const code = codeOf(file, read(file));
  return [
    ...code.matchAll(/^\s*(?:import|export)\s+(?!type\b)[^;]*?from\s+["']([^"']+)["']/gm),
  ].map((match) => match[1]!);
}

/** Where an import of a flavor file points: a file of the flavor, a file of the template, or nothing (a package). */
function resolveLocal(from: string, specifier: string): string | undefined {
  const base = specifier.startsWith("@/")
    ? join(SRC, specifier.slice(2))
    : specifier.startsWith(".")
      ? join(dirname(from), specifier)
      : undefined;
  if (!base) return undefined;
  const found = ["", ".ts", ".vue", ".tsx", "/index.ts"]
    .map((extension) => `${base}${extension}`)
    .find((candidate) => existsSync(candidate) && !readdirOrNull(candidate));
  if (!found)
    throw new Error(`${relative(ROOT, from)} imports "${specifier}", which is not a file`);
  return found;
}
const readdirOrNull = (path: string) => {
  try {
    return readdirSync(path);
  } catch {
    return null;
  }
};

/** Every package that a file needs once built, following the imports of our own code. */
function closureOf(entry: string): { packages: string[]; files: string[] } {
  const seen = new Set<string>();
  const packages = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const specifier of valueSpecifiers(file)) {
      const target = resolveLocal(file, specifier);
      if (target) visit(target);
      else packages.add(packageOf(specifier)!);
    }
  };
  visit(entry);
  return { packages: [...packages].sort(), files: [...seen].map((file) => relative(ROOT, file)) };
}

describe("the Vue flavor, in template/flavors/vue", () => {
  const entries = Object.entries(registry.components).filter(([, entry]) => entry.flavors?.vue);
  const listed = entries.flatMap(([, entry]) => entry.flavors!.vue!.files);

  it("is described by a flavor.json that names it and adds only Vue and its Astro integration", () => {
    expect(flavor.name).toBe("vue");
    expect(Object.keys(flavor.dependencies).sort()).toEqual(["@astrojs/vue", "vue"]);
    for (const version of Object.values(flavor.dependencies)) expect(version).toMatch(/^\^\d/);
  });

  it("lists in the registry every file of its components, and every file it lists exists", () => {
    const shipped = files(VUE_SITE)
      .filter((file) => !file.endsWith(".DS_Store"))
      .map((file) => relative(VUE, file));
    expect(shipped.sort()).toEqual([...listed].sort());
    for (const file of listed) expect(existsSync(join(VUE, file))).toBe(true);
  });

  it("gives a component the same `requires` as its React version: they are the same entry", () => {
    for (const [name, entry] of entries) {
      for (const required of entry.requires) {
        expect({ name, required, known: required in registry.components }).toEqual({
          name,
          required,
          known: true,
        });
      }
    }
  });

  it("lists the components that are React only in it, which each task of the plan shortens", () => {
    const reactOnly = Object.entries(registry.components)
      .filter(
        ([, entry]) => entry.files.some((file) => file.endsWith(".tsx")) && !entry.flavors?.vue,
      )
      .map(([name]) => name);
    // The six shadcn primitives that no file of the site imports stay on this list (not in scope of the plan #129).
    expect(reactOnly.sort()).toEqual([
      "badge",
      "breadcrumb",
      "breadcrumbs",
      "button",
      "callout",
      "card",
      "command-box",
      "command-table",
      "feature-grid",
      "flow-diagram",
      "icon",
      "item-card",
      "page-info",
      "reference-table",
      "section-header",
      "separator",
      "sheet",
      "side-card",
      "site-footer",
      "source-to-html",
      "stat-row",
      "tabs",
      "tooltip",
    ]);
  });

  it("keeps a component's React files and its Vue files apart: no path is in both", () => {
    for (const [, entry] of entries) {
      expect(entry.files.filter((file) => entry.flavors!.vue!.files.includes(file))).toEqual([]);
    }
  });

  it("imports no React, no Radix, no lucide for React and no `.tsx` file, whatever the file imports in turn", () => {
    for (const file of listed) {
      const { packages, files: reached } = closureOf(join(VUE, file));
      expect({ file, react: packages.filter((pkg) => REACT_FAMILY.test(pkg)) }).toEqual({
        file,
        react: [],
      });
      expect({ file, tsx: reached.filter((path) => path.endsWith(".tsx")) }).toEqual({
        file,
        tsx: [],
      });
    }
  });

  it("imports only packages that the template or the flavor declares", () => {
    const declared = new Set([
      ...Object.keys(manifest.dependencies),
      ...Object.keys(flavor.dependencies),
    ]);
    const missing: string[] = [];
    for (const file of listed) {
      for (const pkg of closureOf(join(VUE, file)).packages) {
        if (!declared.has(pkg) && pkg !== "astro") missing.push(`${file}: ${pkg}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("keeps the astro.config.ts of the template, plus the Vue integration", () => {
    const own = read(join(VUE, "astro.config.ts"));
    const withoutVue = own
      .replace('import vue from "@astrojs/vue";\n', "")
      .replace("integrations: [react(), vue(),", "integrations: [react(),");
    expect(withoutVue).toBe(read(join(TEMPLATE, "astro.config.ts")));
    expect(own).toMatch(/integrations: \[react\(\), vue\(\), /);
    // No `resolve.extensions`: a component is reached through the `.ts` that names it, which Vite resolves by itself.
    expect(own).not.toMatch(/extensions/);
  });
});

describe("ToneBadge in Vue", () => {
  const vue = read(join(VUE_SITE, "tone-badge.vue"));
  const barrel = read(join(VUE_SITE, "tone-badge.ts"));
  const react = read(join(SRC, "presentation", "components", "site", "tone-badge.tsx"));

  /** The class lists of the React file: its quoted strings with a space or a dash, once imports and comments are out. */
  const reactLists = [
    ...react
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*(import|export)\b.*$/gm, "")
      .matchAll(/"([^"\n]*)"/g),
  ]
    .map((match) => match[1]!)
    .filter((text) => /[ -]/.test(text));

  it("has the class lists of the React component, character for character", () => {
    expect(reactLists.length).toBe(10); // the base, four tones, four dots, and the dot itself
    for (const list of reactLists)
      expect({ list, inVue: vue.includes(list) }).toEqual({ list, inVue: true });
  });

  it("has the four tones of the domain and of the React component", () => {
    const union = (source: string) =>
      [...(/type Tone = ([^;]+);/.exec(source)?.[1] ?? "").matchAll(/"(\w+)"/g)].map((m) => m[1]);
    const domain = union(read(join(SRC, "domain", "document.ts")));
    expect(domain).toEqual(["neutral", "brand", "success", "warn"]);
    expect(union(vue)).toEqual(domain);
    const keys = (source: string) =>
      [...source.matchAll(/^\s+(neutral|brand|success|warn):/gm)].map((m) => m[1]);
    expect(keys(react)).toEqual([...domain, ...domain]);
    expect(keys(vue)).toEqual(keys(react));
  });

  it("is reached by `{ ToneBadge }` from a path with no extension, through a `.ts` that re-exports it", () => {
    expect(barrel).toMatch(/export \{ default as ToneBadge \} from "\.\/tone-badge\.vue";/);
    expect(barrel).toMatch(/export type \{ Tone \} from "@\/domain";/);
  });

  it("declares its props as `Props` and its slot as `Slots`, which the table of props reads", () => {
    expect(vue).toMatch(/<script setup lang="ts">/);
    expect(vue).toMatch(/interface Props \{/);
    expect(vue).toMatch(/defineProps<Props>\(\)/);
    expect(vue).toMatch(/interface Slots \{/);
    expect(vue).toMatch(/defineSlots<Slots>\(\)/);
  });

  it("takes `className` as the React component does, so a layout passes it the same way", () => {
    expect(vue).toMatch(/\bclassName\?: string;/);
    expect(vue).toMatch(/cn\(toneClasses\(\{ tone \}\), className\)/);
  });

  it("chooses its status colors in this file only: the barrel names none", () => {
    expect(barrel).not.toMatch(/\b(text|bg|border)-(success|warn|danger|destructive)\b/);
  });
});
