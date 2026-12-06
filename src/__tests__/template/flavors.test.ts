import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import ts from "typescript";

const ROOT = join(__dirname, "..", "..", "..");
const TEMPLATE = join(ROOT, "template");
const SRC = join(TEMPLATE, "src");
const SITE_PATH = ["src", "presentation", "components", "site"];

/**
 * The flavors that the template has. `extension` is the file of a component, and `importLine` and `call` are what the
 * flavor adds to `astro.config.ts`. `packages` are the three packages that its own manifest adds to the template's.
 */
const FLAVORS = {
  vue: {
    extension: ".vue",
    importLine: 'import vue from "@astrojs/vue";\n',
    call: "vue()",
    packages: ["@astrojs/vue", "@lucide/vue", "vue"],
    /** The package the two `.ts` files that draw icons import, and the line of `code-blocks.ts` that imports it. */
    icons: "@lucide/vue",
    codeBlocksImport: 'import { Check, Copy, type LucideIcon } from "@lucide/vue";',
    majors: { framework: /^\^3\./, integration: /^\^7\./ },
  },
  svelte: {
    extension: ".svelte",
    importLine: 'import svelte from "@astrojs/svelte";\n',
    call: "svelte()",
    packages: ["@astrojs/svelte", "@lucide/icons", "@lucide/svelte", "svelte"],
    // The icons of `@lucide/svelte` are `.svelte` files, which Node cannot load when Astro reads its config, and the code
    // blocks are drawn from there. The two `.ts` files read the data of the icons from `@lucide/icons` instead.
    icons: "@lucide/icons",
    codeBlocksImport:
      'import { Check, Copy, type LucideIconData as LucideIcon } from "@lucide/icons";',
    majors: { framework: /^\^5\./, integration: /^\^9\./ },
  },
} as const;
type FlavorName = keyof typeof FLAVORS;
const NAMES = Object.keys(FLAVORS) as FlavorName[];
const folderOf = (name: FlavorName) => join(TEMPLATE, "flavors", name);
const srcOf = (name: FlavorName) => join(folderOf(name), "src");
const siteOf = (name: FlavorName) => join(folderOf(name), ...SITE_PATH);

/**
 * The components with a `.tsx` file that a flavor has not ported yet, which each task of the plans shortens. The shadcn
 * primitives that no file of the site imports stay on every list (not in scope of the plans #129 and #142).
 */
const REACT_ONLY: Record<FlavorName, string[]> = {
  vue: ["badge", "card", "separator", "sheet", "tabs", "tooltip"],
  svelte: ["badge", "card", "separator", "sheet", "tabs", "tooltip"],
};

const VUE_SRC = srcOf("vue");
const VUE_SITE = siteOf("vue");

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
const flavorJson = (name: FlavorName) =>
  JSON.parse(read(join(folderOf(name), "flavor.json"))) as {
    name: string;
    description: string;
    omit: string[];
    swapped: string[];
  };
/** The manifest of a site made with a flavor: the flavor has its own, because a site made with it has no React. */
const manifestOf = (name: FlavorName) =>
  JSON.parse(read(join(folderOf(name), "package.json"))) as {
    dependencies: Record<string, string>;
    devDependencies: Record<string, string>;
  };

/** The packages that a React site carries and a flavor must not: React, its renderer, Radix and lucide for React. */
const REACT_FAMILY =
  /^(react|react\/.+|react-dom|react-dom\/.+|radix-ui|@radix-ui\/.+|@astrojs\/react|lucide-react)$/;

/** The package a specifier names: `clsx`, `@scope/name`. A relative or `@/` path is not one. */
function packageOf(specifier: string): string | undefined {
  if (specifier.startsWith(".") || specifier.startsWith("@/") || specifier.startsWith("node:"))
    return undefined;
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

/** The text a file holds that a bundler reads: the script blocks of a `.vue` or `.svelte` file, or the whole of a `.ts` file. */
const codeOf = (file: string, source: string) =>
  /\.(vue|svelte)$/.test(file)
    ? [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\b[^>]*>/gi)]
        .map((m) => m[1])
        .join("\n")
    : source;

/** The specifiers of the imports that survive the build: `import type` and `export type` are erased. */
function valueSpecifiers(file: string): string[] {
  const code = codeOf(file, read(file));
  return [
    ...code.matchAll(/^\s*(?:import|export)\s+(?!type\b)[^;]*?from\s+["']([^"']+)["']/gm),
  ].map((match) => match[1]!);
}

/**
 * Where an import of a flavor file points: a file of the flavor, a file of the template, or nothing (a package). A path with
 * `@/` is looked for in the `src` of the flavor first, because the flavor's files are copied over the site's `src`.
 */
function resolveLocal(from: string, specifier: string): string | undefined {
  const own = NAMES.filter((name) => from.startsWith(`${folderOf(name)}/`));
  const bases = specifier.startsWith("@/")
    ? [...own.map((name) => join(srcOf(name), specifier.slice(2))), join(SRC, specifier.slice(2))]
    : specifier.startsWith(".")
      ? // A file next to a flavor file may be the template's own: `button.ts` imports `./button-variants`, which a site has
        // in the same folder, and which the flavor does not repeat.
        [
          join(dirname(from), specifier),
          ...own.map((name) => join(SRC, relative(srcOf(name), dirname(from)), specifier)),
        ]
      : [];
  if (bases.length === 0) return undefined;
  const found = bases
    .flatMap((base) =>
      ["", ".ts", ".vue", ".svelte", ".tsx", "/index.ts"].map((extension) => `${base}${extension}`),
    )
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

describe.each(NAMES)("the %s flavor, in template/flavors/<name>", (name) => {
  const { extension, importLine, call, packages, majors, icons, codeBlocksImport } = FLAVORS[name];
  const flavor = flavorJson(name);
  const flavorManifest = manifestOf(name);
  const folder = folderOf(name);
  const entries = Object.entries(registry.components).filter(([, entry]) => entry.flavors?.[name]);
  const listed = entries.flatMap(([, entry]) => entry.flavors![name]!.files);

  it("is described by a flavor.json that names it, leaves out the React files and swaps eight files", () => {
    expect(flavor.name).toBe(name);
    expect(flavor.omit).toEqual(["**/*.tsx", "components.json"]);
    expect(flavor).not.toHaveProperty("dependencies");
    expect(flavor.swapped).toHaveLength(8);
  });

  it("lists in the registry every file of its `src` that is a component or a helper of one, and swaps the others", () => {
    const shipped = files(srcOf(name))
      .filter((file) => !file.endsWith(".DS_Store"))
      .map((file) => relative(folder, file));
    // A file is a component, listed by the registry, or a file of the site that the flavor swaps: nothing else is in `src`.
    expect(shipped.sort()).toEqual([...listed, ...flavor.swapped].sort());
    for (const file of [...listed, ...flavor.swapped])
      expect(existsSync(join(folder, file))).toBe(true);
    expect(listed.filter((file) => flavor.swapped.includes(file))).toEqual([]);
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
        ([, entry]) => entry.files.some((file) => file.endsWith(".tsx")) && !entry.flavors?.[name],
      )
      .map(([name]) => name);
    expect(reactOnly.sort()).toEqual(REACT_ONLY[name]);
  });

  it("keeps a component's React files and its flavor files apart: no path is in both", () => {
    for (const [, entry] of entries) {
      expect(entry.files.filter((file) => entry.flavors![name]!.files.includes(file))).toEqual([]);
    }
  });

  it("imports no React, no Radix, no lucide for React and no `.tsx` file, whatever the file imports in turn", () => {
    for (const file of listed) {
      const { packages, files: reached } = closureOf(join(folder, file));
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

  it("imports only packages that its own manifest declares", () => {
    // The manifest of the flavor alone: it does not take what the template declares for React.
    const declared = new Set(Object.keys(flavorManifest.dependencies));
    const missing: string[] = [];
    for (const file of listed) {
      for (const pkg of closureOf(join(folder, file)).packages) {
        if (!declared.has(pkg) && pkg !== "astro") missing.push(`${file}: ${pkg}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("keeps the astro.config.ts of the template, with the integration of the flavor in place of React", () => {
    const own = read(join(folder, "astro.config.ts"));
    const asTemplate = own
      .replace(importLine, "")
      .replace(
        'import sitemap from "@astrojs/sitemap";',
        'import react from "@astrojs/react";\nimport sitemap from "@astrojs/sitemap";',
      )
      .replace(`integrations: [${call},`, "integrations: [react(),");
    expect(asTemplate).toBe(read(join(TEMPLATE, "astro.config.ts")));
    expect(own).toContain(`integrations: [${call}, sitemap()`);
    expect(own).not.toMatch(/react/);
    // No `resolve.extensions`: a component is reached through the `.ts` that names it, which Vite resolves by itself.
    expect(own).not.toMatch(/extensions/);
  });

  it("keeps the tsconfig.json of the template, without the JSX settings of React", () => {
    const own = JSON.parse(read(join(folder, "tsconfig.json"))) as { compilerOptions: object };
    const template = JSON.parse(read(join(TEMPLATE, "tsconfig.json"))) as {
      compilerOptions: Record<string, unknown>;
    };
    const { jsx, jsxImportSource, ...rest } = template.compilerOptions;
    expect([jsx, jsxImportSource]).toEqual(["react-jsx", "react"]);
    expect(own).toEqual({ ...template, compilerOptions: rest });
  });

  it("swaps the eight files by the icon package alone: the copy is its original with the icons of the flavor and `class`", () => {
    const rest = flavor.swapped.filter((file) => !file.endsWith("callout-icons.ts"));
    expect(rest).toHaveLength(7);
    for (const file of rest) {
      const original = read(join(TEMPLATE, file));
      // The lucide components an `.astro` file draws are the names it imports from the package, and they take `class`.
      const names = (/import \{([^}]*)\} from "lucide-react";/.exec(original)?.[1] ?? "")
        .split(",")
        .map((name) => name.replace(/^\s*type\s+/, "").trim())
        .filter(Boolean);
      expect({ file, names: names.length > 0 }).toEqual({ file, names: true });
      // `code-blocks.ts` draws no component: it reads the data of an icon, from the package the flavor names for it.
      let swapped = original.replace(
        /^import \{[^}]*\} from "lucide-react";/m,
        file.endsWith(".ts")
          ? codeBlocksImport
          : `import {${/import \{([^}]*)\} from "lucide-react";/.exec(original)![1]}} from "@lucide/${name}";`,
      );
      if (file.endsWith(".astro")) {
        for (const component of names)
          swapped = swapped.replaceAll(`<${component} className=`, `<${component} class=`);
      }
      expect({ file, text: read(join(folder, file)) }).toEqual({ file, text: swapped });
    }
  });

  it("swaps callout-icons.ts for a file that exports the same names and reads no React", () => {
    const file = "src/infrastructure/callout-icons.ts";
    const exported = (text: string) =>
      [...text.matchAll(/^export (?:function|const|interface) (\w+)/gm)]
        .map((match) => match[1])
        .sort();
    expect(exported(read(join(folder, file)))).toEqual(exported(read(join(TEMPLATE, file))));
    expect(read(join(folder, file))).not.toMatch(/\breact\b|react-dom|lucide-react/);
    expect(read(join(folder, file))).toContain(`from "${icons}"`);
  });

  it("has a manifest that is the template's without React and with the packages of the flavor", () => {
    const names = (record: Record<string, string>) => Object.keys(record).sort();
    const added = [...packages];
    const dependencies = names(flavorManifest.dependencies);
    expect(dependencies.filter((name) => REACT_FAMILY.test(name))).toEqual([]);
    expect(
      names(flavorManifest.devDependencies).filter((name) => /^@types\/react/.test(name)),
    ).toEqual([]);
    // Everything the template needs and is not React is still there, so a shared file never lacks a package. Versions
    // are not compared: Dependabot raises the two manifests on its own, each with its own lock.
    const shared = names(manifest.dependencies).filter((name) => !REACT_FAMILY.test(name));
    expect(dependencies).toEqual([...shared, ...added].sort());
    expect(names(flavorManifest.devDependencies)).toEqual(
      names(
        (
          JSON.parse(read(join(TEMPLATE, "package.json"))) as {
            devDependencies: Record<string, string>;
          }
        ).devDependencies,
      ).filter((name) => !/^@types\/react/.test(name)),
    );
    expect(flavorManifest.dependencies[name]).toMatch(majors.framework);
    expect(flavorManifest.dependencies[`@astrojs/${name}`]).toMatch(majors.integration);
    expect(flavorManifest.dependencies[`@lucide/${name}`]).toMatch(/^\^1\./);
  });

  it("has a lock that matches its manifest, holds no React and points at the public registry only", () => {
    const lock = JSON.parse(read(join(folder, "package-lock.json"))) as {
      lockfileVersion: number;
      packages: Record<
        string,
        {
          dependencies?: Record<string, string>;
          devDependencies?: Record<string, string>;
          resolved?: string;
        }
      >;
    };
    const root = lock.packages[""]!;
    expect(root.dependencies).toEqual(flavorManifest.dependencies);
    expect(root.devDependencies).toEqual(flavorManifest.devDependencies);
    const installed = Object.keys(lock.packages).filter((name) => name !== "");
    const nameOf = (path: string) => path.replace(/^.*node_modules\//, "");
    expect(installed.map(nameOf).filter((name) => REACT_FAMILY.test(name))).toEqual([]);
    expect(installed.map(nameOf)).toEqual(expect.arrayContaining([...packages]));
    const elsewhere = installed.filter((name) => {
      const resolved = lock.packages[name]!.resolved;
      return resolved !== undefined && !resolved.startsWith("https://registry.npmjs.org/");
    });
    expect(elsewhere).toEqual([]);
  });

  it("holds files of its own framework only: no file of another flavor, no `.tsx`", () => {
    const others = NAMES.filter((other) => other !== name).map((other) => FLAVORS[other].extension);
    const shipped = files(siteOf(name)).filter((file) => !file.endsWith(".DS_Store"));
    expect(shipped.filter((file) => others.some((other) => file.endsWith(other)))).toEqual([]);
    // The `.astro` files of the site that the flavor swaps are in the folder of the components, and nothing else is.
    const swapped = flavor.swapped.map((file) => join(folder, file));
    expect(
      shipped.filter(
        (file) => !file.endsWith(".ts") && !file.endsWith(extension) && !swapped.includes(file),
      ),
    ).toEqual([]);
  });
});

/** The class lists of the React ToneBadge: its quoted strings with a space or a dash, once imports and comments are out. */
const reactToneBadge = read(join(SRC, "presentation", "components", "site", "tone-badge.tsx"));
const reactLists = [
  ...reactToneBadge
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*(import|export)\b.*$/gm, "")
    .matchAll(/"([^"\n]*)"/g),
]
  .map((match) => match[1]!)
  .filter((text) => /[ -]/.test(text));

/** The members of `type Tone = "a" | "b";` in a source. */
const union = (source: string) =>
  [...(/type Tone = ([^;]+);/.exec(source)?.[1] ?? "").matchAll(/"(\w+)"/g)].map((m) => m[1]);
/** The keys of the tables of a tone, in the order of the source: the classes and then the dots. */
const toneKeys = (source: string) =>
  [...source.matchAll(/^\s+(neutral|brand|success|warn):/gm)].map((m) => m[1]);

describe.each(NAMES)("ToneBadge in %s, what every flavor has in common", (name) => {
  const { extension } = FLAVORS[name];
  const component = read(join(siteOf(name), `tone-badge${extension}`));
  const barrel = read(join(siteOf(name), "tone-badge.ts"));

  it("has the class lists of the React component, character for character", () => {
    expect(reactLists.length).toBe(10); // the base, four tones, four dots, and the dot itself
    for (const list of reactLists)
      expect({ list, inFlavor: component.includes(list) }).toEqual({ list, inFlavor: true });
  });

  it("has the four tones of the domain and of the React component", () => {
    const domain = union(read(join(SRC, "domain", "document.ts")));
    expect(domain).toEqual(["neutral", "brand", "success", "warn"]);
    expect(union(component)).toEqual(domain);
    expect(toneKeys(reactToneBadge)).toEqual([...domain, ...domain]);
    expect(toneKeys(component)).toEqual(toneKeys(reactToneBadge));
  });

  it("is reached by `{ ToneBadge }` from a path with no extension, through a `.ts` that re-exports it", () => {
    expect(barrel).toContain(`export { default as ToneBadge } from "./tone-badge${extension}";`);
    expect(barrel).toMatch(/export type \{ Tone \} from "@\/domain";/);
  });

  it("takes `className` as the React component does, so a layout passes it the same way", () => {
    expect(component).toMatch(/\bclassName\?: string;/);
    expect(component).toMatch(/cn\(toneClasses\(\{ tone \}\), className\)/);
  });

  it("chooses its status colors in this file only: the barrel names none", () => {
    expect(barrel).not.toMatch(/\b(text|bg|border)-(success|warn|danger|destructive)\b/);
  });
});

describe("ToneBadge in Vue", () => {
  const vue = read(join(siteOf("vue"), "tone-badge.vue"));

  it("declares its props as `Props` and its slot as `Slots`, which the table of props reads", () => {
    expect(vue).toMatch(/<script setup lang="ts">/);
    expect(vue).toMatch(/interface Props \{/);
    expect(vue).toMatch(/defineProps<Props>\(\)/);
    expect(vue).toMatch(/interface Slots \{/);
    expect(vue).toMatch(/defineSlots<Slots>\(\)/);
  });
});

describe("ToneBadge in Svelte", () => {
  const svelte = read(join(siteOf("svelte"), "tone-badge.svelte"));

  it("is written for Svelte 5: runes and snippets, and none of the Svelte 4 syntax", () => {
    expect(svelte).toMatch(/<script lang="ts">/);
    expect(svelte).toMatch(/\$props\(\)/);
    expect(svelte).toMatch(/\{@render children\(\)\}/);
    expect(svelte).not.toMatch(/\bexport let\b|<slot\b|\$:\s|\$\$props|\$\$restProps/);
  });

  it("declares its props as a typed `Props`, and its text as the `children` snippet, which the table of props reads", () => {
    expect(svelte).toMatch(/interface Props \{/);
    expect(svelte).toMatch(/\}: Props = \$props\(\);/);
    expect(svelte).toMatch(/children: Snippet;/);
    expect(svelte).toMatch(/import type \{ Snippet \} from "svelte";/);
  });

  it("draws no space between the dot and the text: Svelte keeps one as a text node, React has none", () => {
    expect(svelte).toMatch(/\{\/if\}\{@render children\(\)\}<\/span>/);
  });

  it("needs no `svelte.config.js` and no style block of its own", () => {
    expect(svelte).not.toMatch(/<style\b/);
    expect(existsSync(join(folderOf("svelte"), "svelte.config.js"))).toBe(false);
  });
});

/** The class lists of a React file: its quoted strings with a space or a dash, once imports and comments are out. */
function classListsOf(react: string): string[] {
  return [
    ...react
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "")
      .replace(/^\s*(import|export)\b.*$/gm, "")
      .matchAll(/"([^"\n]*)"/g),
  ]
    .map((match) => match[1]!)
    .filter((text) => /[ -]/.test(text));
}

describe("the interactive islands in Vue: CommandBox and SourceToHtmlTabs", () => {
  const site = (name: string) => read(join(SRC, "presentation", "components", "site", name));
  const reactBox = site("command-box.tsx");
  const reactTabs = site("source-to-html-tabs.tsx");
  const vueBox = read(join(VUE_SITE, "command-box.vue"));
  const vueTabs = read(join(VUE_SITE, "source-to-html-tabs.vue"));
  const tabsRules = read(join(VUE_SRC, "presentation", "source-to-html", "tabs.ts"));

  it("has the class lists of the React CommandBox, character for character", () => {
    const lists = classListsOf(reactBox);
    expect(lists.length).toBe(7); // the box, the dollar sign, the command, the button, the two icons and the live region
    for (const list of lists)
      expect({ list, inVue: vueBox.includes(list) }).toEqual({ list, inVue: true });
  });

  it("has the class lists of the React SourceToHtmlTabs, character for character", () => {
    const lists = classListsOf(reactTabs).filter((text) => text.includes(" "));
    expect(lists.length).toBe(9); // the bar, the group, the sample button and its two states, the tablist, the tab and its two states
    for (const list of lists)
      expect({ list, inVue: vueTabs.includes(list) }).toEqual({ list, inVue: true });
  });

  it("keeps the attributes of CommandBox that the browser and assistive technology read", () => {
    for (const attribute of [
      'tabindex="0"',
      'aria-live="polite"',
      'aria-hidden="true"',
      'type="button"',
      ':aria-label="copyLabel(command, label)"',
    ]) {
      expect({ attribute, inVue: vueBox.includes(attribute) }).toEqual({ attribute, inVue: true });
    }
    expect(vueBox).toMatch(/cn\(\s*'flex w-full[^']*',\s*className,?\s*\)/);
  });

  it("imports only the two icons that CommandBox draws, by name, so the island does not carry the set", () => {
    const imports = [...vueBox.matchAll(/import\s+(.+?)\s+from\s+"@lucide\/vue"/g)].map(
      (match) => match[1],
    );
    expect(imports).toEqual(["{ Check, Copy }"]);
  });

  it("keeps the roles and the states of the tabs that the React file has", () => {
    for (const attribute of [
      'role="group"',
      'aria-label="Sample"',
      'role="tablist"',
      'aria-label="View"',
      'role="tab"',
      ":aria-pressed=",
      ":aria-selected=",
      ":aria-controls=",
      "data-st-bar",
      '"[data-source-to-html]"',
    ]) {
      expect({ attribute, inVue: vueTabs.includes(attribute) }).toEqual({ attribute, inVue: true });
      const inReact = reactTabs.includes(attribute.replace(/^:/, "").replace(/="?$/, ""));
      expect({ attribute, inReact }).toEqual({ attribute, inReact: true });
    }
    expect(tabsRules).toContain('"[data-st-panel]"');
    expect(reactTabs).toContain('"[data-st-panel]"');
    expect(vueTabs).toMatch(/:id="`\$\{scope\}-tab-\$\{item\.id\}`"/);
    expect(vueTabs).toMatch(/:aria-controls="`\$\{scope\}-panel-\$\{sample\}-\$\{item\.id\}`"/);
    expect(vueTabs).toMatch(/scope = "source-to-html"/);
  });

  it("are reached by `{ CommandBox }` and `{ SourceToHtmlTabs }` from a path with no extension, through a `.ts` each", () => {
    expect(read(join(VUE_SITE, "command-box.ts"))).toMatch(
      /export \{ default as CommandBox \} from "\.\/command-box\.vue";/,
    );
    expect(read(join(VUE_SITE, "source-to-html-tabs.ts"))).toMatch(
      /export \{ default as SourceToHtmlTabs \} from "\.\/source-to-html-tabs\.vue";/,
    );
  });

  it("declare their props as `Props`, take `className` as the React CommandBox does, and have no slot", () => {
    for (const vue of [vueBox, vueTabs]) {
      expect(vue).toMatch(/<script setup lang="ts">/);
      expect(vue).toMatch(/interface Props \{/);
      expect(vue).toMatch(/defineProps<Props>\(\)/);
      expect(vue).not.toMatch(/defineSlots|<slot/);
    }
    expect(vueBox).toMatch(/\bclassName\?: string;/);
    expect(vueBox).toMatch(/\blabel\?: string;/);
    expect(vueTabs).toMatch(/\blabels: readonly string\[\];/);
  });

  it("are listed in the registry with the helpers they import", () => {
    expect(registry.components["command-box"]!.flavors!.vue!.files).toEqual([
      "src/presentation/components/site/command-box.vue",
      "src/presentation/components/site/command-box.ts",
      "src/presentation/command-box/copy.ts",
    ]);
    expect(registry.components["source-to-html"]!.flavors!.vue!.files).toEqual([
      "src/presentation/components/site/source-to-html-tabs.vue",
      "src/presentation/components/site/source-to-html-tabs.ts",
      "src/presentation/source-to-html/tabs.ts",
    ]);
  });

  it("choose no status color: only ToneBadge and Callout do", () => {
    for (const vue of [vueBox, vueTabs])
      expect(vue).not.toMatch(/\b(text|bg|border)-(success|warn|danger|destructive)\b/);
  });
});

describe("the interactive islands in Svelte: CommandBox and SourceToHtmlTabs", () => {
  const SVELTE_SITE = siteOf("svelte");
  const site = (name: string) => read(join(SRC, "presentation", "components", "site", name));
  const reactBox = site("command-box.tsx");
  const reactTabs = site("source-to-html-tabs.tsx");
  const box = read(join(SVELTE_SITE, "command-box.svelte"));
  const tabs = read(join(SVELTE_SITE, "source-to-html-tabs.svelte"));
  const rules = (...path: string[]) => read(join(srcOf("svelte"), "presentation", ...path));

  it("has the class lists of the React CommandBox, character for character", () => {
    const lists = classListsOf(reactBox);
    expect(lists.length).toBe(7); // the box, the dollar sign, the command, the button, the two icons and the live region
    for (const list of lists)
      expect({ list, inSvelte: box.includes(list) }).toEqual({ list, inSvelte: true });
  });

  it("has the class lists of the React SourceToHtmlTabs, character for character", () => {
    const lists = classListsOf(reactTabs).filter((text) => text.includes(" "));
    expect(lists.length).toBe(9); // the bar, the group, the sample button and its two states, the tablist, the tab and its two states
    for (const list of lists)
      expect({ list, inSvelte: tabs.includes(list) }).toEqual({ list, inSvelte: true });
  });

  it("keeps the attributes of CommandBox that the browser and assistive technology read", () => {
    for (const attribute of [
      'tabindex="0"',
      'aria-live="polite"',
      'aria-hidden="true"',
      'type="button"',
      "aria-label={copyLabel(command, label)}",
      "onclick={copy}",
    ]) {
      expect({ attribute, inSvelte: box.includes(attribute) }).toEqual({
        attribute,
        inSvelte: true,
      });
    }
    expect(box).toMatch(/cn\(\s*"flex w-full[^"]*",\s*className,?\s*\)/);
  });

  it("imports only the two icons that CommandBox draws, by name, so the island does not carry the set", () => {
    const imports = [...box.matchAll(/import\s+(.+?)\s+from\s+"@lucide\/svelte"/g)].map(
      (match) => match[1],
    );
    expect(imports).toEqual(["{ Check, Copy }"]);
  });

  it("clears the timer of Copied when a copy starts again and when the component is removed", () => {
    expect(box).toMatch(/\$effect\(\(\) => \(\) => clearTimeout\(timer\)\);/);
    expect(box).toMatch(
      /clearTimeout\(timer\);\s*timer = setTimeout\(\(\) => \(copied = false\), COPIED_MS\);/,
    );
  });

  it("draws no space between the icon and the live region: Svelte keeps one as a text node, React has none", () => {
    expect(box).toMatch(/\{\/if\}<span class="sr-only" aria-live="polite">/);
  });

  it("keeps the roles and the states of the tabs that the React file has", () => {
    for (const attribute of [
      'role="group"',
      'aria-label="Sample"',
      'role="tablist"',
      'aria-label="View"',
      'role="tab"',
      "aria-pressed={",
      "aria-selected={",
      "aria-controls={",
      "data-st-bar",
      '"[data-source-to-html]"',
    ]) {
      expect({ attribute, inSvelte: tabs.includes(attribute) }).toEqual({
        attribute,
        inSvelte: true,
      });
      const inReact = reactTabs.includes(attribute.replace(/=\{$/, "").replace(/="?$/, ""));
      expect({ attribute, inReact }).toEqual({ attribute, inReact: true });
    }
    expect(rules("source-to-html", "tabs.ts")).toContain('"[data-st-panel]"');
    expect(reactTabs).toContain('"[data-st-panel]"');
    expect(tabs).toContain("id={`${scope}-tab-${item.id}`}");
    expect(tabs).toContain("aria-controls={`${scope}-panel-${sample}-${item.id}`}");
    expect(tabs).toMatch(/scope = "source-to-html"/);
  });

  it("is written for Svelte 5: runes, bound elements and event attributes, and none of the Svelte 4 syntax", () => {
    for (const svelte of [box, tabs]) {
      expect(svelte).toMatch(/<script lang="ts">/);
      expect(svelte).toMatch(/\$props\(\)/);
      expect(svelte).toMatch(/\$state/);
      expect(svelte).toMatch(/\$effect/);
      expect(svelte).not.toMatch(
        /\bexport let\b|<slot\b|\$:\s|\$\$props|\$\$restProps|on:\w+=|createEventDispatcher|<style\b/,
      );
    }
  });

  it("are reached by `{ CommandBox }` and `{ SourceToHtmlTabs }` from a path with no extension, through a `.ts` each", () => {
    expect(read(join(SVELTE_SITE, "command-box.ts"))).toMatch(
      /export \{ default as CommandBox \} from "\.\/command-box\.svelte";/,
    );
    expect(read(join(SVELTE_SITE, "source-to-html-tabs.ts"))).toMatch(
      /export \{ default as SourceToHtmlTabs \} from "\.\/source-to-html-tabs\.svelte";/,
    );
  });

  it("declare their props as a typed `Props`, take `className` as the React CommandBox does, and have no snippet", () => {
    for (const svelte of [box, tabs]) {
      expect(svelte).toMatch(/interface Props \{/);
      expect(svelte).toMatch(/\}: Props = \$props\(\);/);
      expect(svelte).not.toMatch(/Snippet|\{@render/);
    }
    expect(box).toMatch(/\bclassName\?: string;/);
    expect(box).toMatch(/\blabel\?: string;/);
    expect(tabs).toMatch(/\blabels: readonly string\[\];/);
  });

  it("has the same two rule files as the Vue flavor: a flavor installs without the files of another", () => {
    for (const path of [
      ["command-box", "copy.ts"],
      ["source-to-html", "tabs.ts"],
    ] as const) {
      expect(rules(...path)).toBe(read(join(srcOf("vue"), "presentation", ...path)));
    }
  });

  it("are listed in the registry with the helpers they import", () => {
    expect(registry.components["command-box"]!.flavors!.svelte!.files).toEqual([
      "src/presentation/components/site/command-box.svelte",
      "src/presentation/components/site/command-box.ts",
      "src/presentation/command-box/copy.ts",
    ]);
    expect(registry.components["source-to-html"]!.flavors!.svelte!.files).toEqual([
      "src/presentation/components/site/source-to-html-tabs.svelte",
      "src/presentation/components/site/source-to-html-tabs.ts",
      "src/presentation/source-to-html/tabs.ts",
    ]);
  });

  it("choose no status color: only ToneBadge and Callout do", () => {
    for (const svelte of [box, tabs])
      expect(svelte).not.toMatch(/\b(text|bg|border)-(success|warn|danger|destructive)\b/);
  });
});

describe("Batch A in Vue: Icon, SectionHeader, StatRow, PageInfo, FlowDiagram, CommandTable and ReferenceTable", () => {
  const BATCH = [
    "icon",
    "section-header",
    "stat-row",
    "page-info",
    "flow-diagram",
    "command-table",
    "reference-table",
  ] as const;
  const REACT_SITE = join(SRC, "presentation", "components", "site");
  const pascal = (name: string) =>
    name.replace(/(^|-)([a-z0-9])/g, (_, __, char: string) => char.toUpperCase());
  const reactOf = (name: string) => read(join(REACT_SITE, `${name}.tsx`));
  const vueOf = (name: string) => read(join(VUE_SITE, `${name}.vue`));
  const barrelOf = (name: string) => read(join(VUE_SITE, `${name}.ts`));

  /** The class lists of the React file: its quoted strings with a space or a dash, once imports and comments are out. */
  const classListsOf = (source: string) =>
    [
      ...source
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*(import|export)\b.*$/gm, "")
        .matchAll(/"([^"\n]*)"/g),
    ]
      .map((match) => match[1]!)
      .filter((text) => /[ -]/.test(text));

  /** What a React file exports besides the component, and what the plain script of the `.vue` file exports. */
  const reactExports = (name: string) =>
    [...reactOf(name).matchAll(/^export (?:interface|const|type) (\w+)/gm)]
      .map((m) => m[1]!)
      // `IconProps` extends `LucideProps`, and nothing imports it: in Vue the props are those of the component.
      .filter((exported) => exported !== "IconProps");
  const vueExports = (name: string) => {
    const plain = [...vueOf(name).matchAll(/<script lang="ts">([\s\S]*?)<\/script>/g)]
      .map((m) => m[1])
      .join("\n");
    return [...plain.matchAll(/^export (?:interface|const|type) (\w+)/gm)].map((m) => m[1]!);
  };

  const props = JSON.parse(read(join(SRC, "examples", "props.json"))) as Record<string, Table[]>;
  const propsVue = JSON.parse(read(join(SRC, "examples", "props.vue.json"))) as Record<
    string,
    Table[]
  >;
  interface Row {
    name: string;
    type: string;
    text: string;
    default?: string;
    allowed?: string;
  }
  interface Table {
    label: string;
    rows: Row[];
  }

  it("has every component of the batch in the registry with a Vue entry, a `.vue` file and the `.ts` that names it", () => {
    for (const name of BATCH) {
      expect(registry.components[name]!.flavors?.vue?.files).toEqual([
        `src/presentation/components/site/${name}.vue`,
        `src/presentation/components/site/${name}.ts`,
      ]);
      expect(existsSync(join(VUE_SITE, `${name}.vue`))).toBe(true);
      expect(barrelOf(name)).toContain(`export { default as ${pascal(name)}`);
    }
  });

  it("keeps the domain in the domain: the registry lists no domain file for a flavor, and Icon imports the brands from there", () => {
    for (const name of BATCH) {
      expect(
        registry.components[name]!.flavors!.vue!.files.filter((file) => !file.includes("/site/")),
      ).toEqual([]);
    }
    expect(vueOf("icon")).toMatch(/from "@\/domain\/brands";/);
    expect(read(join(VUE_SITE, "icon.vue"))).not.toMatch(/function parseIconName|const BRANDS/);
  });

  it("has no `client:` directive to ask for: none of them is an island, and no `.astro` file of the kit hydrates one", () => {
    const pages = files(join(SRC, "pages")).concat(files(join(SRC, "presentation", "layouts")));
    for (const file of pages.filter((path) => path.endsWith(".astro"))) {
      const source = read(file);
      for (const name of BATCH) {
        expect({
          file: relative(ROOT, file),
          hydrated: new RegExp(`<${pascal(name)}\\b[^>]*client:`).test(source),
        }).toEqual({ file: relative(ROOT, file), hydrated: false });
      }
    }
  });

  for (const name of BATCH.filter((entry) => entry !== "icon")) {
    describe(pascal(name), () => {
      it("has the class lists of the React component, character for character", () => {
        const lists = classListsOf(reactOf(name));
        expect(lists.length).toBeGreaterThanOrEqual(4);
        for (const list of lists)
          expect({ list, inVue: vueOf(name).includes(list) }).toEqual({ list, inVue: true });
      });
    });
  }

  for (const name of BATCH) {
    describe(`${pascal(name)}, its file and its names`, () => {
      const vue = vueOf(name);

      it("declares its props as `Props`, which the table of props reads, and reads them without a defineComponent", () => {
        expect(vue).toMatch(/<script setup lang="ts">/);
        expect(vue).toMatch(/interface Props \{/);
        expect(vue).toMatch(/defineProps<Props>\(\)/);
      });

      it("exports what the React file exports besides the component, from a plain script, and the `.ts` re-exports it", () => {
        const names = reactExports(name);
        expect(vueExports(name)).toEqual(names);
        const barrel = barrelOf(name);
        for (const exported of names) {
          const isType = new RegExp(`^export (interface|type) ${exported}\\b`, "m").test(
            reactOf(name),
          );
          expect({
            exported,
            reexported: new RegExp(
              isType
                ? `export type \\{[^}]*\\b${exported}\\b[^}]*\\}`
                : `export \\{[^}]*\\b${exported}\\b[^}]*\\}`,
            ).test(barrel),
          }).toEqual({ exported, reexported: true });
        }
      });

      it("has the props of the React component in its table, with the same description, default and values", () => {
        const react = props[name]!;
        const vueTables = propsVue[name]!;
        expect(vueTables.length).toBe(react.length);
        react.forEach((table, index) => {
          const other = vueTables[index]!;
          expect(other.label).toBe(table.label);
          const byName = new Map(other.rows.map((row) => [row.name, row]));
          for (const row of table.rows) {
            // `children` of React is the default slot of Vue.
            const twin = byName.get(row.name === "children" ? "default" : row.name);
            expect({ name: row.name, found: Boolean(twin) }).toEqual({
              name: row.name,
              found: true,
            });
            expect(twin!.text).toBe(row.text);
            expect(twin!.default).toBe(row.default);
            expect(twin!.allowed).toBe(row.allowed);
            // The type of `lede` is `ReactNode` in React and a string in Vue: an `.astro` file can pass only a string.
            // `children` is a slot in Vue, so its type is `slot`.
            const differs = name === "section-header" && ["lede", "children"].includes(row.name);
            if (!differs) {
              expect({ name: row.name, type: twin!.type }).toEqual({
                name: row.name,
                type: row.type,
              });
            }
          }
        });
      });
    });
  }

  describe("Icon", () => {
    const vue = vueOf("icon");
    const react = reactOf("icon");

    it("turns a name into a lucide icon the way the React component does, with a circle for a name that is none", () => {
      const pascalCase = (source: string) =>
        /replace\((\/\(\^\|-\)\(\[a-z0-9\]\)\/g)/.exec(source)?.[1];
      expect(pascalCase(react)).toBe("/(^|-)([a-z0-9])/g");
      expect(pascalCase(vue)).toBe(pascalCase(react));
      expect(react).toContain("icons[toPascal(name) as keyof typeof icons] ?? Circle");
      expect(vue).toContain("icons[toPascal(name) as keyof typeof icons] ?? Circle");
    });

    it("draws a brand logo as the React component does: an inline SVG filled with `currentColor`, with a title for a label", () => {
      for (const text of [
        'xmlns="http://www.w3.org/2000/svg"',
        'focusable="false"',
        "currentColor",
        "<title",
      ]) {
        expect({ text, react: react.includes(text) }).toEqual({ text, react: true });
        expect({ text, vue: vue.includes(text) }).toEqual({ text, vue: true });
      }
      expect(vue).toMatch(/\{ role: "img", "aria-label": label \}/);
      expect(vue).toMatch(/\{ "aria-hidden": "true" \}/);
      expect(vue).toMatch(/:fill-rule="path\.fillRule"/);
    });

    it("takes the props that React takes from `LucideProps`, which it declares itself, and `className`", () => {
      const names = (propsVue["icon"]![0]!.rows as Row[]).map((row) => row.name);
      expect(names).toEqual([
        "name",
        "label",
        "brands",
        "size",
        "color",
        "strokeWidth",
        "absoluteStrokeWidth",
        "className",
      ]);
      expect(vue).toMatch(/size = 24,/);
      expect(vue).toMatch(/:class="className"/);
    });

    it("imports the whole icon set from `@lucide/vue` only, which stays on the server because no page hydrates it", () => {
      expect(vue).toMatch(/import \{ Circle, icons \} from "@lucide\/vue";/);
      expect(vue).not.toMatch(/lucide-react|DynamicIcon/);
      expect(vue).not.toMatch(/client:|onMounted|window\.|document\./);
    });
  });

  describe("SectionHeader", () => {
    const vue = vueOf("section-header");

    it("takes `as` for the heading, `className` for the wrapper, and the action as its default slot", () => {
      expect(vue).toMatch(/as\?: "h1" \| "h2";/);
      expect(vue).toMatch(/const \{ as: heading = "h2",/);
      expect(vue).toMatch(/<component\s+:is="heading"/);
      expect(vue).toMatch(
        /cn\('mb-10 flex flex-wrap items-end justify-between gap-6', className\)/,
      );
      expect(vue).toMatch(/interface Slots \{\s+\/\*\*[\s\S]*?\*\/\s+default\?\(\): unknown;/);
      expect(vue).toMatch(/defineSlots<Slots>\(\)/);
      expect(vue).toMatch(/<slot \/>/);
    });

    it("takes the lede as text: an `.astro` file passes a string to a prop, never an element", () => {
      expect(vue).toMatch(/lede\?: string;/);
      expect(reactOf("section-header")).toMatch(/lede\?: React\.ReactNode;/);
    });
  });

  describe("StatRow", () => {
    const vue = vueOf("stat-row");
    const react = reactOf("stat-row");

    it("limits the count the way the React component does: the same limits, the same tracks and the same error", () => {
      const limits = (source: string) =>
        /STAT_LIMITS = (\{ min: \d, max: \d \} as const)/.exec(source)?.[1];
      expect(limits(vue)).toBe("{ min: 2, max: 5 } as const");
      expect(limits(vue)).toBe(limits(react));
      const tracks = (source: string) =>
        [...source.matchAll(/^\s+(\d): "([^"]+)",$/gm)].map((m) => `${m[1]}=${m[2]}`);
      expect(tracks(react)).toHaveLength(4);
      expect(tracks(vue)).toEqual(tracks(react));
      const message =
        "`StatRow takes ${STAT_LIMITS.min} to ${STAT_LIMITS.max} stats, got ${stats.length}.`";
      expect(react).toContain(message);
      expect(vue).toContain(message);
      expect(vue).toMatch(/if \(!tracks\) \{\s+throw new Error\(/);
    });

    it("is a description list: the label is the term, the value its description, and the note a second description", () => {
      expect(vue).toMatch(/<dl\b/);
      expect(vue).toMatch(/<dt\b/);
      expect(vue.match(/<dd\b/g)).toHaveLength(2);
      expect(vue).toMatch(/<dd v-if="stat\.note"/);
    });
  });

  describe("PageInfo", () => {
    const vue = vueOf("page-info");

    it("leaves the whole line out when it has neither part, and each part when it is not given", () => {
      expect(vue).toMatch(/v-if="editUrl \|\| updated"/);
      expect(vue).toMatch(/<a\s+v-if="editUrl"/);
      expect(vue).toMatch(/<span v-else \/>/);
      expect(vue).toMatch(/<p v-if="updated"/);
      expect(vue).toMatch(/<time :datetime="updated\.datetime">/);
    });

    it("draws the pencil of lucide as a decoration, with the text the React component has", () => {
      expect(vue).toMatch(/import \{ Pencil \} from "@lucide\/vue";/);
      expect(vue).toMatch(/<Pencil class="size-3\.5" aria-hidden="true" \/>/);
      expect(vue).toContain("Edit this page");
      expect(vue).toContain("Last updated");
    });
  });

  describe("ReferenceTable", () => {
    const vue = vueOf("reference-table");
    const react = reactOf("reference-table");

    it("has the five headings, in the same order, and a dash for a gap", () => {
      const headings = '["Key", "Type", "Default", "Allowed values", "Description"]';
      expect(react).toContain(headings);
      expect(vue).toContain(headings);
      expect(vue.match(/\?\? "-"/g)).toHaveLength(2);
    });

    it("is a scrollable region that a keyboard reaches, with `tabindex` in the HTML and a name", () => {
      expect(vue).toMatch(/role="region"/);
      expect(vue).toMatch(/:aria-label="label"/);
      expect(vue).toMatch(/tabindex="0"/);
      expect(vue).toMatch(/<caption class="sr-only">\s*\{\{\s*label\s*\}\}/);
      expect(vue).toMatch(/<th scope="row"/);
      expect(vue).toMatch(/scope="col"/);
    });
  });

  describe("FlowDiagram and CommandTable", () => {
    it("draw a connector between two steps, and only between two: not after the last one", () => {
      expect(vueOf("flow-diagram")).toMatch(/v-if="index < steps\.length - 1"/);
      expect(vueOf("flow-diagram")).toMatch(/aria-hidden="true"/);
    });

    it("show the detail, the command and the note only when they are given", () => {
      expect(vueOf("flow-diagram")).toMatch(/v-if="step\.detail"/);
      expect(vueOf("flow-diagram")).toMatch(/v-if="step\.command"/);
      expect(vueOf("command-table")).toMatch(/v-if="row\.note"/);
    });
  });
});

describe("Batch B in Vue: FeatureGrid, ItemCard, Callout, Breadcrumbs, SideCard, SiteFooter, and the button and breadcrumb primitives", () => {
  const BATCH = [
    "feature-grid",
    "item-card",
    "callout",
    "breadcrumbs",
    "side-card",
    "site-footer",
  ] as const;
  const REACT_SITE = join(SRC, "presentation", "components", "site");
  const REACT_UI = join(SRC, "presentation", "components", "ui");
  const VUE_UI = join(VUE_SRC, "presentation", "components", "ui");
  const BREADCRUMB_PARTS = [
    "breadcrumb",
    "breadcrumb-list",
    "breadcrumb-item",
    "breadcrumb-link",
    "breadcrumb-page",
    "breadcrumb-separator",
    "breadcrumb-ellipsis",
  ];
  const pascal = (name: string) =>
    name.replace(/(^|-)([a-z0-9])/g, (_, __, char: string) => char.toUpperCase());
  const reactOf = (name: string) => read(join(REACT_SITE, `${name}.tsx`));
  const vueOf = (name: string) => read(join(VUE_SITE, `${name}.vue`));
  const barrelOf = (name: string) => read(join(VUE_SITE, `${name}.ts`));
  /** Every Vue file that makes up a React file: `ItemCard` and `CardGrid` share `item-card.tsx`. */
  const vueFilesOf = (name: string) =>
    name === "item-card" ? ["item-card", "card-grid"].map(vueOf) : [vueOf(name)];

  const listsOf = (source: string) =>
    [
      ...source
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "")
        .replace(/^\s*(import|export)\b.*$/gm, "")
        .matchAll(/"([^"\n]*)"/g),
    ]
      .map((match) => match[1]!)
      .filter((text) => /[ -]/.test(text));

  /** What the plain `<script lang="ts">` block of a `.vue` file defines, run: its exported values. */
  const plainScriptOf = (source: string) => {
    const block = /<script lang="ts">([\s\S]*?)<\/script>/.exec(source)![1]!;
    const { outputText } = ts.transpileModule(block, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    const exports: Record<string, unknown> = {};
    new Function("exports", outputText)(exports);
    return exports;
  };

  const props = JSON.parse(read(join(SRC, "examples", "props.json"))) as Record<string, Table[]>;
  const propsVue = JSON.parse(read(join(SRC, "examples", "props.vue.json"))) as Record<
    string,
    Table[]
  >;
  interface Row {
    name: string;
    type: string;
    text: string;
    default?: string;
    allowed?: string;
  }
  interface Table {
    label: string;
    rows: Row[];
  }

  it("has a Vue entry in the registry for each component and primitive, with the files that make it", () => {
    for (const name of BATCH) {
      const files = registry.components[name]!.flavors!.vue!.files;
      expect(files.length).toBeGreaterThanOrEqual(2);
      expect(files).toContain(`src/presentation/components/site/${name}.vue`);
      expect(files).toContain(`src/presentation/components/site/${name}.ts`);
      expect(barrelOf(name)).toContain(`export { default as ${pascal(name)}`);
    }
    expect(registry.components["item-card"]!.flavors!.vue!.files).toEqual([
      "src/presentation/components/site/item-card.vue",
      "src/presentation/components/site/card-grid.vue",
      "src/presentation/components/site/item-card.ts",
    ]);
    expect(registry.components["button"]!.flavors!.vue!.files).toEqual([
      "src/presentation/components/ui/button.vue",
      "src/presentation/components/ui/button.ts",
    ]);
    expect(registry.components["breadcrumb"]!.flavors!.vue!.files).toEqual([
      ...BREADCRUMB_PARTS.map((part) => `src/presentation/components/ui/${part}.vue`),
      "src/presentation/components/ui/breadcrumb.ts",
    ]);
  });

  it("is the whole flavor: every component of the site that has a `.tsx` file has a Vue entry too, but the six primitives no page imports", () => {
    const missing = Object.entries(registry.components)
      .filter(([, entry]) => entry.files.some((file) => file.endsWith(".tsx")))
      .filter(([, entry]) => !entry.flavors?.vue)
      .map(([name]) => name)
      .sort();
    expect(missing).toEqual(["badge", "card", "separator", "sheet", "tabs", "tooltip"]);
  });

  it("keeps the domain in the domain: no flavor file defines a type or a rule that the domain has", () => {
    expect(vueOf("item-card")).toMatch(/import type \{ Tone \} from "@\/domain";/);
    expect(vueOf("feature-grid")).toMatch(/from "@\/domain\/brands";/);
    expect(vueOf("site-footer")).toMatch(/from "@\/domain\/brands";/);
  });

  for (const name of BATCH) {
    describe(`${pascal(name)}, its file and its names`, () => {
      it("has the class lists of the React component, character for character", () => {
        const lists = listsOf(reactOf(name));
        // `Breadcrumbs` has one class list of its own: the rest is in the primitive.
        expect(lists.length).toBeGreaterThanOrEqual(name === "breadcrumbs" ? 1 : 3);
        const vue = vueFilesOf(name).join("\n");
        for (const list of lists)
          expect({ list, inVue: vue.includes(list) }).toEqual({ list, inVue: true });
      });

      it("declares its props as `Props`, which the table of props reads", () => {
        for (const vue of vueFilesOf(name)) {
          expect(vue).toMatch(/<script setup lang="ts">/);
          expect(vue).toMatch(/interface Props \{|interface Props extends /);
          expect(vue).toMatch(/defineProps<Props>\(\)/);
        }
      });

      it("re-exports from its `.ts` everything that the React file exports", () => {
        const barrel = barrelOf(name);
        const names = [
          ...reactOf(name).matchAll(/^export (?:function|interface|const|type) (\w+)/gm),
        ].map((m) => m[1]!);
        expect(names.length).toBeGreaterThan(0);
        for (const exported of names)
          expect({ exported, reexported: new RegExp(`\\b${exported}\\b`).test(barrel) }).toEqual({
            exported,
            reexported: true,
          });
        expect(barrel).not.toMatch(/\b(text|bg|border)-(success|warn|danger|destructive)\b/);
      });

      it("has the props of the React component in its table, with the same description, default and values", () => {
        const react = props[name]!;
        const vueTables = propsVue[name]!;
        expect(vueTables.length).toBe(react.length);
        react.forEach((table, index) => {
          const other = vueTables[index]!;
          expect(other.label).toBe(table.label);
          const byName = new Map(other.rows.map((row) => [row.name, row]));
          for (const row of table.rows) {
            // `children` of React is the default slot of Vue.
            const twin = byName.get(row.name === "children" ? "default" : row.name);
            expect({ name: row.name, found: Boolean(twin) }).toEqual({
              name: row.name,
              found: true,
            });
            expect(twin!.text).toBe(row.text);
            expect(twin!.default).toBe(row.default);
            expect(twin!.allowed).toBe(row.allowed);
            if (row.name !== "children") {
              expect({ name: row.name, type: twin!.type }).toEqual({
                name: row.name,
                type: row.type,
              });
            }
          }
        });
      });
    });
  }

  it("has no `client:` directive to ask for: none of them is an island, and no `.astro` file of the kit hydrates one", () => {
    const pages = files(join(SRC, "pages")).concat(files(join(SRC, "presentation", "layouts")));
    for (const file of pages.filter((path) => path.endsWith(".astro"))) {
      const source = read(file);
      for (const name of [...BATCH.map(pascal), "CardGrid", "Button"]) {
        expect({
          file: relative(ROOT, file),
          hydrated: new RegExp(`<${name}\\b[^>]*client:`).test(source),
        }).toEqual({ file: relative(ROOT, file), hydrated: false });
      }
    }
  });

  describe("ItemCard and CardGrid", () => {
    it("takes `className` and puts it last, and the whole card is the link", () => {
      const vue = vueOf("item-card");
      // As in React, the classes of the card are built once, with `className` last, and each branch adds its layout.
      expect(vue).toMatch(/cn\(\s*"group rounded-lg[^"]*",\s*className,?\s*\)/);
      expect(vue).toMatch(
        /<a\s+v-if="icon"\s+:href="href"\s+:class="cn\('flex h-full items-start gap-4', cardClass\(\)\)"/,
      );
      expect(vue).toMatch(
        /<a\s+v-else\s+:href="href"\s+:class="cn\('flex h-full flex-col', cardClass\(\)\)"/,
      );
      expect(vue).toMatch(/\bclassName\?: string;/);
      expect(read(join(VUE_SITE, "card-grid.vue"))).toMatch(
        /cn\(\s*'grid grid-cols-1 gap-4',\s*tiles \? 'md:grid-cols-2 2xl:grid-cols-3' : 'md:grid-cols-2 lg:grid-cols-3',\s*className,?\s*\)/,
      );
    });

    it("lets any other attribute of a link, such as `data-filter-item`, fall to the anchor", () => {
      const vue = vueOf("item-card");
      expect(vue).toMatch(
        /interface Props extends \/\* @vue-ignore \*\/ Omit<AnchorHTMLAttributes, "title"> \{/,
      );
      expect(vue).not.toMatch(/inheritAttrs\s*[:=]\s*false/);
    });

    it("draws the badge with ToneBadge only when it has text, the paragraph only when it has a description", () => {
      const vue = vueOf("item-card");
      expect(vue).toMatch(/import ToneBadge from "\.\/tone-badge\.vue";/);
      expect(vue).toMatch(/<div v-if="badge" class="mb-4">/);
      expect(vue).toMatch(/<ToneBadge :tone="tone" dot>/);
      expect(vue).toMatch(/<p v-if="description"/);
      expect(vue).toMatch(/aria-hidden="true"/);
    });

    it("names both components from the one path that the layouts import", () => {
      const barrel = barrelOf("item-card");
      expect(barrel).toMatch(/export \{ default as ItemCard \} from "\.\/item-card\.vue";/);
      expect(barrel).toMatch(/export \{ default as CardGrid \} from "\.\/card-grid\.vue";/);
    });
  });

  describe("Callout", () => {
    const vue = vueOf("callout");
    const react = reactOf("callout");

    it("has the five kinds, in the same order, with the same label, tone and edge", () => {
      const kinds = (source: string) =>
        [
          ...source
            .replace(/\s+/g, " ")
            .matchAll(
              /(note|tip|important|warning|caution): \{ icon: (\w+), label: "(\w+)", tone: "([\w-]+)", edge: "([\w-]+)"/g,
            ),
        ].map((m) => m.slice(1).join("|"));
      expect(kinds(react)).toHaveLength(5);
      expect(kinds(vue)).toEqual(kinds(react));
    });

    it("chooses its status colors in this file, where the rule test reads them", () => {
      expect(vue).toMatch(/text-success/);
      expect(vue).toMatch(/text-warn/);
      expect(vue).toMatch(/text-destructive/);
      expect(barrelOf("callout")).not.toMatch(
        /\b(text|bg|border)-(success|warn|danger|destructive)\b/,
      );
    });

    it("is a note and not an alert, with `data-callout`, and says its title or the name of the kind", () => {
      expect(vue).toMatch(/role="note"/);
      expect(vue).toMatch(/:data-callout="kind"/);
      expect(vue).not.toMatch(/role="alert"/);
      expect(vue).toMatch(/title \?\? kinds\[kind\]\.label/);
      expect(vue).toMatch(/aria-hidden="true"/);
    });
  });

  describe("Breadcrumbs and the breadcrumb primitive", () => {
    const vue = vueOf("breadcrumbs");

    it("draws a separator between two items and not after the last, and a link only for an item with an `href`", () => {
      expect(vue).toMatch(/<BreadcrumbSeparator v-if="index < items\.length - 1" \/>/);
      expect(vue).toMatch(/<BreadcrumbLink\s+v-if="item\.href"/);
      expect(vue).toMatch(/<BreadcrumbPage v-else>/);
      expect(vue).toContain("inline-flex min-h-11 items-center md:min-h-6");
    });

    it("imports the primitive from the path of the React file, and no React", () => {
      expect(vue).toMatch(/from "@\/presentation\/components\/ui\/breadcrumb";/);
      expect(vue).not.toMatch(/from "react"|radix-ui/);
    });

    it("has the seven parts of the React file, each with its `data-slot`, its classes and its roles", () => {
      const react = read(join(REACT_UI, "breadcrumb.tsx"));
      const parts = BREADCRUMB_PARTS.map((part) => read(join(VUE_UI, `${part}.vue`)));
      const slots = (source: string) =>
        [...source.matchAll(/data-slot="([\w-]+)"/g)].map((m) => m[1]);
      expect(slots(react)).toEqual(BREADCRUMB_PARTS);
      expect(parts.flatMap(slots)).toEqual(BREADCRUMB_PARTS);
      for (const list of listsOf(react).filter((text) => text !== "breadcrumb")) {
        expect({ list, inVue: parts.some((part) => part.includes(list)) }).toEqual({
          list,
          inVue: true,
        });
      }
      for (const attribute of [
        'aria-label="breadcrumb"',
        'role="presentation"',
        'role="link"',
        'aria-disabled="true"',
        'aria-current="page"',
      ]) {
        expect({ attribute, inVue: parts.some((part) => part.includes(attribute)) }).toEqual({
          attribute,
          inVue: true,
        });
      }
      const barrel = read(join(VUE_UI, "breadcrumb.ts"));
      for (const part of ["Breadcrumb", ...BREADCRUMB_PARTS.slice(1).map(pascal)]) {
        expect(barrel).toMatch(new RegExp(`export \\{ default as ${part} \\}`));
        expect(react).toMatch(new RegExp(`\\b${part}\\b`));
      }
    });

    it("leaves `asChild` out, because no file of the site passes it and a Radix slot does not take an Astro child", () => {
      const sources = [...BREADCRUMB_PARTS, "button"].map((part) =>
        read(join(VUE_UI, `${part}.vue`)),
      );
      for (const source of sources) {
        // The comments say why the prop is left out, so they are not part of what is checked.
        expect(source.replace(/^\s*\/\/.*$/gm, "")).not.toMatch(/asChild|Slot\b|radix/);
      }
      const used = files(join(SRC, "presentation"))
        .concat(files(join(SRC, "pages")))
        .filter((file) => /\.(astro|tsx)$/.test(file) && !file.includes("/ui/"))
        .filter((file) => /\basChild\b/.test(read(file)));
      expect(used.map((file) => relative(ROOT, file))).toEqual([]);
      for (const table of [...propsVue["breadcrumbs"]!, ...propsVue["button"]!])
        expect(table.rows.map((row) => row.name)).not.toContain("asChild");
    });
  });

  describe("Button", () => {
    const vue = read(join(VUE_UI, "button.vue"));
    const barrel = read(join(VUE_UI, "button.ts"));

    it("uses `buttonVariants` of the file with no React in it, and sets the three `data-` attributes of the React button", () => {
      expect(vue).toMatch(
        /import \{ buttonVariants \} from "@\/presentation\/components\/ui\/button-variants";/,
      );
      expect(vue).toMatch(/cn\(buttonVariants\(\{ variant, size, className \}\)\)/);
      expect(vue).toMatch(/data-slot="button"/);
      expect(vue).toMatch(/:data-variant="variant"/);
      expect(vue).toMatch(/:data-size="size"/);
      expect(vue).not.toMatch(/from "react"|radix-ui|class-variance-authority/);
    });

    it("has the same defaults as the React button, and takes the attributes of a `<button>` without declaring them", () => {
      const react = read(join(REACT_UI, "button.tsx"));
      expect(react).toMatch(/variant = "default",\s+size = "default"/);
      expect(vue).toMatch(
        /const \{ variant = "default", size = "default", className \} = defineProps<Props>\(\)/,
      );
      expect(vue).toMatch(/interface Props extends \/\* @vue-ignore \*\/ ButtonHTMLAttributes \{/);
      expect(vue).not.toMatch(/inheritAttrs\s*[:=]\s*false/);
    });

    it("is reached by `{ Button, buttonVariants }` from a path with no extension, through a `.ts`", () => {
      expect(barrel).toMatch(/export \{ default as Button \} from "\.\/button\.vue";/);
      expect(barrel).toMatch(/export \{ buttonVariants \} from "\.\/button-variants";/);
    });
  });

  describe("SideCard", () => {
    const vue = vueOf("side-card");
    const plain = plainScriptOf(vue) as {
      SIDE_CARD_VISIBLE_ROWS: number;
      sideCardHasMore: (card: { rows: unknown[]; links: unknown[]; tags: string[] }) => boolean;
    };
    const rows = (count: number) =>
      Array.from({ length: count }, (_, i) => ({ label: `L${i}`, value: `V${i}` }));

    it("shows three rows on a phone, as the React card does, and has something to expand only past them", () => {
      expect(plain.SIDE_CARD_VISIBLE_ROWS).toBe(3);
      expect(plain.sideCardHasMore({ rows: rows(3), links: [], tags: [] })).toBe(false);
      expect(plain.sideCardHasMore({ rows: rows(3), links: [], tags: ["a"] })).toBe(true);
      expect(plain.sideCardHasMore({ rows: rows(3), links: [{}], tags: [] })).toBe(true);
      expect(plain.sideCardHasMore({ rows: rows(4), links: [], tags: [] })).toBe(true);
    });

    it("marks what a phone hides, and gives the button the attributes that the page script and the style read", () => {
      expect(vue).toMatch(/data-side-card="true"/);
      expect(vue).toMatch(/:data-extra="index >= SIDE_CARD_VISIBLE_ROWS \? '' : undefined"/);
      expect(vue).toMatch(/data-side-card-toggle="true"/);
      expect(vue).toMatch(/\bhidden\b/);
      expect(vue).toMatch(/aria-expanded="false"/);
      expect(vue).toMatch(/type="button"/);
      expect(vue).toContain("min-h-11");
      expect(vue).toMatch(/<dl v-if="rows\.length > 0"/);
    });

    it("has no script of its own: the script of the page, which does not change, runs it", () => {
      expect(vue).not.toMatch(/onMounted|document\.|window\./);
      expect(vue).toContain("presentation/side-card/side-card.ts");
    });
  });

  describe("SiteFooter", () => {
    const vue = vueOf("site-footer");

    it("gives the grid one explicit track for the brand and one for each column, at least one", () => {
      const formula = "`minmax(0,2fr) repeat(${Math.max(columns.length, 1)}, minmax(0,1fr))`";
      expect(reactOf("site-footer")).toContain(formula);
      expect(vue).toContain(formula);
    });

    it("opens an external link in a new tab with `noopener noreferrer`, and only an external one", () => {
      expect(vue).toMatch(/:target="link\.external \? '_blank' : undefined"/);
      expect(vue).toMatch(/:rel="link\.external \? 'noopener noreferrer' : undefined"/);
      expect(vue).toMatch(/<ArrowUpRight v-if="link\.external"/);
    });

    it("draws an icon before the label with `Icon`, and links the version only when it has an `href`", () => {
      expect(vue).toMatch(/import Icon from "\.\/icon\.vue";/);
      expect(vue).toMatch(/<Icon\s+v-if="link\.icon"/);
      expect(vue).toMatch(/v-if="version\.href"/);
      expect(vue).toMatch(/<template v-else>\{\{ version\.label \}\}<\/template>/);
    });
  });

  describe("FeatureGrid", () => {
    it("draws each icon with `Icon`, hidden from assistive technology by it, and passes the custom logos on", () => {
      const vue = vueOf("feature-grid");
      expect(vue).toMatch(/import Icon from "\.\/icon\.vue";/);
      expect(vue).toMatch(
        /<Icon :name="feature\.icon" :brands="brands" class-name="size-4\.5" \/>/,
      );
      expect(vue).toMatch(/<h3 /);
    });
  });
});

describe("Batch A in Svelte: Icon, SectionHeader, StatRow, PageInfo, FlowDiagram, CommandTable and ReferenceTable", () => {
  const BATCH = [
    "icon",
    "section-header",
    "stat-row",
    "page-info",
    "flow-diagram",
    "command-table",
    "reference-table",
  ] as const;
  const SVELTE_SITE = siteOf("svelte");
  const REACT_SITE = join(SRC, "presentation", "components", "site");
  const pascal = (name: string) =>
    name.replace(/(^|-)([a-z0-9])/g, (_, __, char: string) => char.toUpperCase());
  const reactOf = (name: string) => read(join(REACT_SITE, `${name}.tsx`));
  const svelteOf = (name: string) => read(join(SVELTE_SITE, `${name}.svelte`));
  const barrelOf = (name: string) => read(join(SVELTE_SITE, `${name}.ts`));

  /** What a React file exports besides the component, and what the `<script module>` of the `.svelte` file exports. */
  const reactExports = (name: string) =>
    [...reactOf(name).matchAll(/^export (?:interface|const|type) (\w+)/gm)]
      .map((m) => m[1]!)
      // `IconProps` extends `LucideProps`, and nothing imports it: in Svelte the props are those of the component.
      .filter((exported) => exported !== "IconProps");
  const svelteExports = (name: string) => {
    const module = [...svelteOf(name).matchAll(/<script module\b[^>]*>([\s\S]*?)<\/script>/g)]
      .map((m) => m[1])
      .join("\n");
    return [...module.matchAll(/^\s*export (?:interface|const|type) (\w+)/gm)].map((m) => m[1]!);
  };

  interface Row {
    name: string;
    type: string;
    text: string;
    default?: string;
    allowed?: string;
  }
  interface Table {
    label: string;
    rows: Row[];
  }
  const props = JSON.parse(read(join(SRC, "examples", "props.json"))) as Record<string, Table[]>;
  const propsSvelte = JSON.parse(read(join(SRC, "examples", "props.svelte.json"))) as Record<
    string,
    Table[]
  >;

  it("has every component of the batch in the registry with a Svelte entry, a `.svelte` file and the `.ts` that names it", () => {
    for (const name of BATCH) {
      expect(registry.components[name]!.flavors?.svelte?.files).toEqual([
        `src/presentation/components/site/${name}.svelte`,
        `src/presentation/components/site/${name}.ts`,
      ]);
      expect(existsSync(join(SVELTE_SITE, `${name}.svelte`))).toBe(true);
      expect(barrelOf(name)).toContain(`export { default as ${pascal(name)}`);
      expect(barrelOf(name)).toContain(`from "./${name}.svelte";`);
    }
  });

  it("keeps the domain in the domain: the registry lists no domain file for a flavor, and Icon imports the brands from there", () => {
    for (const name of BATCH) {
      expect(
        registry.components[name]!.flavors!.svelte!.files.filter(
          (file) => !file.includes("/site/"),
        ),
      ).toEqual([]);
    }
    expect(svelteOf("icon")).toMatch(/from "@\/domain\/brands";/);
    expect(svelteOf("icon")).not.toMatch(/function parseIconName|const BRANDS/);
  });

  it("has no `client:` directive to ask for: none of them is an island, and no `.astro` file of the kit hydrates one", () => {
    const pages = files(join(SRC, "pages")).concat(files(join(SRC, "presentation", "layouts")));
    for (const file of pages.filter((path) => path.endsWith(".astro"))) {
      const source = read(file);
      for (const name of BATCH) {
        expect({
          file: relative(ROOT, file),
          hydrated: new RegExp(`<${pascal(name)}\\b[^>]*client:`).test(source),
        }).toEqual({ file: relative(ROOT, file), hydrated: false });
      }
    }
  });

  for (const name of BATCH) {
    describe(`${pascal(name)}, its file and its names`, () => {
      const svelte = svelteOf(name);

      if (name !== "icon") {
        it("has the class lists of the React component, character for character", () => {
          const lists = classListsOf(reactOf(name));
          expect(lists.length).toBeGreaterThanOrEqual(4);
          for (const list of lists)
            expect({ list, inSvelte: svelte.includes(list) }).toEqual({ list, inSvelte: true });
        });
      }

      it("is written for Svelte 5: a typed `Props` from `$props()`, and none of the Svelte 4 syntax", () => {
        expect(svelte).toMatch(/<script lang="ts">/);
        expect(svelte).toMatch(/interface Props \{/);
        expect(svelte).toMatch(/\}: Props = \$props\(\);/);
        expect(svelte).not.toMatch(
          /\bexport let\b|<slot\b|\$:\s|\$\$props|\$\$restProps|on:\w+=|createEventDispatcher|<style\b/,
        );
        // They render on the server and nothing in them runs in the browser.
        expect(svelte).not.toMatch(/\$state|\$effect|onMount|\bwindow\.|\bdocument\./);
        expect(svelte).not.toMatch(/\bimport .* from "(react|react-dom|lucide-react)"/);
      });

      it("exports what the React file exports besides the component, from `<script module>`, and the `.ts` re-exports it", () => {
        const names = reactExports(name);
        expect(svelteExports(name)).toEqual(names);
        const barrel = barrelOf(name);
        for (const exported of names) {
          const isType = new RegExp(`^export (interface|type) ${exported}\\b`, "m").test(
            reactOf(name),
          );
          expect({
            exported,
            reexported: new RegExp(
              isType
                ? `export type \\{[^}]*\\b${exported}\\b[^}]*\\}`
                : `export \\{[^}]*\\b${exported}\\b[^}]*\\}`,
            ).test(barrel),
          }).toEqual({ exported, reexported: true });
        }
      });

      it("has the props of the React component in its table, with the same description, default and values", () => {
        const react = props[name]!;
        const tables = propsSvelte[name]!;
        expect(tables.length).toBe(react.length);
        react.forEach((table, index) => {
          const other = tables[index]!;
          expect(other.label).toBe(table.label);
          const byName = new Map(other.rows.map((row) => [row.name, row]));
          for (const row of table.rows) {
            // `children` of React is the `children` snippet of Svelte, which the table calls a slot.
            const twin = byName.get(row.name);
            expect({ name: row.name, found: Boolean(twin) }).toEqual({
              name: row.name,
              found: true,
            });
            expect(twin!.text).toBe(row.text);
            expect(twin!.default).toBe(row.default);
            expect(twin!.allowed).toBe(row.allowed);
            // The type of `lede` is `ReactNode` in React and a string in Svelte: an `.astro` file can pass only a string.
            // `children` is a snippet in Svelte, so its type is `slot`.
            const differs = name === "section-header" && ["lede", "children"].includes(row.name);
            if (!differs) {
              expect({ name: row.name, type: twin!.type }).toEqual({
                name: row.name,
                type: row.type,
              });
            }
          }
        });
      });
    });
  }

  describe("Icon", () => {
    const svelte = svelteOf("icon");
    const react = reactOf("icon");

    it("turns a name into a lucide icon the way the React component does, with a circle for a name that is none", () => {
      const pascalCase = (source: string) =>
        /replace\((\/\(\^\|-\)\(\[a-z0-9\]\)\/g)/.exec(source)?.[1];
      expect(pascalCase(react)).toBe("/(^|-)([a-z0-9])/g");
      expect(pascalCase(svelte)).toBe(pascalCase(react));
      expect(react).toContain("icons[toPascal(name) as keyof typeof icons] ?? Circle");
      expect(svelte).toContain("icons[toPascal(name) as keyof typeof icons] ?? Circle");
      expect(svelte).toMatch(/const Lucide = \$derived\(/);
      expect(svelte).toMatch(/<Lucide \{size\} \{\.\.\.accessible\}/);
    });

    it("draws a brand logo as the React component does: an inline SVG filled with `currentColor`, with a title for a label", () => {
      for (const text of [
        'xmlns="http://www.w3.org/2000/svg"',
        'focusable="false"',
        "currentColor",
        "<title",
      ]) {
        expect({ text, react: react.includes(text) }).toEqual({ text, react: true });
        expect({ text, svelte: svelte.includes(text) }).toEqual({ text, svelte: true });
      }
      expect(svelte).toMatch(/\{ role: "img", "aria-label": label \}/);
      expect(svelte).toMatch(/\{ "aria-hidden": "true" \}/);
      expect(svelte).toMatch(/fill-rule=\{path\.fillRule\}/);
    });

    it("draws no space between the title and the paths: Svelte keeps one as a text node, React has none", () => {
      expect(svelte).toMatch(/\{#if label\}<title>\{label\}<\/title>\{\/if\}\{#each glyph\.paths/);
      expect(svelte).toMatch(/\/>\{\/each\}<\/svg/);
    });

    it("takes the props that React takes from `LucideProps`, which it declares itself, and `className`", () => {
      const names = propsSvelte["icon"]![0]!.rows.map((row) => row.name);
      expect(names).toEqual([
        "name",
        "label",
        "brands",
        "size",
        "color",
        "strokeWidth",
        "absoluteStrokeWidth",
        "className",
      ]);
      expect(svelte).toMatch(/size = 24,/);
      expect(svelte).toMatch(/class=\{className\}/);
    });

    it("imports the whole icon set from `@lucide/svelte` only, which stays on the server because no page hydrates it", () => {
      expect(svelte).toMatch(/import \{ Circle, icons \} from "@lucide\/svelte";/);
      expect(svelte).not.toMatch(/lucide-react|DynamicIcon|lucide-svelte/);
    });
  });

  describe("SectionHeader", () => {
    const svelte = svelteOf("section-header");

    it("takes `as` for the heading, `className` for the wrapper, and the action as its `children` snippet", () => {
      expect(svelte).toMatch(/as\?: "h1" \| "h2";/);
      expect(svelte).toMatch(/const \{ as: heading = "h2",/);
      expect(svelte).toMatch(/<svelte:element\s+this=\{heading\}/);
      expect(svelte).toMatch(
        /cn\("mb-10 flex flex-wrap items-end justify-between gap-6", className\)/,
      );
      expect(svelte).toMatch(/children\?: Snippet;/);
      expect(svelte).toMatch(/import type \{ Snippet \} from "svelte";/);
      expect(svelte).toMatch(/\{@render children\?\.\(\)\}/);
    });

    it("takes the lede as text: an `.astro` file passes a string to a prop, never an element", () => {
      expect(svelte).toMatch(/lede\?: string;/);
      expect(reactOf("section-header")).toMatch(/lede\?: React\.ReactNode;/);
    });
  });

  describe("StatRow", () => {
    const svelte = svelteOf("stat-row");
    const react = reactOf("stat-row");

    it("limits the count the way the React component does: the same limits, the same tracks and the same error", () => {
      const limits = (source: string) =>
        /STAT_LIMITS = (\{ min: \d, max: \d \} as const)/.exec(source)?.[1];
      expect(limits(svelte)).toBe("{ min: 2, max: 5 } as const");
      expect(limits(svelte)).toBe(limits(react));
      const tracks = (source: string) =>
        [...source.matchAll(/^\s+(\d): "([^"]+)",$/gm)].map((m) => `${m[1]}=${m[2]}`);
      expect(tracks(react)).toHaveLength(4);
      expect(tracks(svelte)).toEqual(tracks(react));
      const message =
        "`StatRow takes ${STAT_LIMITS.min} to ${STAT_LIMITS.max} stats, got ${stats.length}.`";
      expect(react).toContain(message);
      expect(svelte).toContain(message);
      expect(svelte).toMatch(/if \(!found\) \{\s+throw new Error\(/);
    });

    it("is a description list: the label is the term, the value its description, and the note a second description", () => {
      expect(svelte).toMatch(/<dl\b/);
      expect(svelte).toMatch(/<dt\b/);
      expect(svelte.match(/<dd\b/g)).toHaveLength(2);
      expect(svelte).toMatch(/\{#if stat\.note\}\s+<dd/);
    });
  });

  describe("PageInfo", () => {
    const svelte = svelteOf("page-info");

    it("leaves the whole line out when it has neither part, and each part when it is not given", () => {
      expect(svelte).toMatch(/\{#if editUrl \|\| updated\}/);
      expect(svelte).toMatch(/\{#if editUrl\}\s+<a\b/);
      expect(svelte).toMatch(/\{:else\}\s+<span><\/span>/);
      expect(svelte).toMatch(/\{#if updated\}\s+<p\b/);
      expect(svelte).toMatch(/<time datetime=\{updated\.datetime\}>/);
    });

    it("draws the pencil of lucide as a decoration, with the text the React component has and no space between them", () => {
      expect(svelte).toMatch(/import \{ Pencil \} from "@lucide\/svelte";/);
      expect(svelte).toMatch(/<Pencil class="size-3\.5" aria-hidden="true" \/>Edit this page<\/a/);
      expect(svelte).toContain("Last updated");
    });
  });

  describe("ReferenceTable", () => {
    const svelte = svelteOf("reference-table");
    const react = reactOf("reference-table");

    it("has the five headings, in the same order, and a dash for a gap", () => {
      const headings = '["Key", "Type", "Default", "Allowed values", "Description"]';
      expect(react).toContain(headings);
      expect(svelte).toContain(headings);
      expect(svelte.match(/\?\? "-"/g)).toHaveLength(2);
    });

    it("is a scrollable region that a keyboard reaches, with `tabindex` in the HTML and a name", () => {
      expect(svelte).toMatch(/role="region"/);
      expect(svelte).toMatch(/aria-label=\{label\}/);
      expect(svelte).toMatch(/tabindex="0"/);
      expect(svelte).toMatch(/<caption class="sr-only">\{label\}<\/caption>/);
      expect(svelte).toMatch(/<th scope="row"/);
      expect(svelte).toMatch(/scope="col"/);
    });
  });

  describe("FlowDiagram and CommandTable", () => {
    it("draw a connector between two steps, and only between two: not after the last one", () => {
      expect(svelteOf("flow-diagram")).toMatch(/\{#if index < steps\.length - 1\}/);
      expect(svelteOf("flow-diagram")).toMatch(/aria-hidden="true"/);
    });

    it("show the detail, the command and the note only when they are given", () => {
      expect(svelteOf("flow-diagram")).toMatch(/\{#if step\.detail\}/);
      expect(svelteOf("flow-diagram")).toMatch(/\{#if step\.command\}/);
      expect(svelteOf("command-table")).toMatch(/\{#if row\.note\}/);
    });
  });
});

describe("Batch B in Svelte: FeatureGrid, ItemCard, Callout, Breadcrumbs, SideCard, SiteFooter, and the button and breadcrumb primitives", () => {
  const BATCH = [
    "feature-grid",
    "item-card",
    "callout",
    "breadcrumbs",
    "side-card",
    "site-footer",
  ] as const;
  const REACT_SITE = join(SRC, "presentation", "components", "site");
  const REACT_UI = join(SRC, "presentation", "components", "ui");
  const SVELTE_SITE = siteOf("svelte");
  const SVELTE_UI = join(srcOf("svelte"), "presentation", "components", "ui");
  const BREADCRUMB_PARTS = [
    "breadcrumb",
    "breadcrumb-list",
    "breadcrumb-item",
    "breadcrumb-link",
    "breadcrumb-page",
    "breadcrumb-separator",
    "breadcrumb-ellipsis",
  ];
  const pascal = (name: string) =>
    name.replace(/(^|-)([a-z0-9])/g, (_, __, char: string) => char.toUpperCase());
  const reactOf = (name: string) => read(join(REACT_SITE, `${name}.tsx`));
  const svelteOf = (name: string) => read(join(SVELTE_SITE, `${name}.svelte`));
  const barrelOf = (name: string) => read(join(SVELTE_SITE, `${name}.ts`));
  /** Every Svelte file that makes up a React file: `ItemCard` and `CardGrid` share `item-card.tsx`. */
  const svelteFilesOf = (name: string) =>
    name === "item-card" ? ["item-card", "card-grid"].map(svelteOf) : [svelteOf(name)];

  const listsOf = (source: string) =>
    [
      ...source
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "")
        .replace(/^\s*(import|export)\b.*$/gm, "")
        .matchAll(/"([^"\n]*)"/g),
    ]
      .map((match) => match[1]!)
      .filter((text) => /[ -]/.test(text));

  /** What the `<script module>` block of a `.svelte` file defines, run: its exported values. */
  const moduleScriptOf = (source: string) => {
    const block = /<script module lang="ts">([\s\S]*?)<\/script>/.exec(source)![1]!;
    const { outputText } = ts.transpileModule(block, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    const exports: Record<string, unknown> = {};
    new Function("exports", outputText)(exports);
    return exports;
  };

  const props = JSON.parse(read(join(SRC, "examples", "props.json"))) as Record<string, Table[]>;
  const propsSvelte = JSON.parse(read(join(SRC, "examples", "props.svelte.json"))) as Record<
    string,
    Table[]
  >;
  interface Row {
    name: string;
    type: string;
    text: string;
    default?: string;
    allowed?: string;
  }
  interface Table {
    label: string;
    rows: Row[];
  }

  it("has a Svelte entry in the registry for each component and primitive, with the files that make it", () => {
    for (const name of BATCH) {
      const files = registry.components[name]!.flavors!.svelte!.files;
      expect(files.length).toBeGreaterThanOrEqual(2);
      expect(files).toContain(`src/presentation/components/site/${name}.svelte`);
      expect(files).toContain(`src/presentation/components/site/${name}.ts`);
      expect(barrelOf(name)).toContain(`export { default as ${pascal(name)}`);
      expect(barrelOf(name)).toContain(`from "./${name}.svelte";`);
    }
    expect(registry.components["item-card"]!.flavors!.svelte!.files).toEqual([
      "src/presentation/components/site/item-card.svelte",
      "src/presentation/components/site/card-grid.svelte",
      "src/presentation/components/site/item-card.ts",
    ]);
    expect(registry.components["button"]!.flavors!.svelte!.files).toEqual([
      "src/presentation/components/ui/button.svelte",
      "src/presentation/components/ui/button.ts",
    ]);
    expect(registry.components["breadcrumb"]!.flavors!.svelte!.files).toEqual([
      ...BREADCRUMB_PARTS.map((part) => `src/presentation/components/ui/${part}.svelte`),
      "src/presentation/components/ui/breadcrumb.ts",
    ]);
  });

  it("is the whole flavor: every component of the site that has a `.tsx` file has a Svelte entry too, but the six primitives no page imports", () => {
    const missing = Object.entries(registry.components)
      .filter(([, entry]) => entry.files.some((file) => file.endsWith(".tsx")))
      .filter(([, entry]) => !entry.flavors?.svelte)
      .map(([name]) => name)
      .sort();
    expect(missing).toEqual(["badge", "card", "separator", "sheet", "tabs", "tooltip"]);
    expect(missing).toEqual(REACT_ONLY.svelte);
  });

  it("keeps the domain in the domain: no flavor file defines a type or a rule that the domain has", () => {
    expect(svelteOf("item-card")).toMatch(/import type \{ Tone \} from "@\/domain";/);
    expect(svelteOf("feature-grid")).toMatch(/from "@\/domain\/brands";/);
    expect(svelteOf("site-footer")).toMatch(/from "@\/domain\/brands";/);
  });

  it("is written for Svelte 5 in every file, the parts of the breadcrumb included: runes and snippets, none of the Svelte 4 syntax", () => {
    const everyFile = [
      ...BATCH.flatMap((name) => svelteFilesOf(name)),
      ...BREADCRUMB_PARTS.concat("button").map((part) => read(join(SVELTE_UI, `${part}.svelte`))),
    ];
    expect(everyFile).toHaveLength(6 + 1 + 7 + 1);
    for (const svelte of everyFile) {
      expect(svelte).toMatch(/<script lang="ts">/);
      expect(svelte).toMatch(/interface Props \{|interface Props extends /);
      expect(svelte).toMatch(/\}: Props =\s*\$props\(\);/);
      expect(svelte).not.toMatch(
        /\bexport let\b|<slot\b|\$:\s|\$\$props|\$\$restProps|on:\w+=|createEventDispatcher|<style\b/,
      );
      // They render on the server and nothing in them runs in the browser.
      expect(svelte).not.toMatch(/\$state|\$effect|onMount|\bwindow\.|\bdocument\./);
      expect(svelte).not.toMatch(/\bimport .* from "(react|react-dom|lucide-react)"/);
    }
  });

  for (const name of BATCH) {
    describe(`${pascal(name)}, its file and its names`, () => {
      it("has the class lists of the React component, character for character", () => {
        const lists = listsOf(reactOf(name));
        // `Breadcrumbs` has one class list of its own: the rest is in the primitive.
        expect(lists.length).toBeGreaterThanOrEqual(name === "breadcrumbs" ? 1 : 3);
        const svelte = svelteFilesOf(name).join("\n");
        for (const list of lists)
          expect({ list, inSvelte: svelte.includes(list) }).toEqual({ list, inSvelte: true });
      });

      it("re-exports from its `.ts` everything that the React file exports", () => {
        const barrel = barrelOf(name);
        const names = [
          ...reactOf(name).matchAll(/^export (?:function|interface|const|type) (\w+)/gm),
        ].map((m) => m[1]!);
        expect(names.length).toBeGreaterThan(0);
        for (const exported of names)
          expect({ exported, reexported: new RegExp(`\\b${exported}\\b`).test(barrel) }).toEqual({
            exported,
            reexported: true,
          });
        expect(barrel).not.toMatch(/\b(text|bg|border)-(success|warn|danger|destructive)\b/);
      });

      it("exports what the React file exports besides the component from `<script module>`, in the same order", () => {
        const module = [
          ...svelteOf(name).matchAll(/<script module\b[^>]*>([\s\S]*?)<\/script>/g),
        ].map((m) => m[1]);
        const found = [
          ...module.join("\n").matchAll(/^\s*export (?:function|interface|const|type) (\w+)/gm),
        ].map((m) => m[1]!);
        // The component is the default export of the file, so what the React file names besides it is what the
        // `<script module>` block exports. `CardGrid` is a file of its own.
        const besides = [
          ...reactOf(name).matchAll(/^export (?:function|interface|const|type) (\w+)/gm),
        ]
          .map((m) => m[1]!)
          .filter(
            (symbol) => symbol !== pascal(name) && !["CardGrid", "ItemCard"].includes(symbol),
          );
        expect(found).toEqual(besides);
      });

      it("has the props of the React component in its table, with the same description, default and values", () => {
        const react = props[name]!;
        const tables = propsSvelte[name]!;
        expect(tables.length).toBe(react.length);
        react.forEach((table, index) => {
          const other = tables[index]!;
          expect(other.label).toBe(table.label);
          const byName = new Map(other.rows.map((row) => [row.name, row]));
          for (const row of table.rows) {
            // `children` of React is the `children` snippet of Svelte, which the table calls a slot.
            const twin = byName.get(row.name);
            expect({ name: row.name, found: Boolean(twin) }).toEqual({
              name: row.name,
              found: true,
            });
            expect(twin!.text).toBe(row.text);
            expect(twin!.default).toBe(row.default);
            expect(twin!.allowed).toBe(row.allowed);
            if (row.name !== "children") {
              expect({ name: row.name, type: twin!.type }).toEqual({
                name: row.name,
                type: row.type,
              });
            }
          }
        });
      });
    });
  }

  it("has no `client:` directive to ask for: none of them is an island, and no `.astro` file of the kit hydrates one", () => {
    const pages = files(join(SRC, "pages")).concat(files(join(SRC, "presentation", "layouts")));
    for (const file of pages.filter((path) => path.endsWith(".astro"))) {
      const source = read(file);
      for (const name of [...BATCH.map(pascal), "CardGrid", "Button"]) {
        expect({
          file: relative(ROOT, file),
          hydrated: new RegExp(`<${name}\\b[^>]*client:`).test(source),
        }).toEqual({ file: relative(ROOT, file), hydrated: false });
      }
    }
  });

  describe("ItemCard and CardGrid", () => {
    it("takes `className` and puts it last, and the whole card is the link", () => {
      const svelte = svelteOf("item-card");
      // As in React, the classes of the card are built once, with `className` last, and each branch adds its layout.
      expect(svelte).toMatch(/cn\(\s*"group rounded-lg[^"]*",\s*className,?\s*\)/);
      expect(svelte).toMatch(
        /<a \{\.\.\.rest\} \{href\} class=\{cn\("flex h-full items-start gap-4", cardClass\)\}>/,
      );
      expect(svelte).toMatch(
        /<a \{\.\.\.rest\} \{href\} class=\{cn\("flex h-full flex-col", cardClass\)\}>/,
      );
      expect(svelte).toMatch(/\bclassName\?: string;/);
      expect(read(join(SVELTE_SITE, "card-grid.svelte"))).toMatch(
        /cn\(\s*"grid grid-cols-1 gap-4",\s*tiles \? "md:grid-cols-2 2xl:grid-cols-3" : "md:grid-cols-2 lg:grid-cols-3",\s*className,?\s*\)/,
      );
    });

    it("lets any other attribute of a link, such as `data-filter-item`, go to the anchor: the rest of the props, spread before `href` and `class`", () => {
      const svelte = svelteOf("item-card");
      expect(svelte).toMatch(
        /interface Props extends Omit<HTMLAnchorAttributes, "title" \| "children" \| "class" \| "href"> \{/,
      );
      expect(svelte).toMatch(/import type \{ HTMLAnchorAttributes \} from "svelte\/elements";/);
      expect(svelte).toMatch(/className,\s+\.\.\.rest\s+\}: Props = \$props\(\);/);
    });

    it("draws the badge with ToneBadge only when it has text, the paragraph only when it has a description", () => {
      const svelte = svelteOf("item-card");
      expect(svelte).toMatch(/import ToneBadge from "\.\/tone-badge\.svelte";/);
      expect(svelte).toMatch(/\{#if badge\}\s+<div class="mb-4">/);
      expect(svelte).toMatch(/<ToneBadge \{tone\} dot>\{badge\}<\/ToneBadge>/);
      expect(svelte).toMatch(/\{#if description\}\s+<p/);
      expect(svelte).toMatch(/aria-hidden="true"/);
    });

    it("names both components from the one path that the layouts import", () => {
      const barrel = barrelOf("item-card");
      expect(barrel).toMatch(/export \{ default as ItemCard \} from "\.\/item-card\.svelte";/);
      expect(barrel).toMatch(/export \{ default as CardGrid \} from "\.\/card-grid\.svelte";/);
    });
  });

  describe("Callout", () => {
    const svelte = svelteOf("callout");
    const react = reactOf("callout");

    it("has the five kinds, in the same order, with the same label, tone and edge", () => {
      const kinds = (source: string) =>
        [
          ...source
            .replace(/\s+/g, " ")
            .matchAll(
              /(note|tip|important|warning|caution): \{ icon: (\w+), label: "(\w+)", tone: "([\w-]+)", edge: "([\w-]+)"/g,
            ),
        ].map((m) => m.slice(1).join("|"));
      expect(kinds(react)).toHaveLength(5);
      expect(kinds(svelte)).toEqual(kinds(react));
    });

    it("chooses its status colors in this file, where the rule test reads them", () => {
      expect(svelte).toMatch(/text-success/);
      expect(svelte).toMatch(/text-warn/);
      expect(svelte).toMatch(/text-destructive/);
      expect(barrelOf("callout")).not.toMatch(
        /\b(text|bg|border)-(success|warn|danger|destructive)\b/,
      );
    });

    it("is a note and not an alert, with `data-callout`, and says its title or the name of the kind", () => {
      expect(svelte).toMatch(/role="note"/);
      expect(svelte).toMatch(/data-callout=\{kind\}/);
      expect(svelte).not.toMatch(/role="alert"/);
      expect(svelte).toMatch(/title \?\? current\.label/);
      expect(svelte).toMatch(/aria-hidden="true"/);
    });

    it("draws the icon of its kind as a component and puts the text against the title, with no space between", () => {
      expect(svelte).toMatch(/const Glyph = \$derived\(current\.icon\);/);
      expect(svelte).toMatch(/<Glyph class=/);
      expect(svelte).toMatch(/<\/span\s+>\{@render children\(\)\}/);
    });
  });

  describe("Breadcrumbs and the breadcrumb primitive", () => {
    const svelte = svelteOf("breadcrumbs");

    it("draws a separator between two items and not after the last, and a link only for an item with an `href`", () => {
      expect(svelte).toMatch(/\{#if index < items\.length - 1\}\s+<BreadcrumbSeparator \/>/);
      expect(svelte).toMatch(/\{#if item\.href\}\s+<BreadcrumbLink/);
      expect(svelte).toMatch(/\{:else\}\s+<BreadcrumbPage>/);
      expect(svelte).toContain("inline-flex min-h-11 items-center md:min-h-6");
    });

    it("imports the primitive from the path of the React file, and no React", () => {
      expect(svelte).toMatch(/from "@\/presentation\/components\/ui\/breadcrumb";/);
      expect(svelte).not.toMatch(/from "react"|radix-ui/);
    });

    it("has the seven parts of the React file, each with its `data-slot`, its classes and its roles", () => {
      const react = read(join(REACT_UI, "breadcrumb.tsx"));
      const parts = BREADCRUMB_PARTS.map((part) => read(join(SVELTE_UI, `${part}.svelte`)));
      const slots = (source: string) =>
        [...source.matchAll(/data-slot="([\w-]+)"/g)].map((m) => m[1]);
      expect(slots(react)).toEqual(BREADCRUMB_PARTS);
      expect(parts.flatMap(slots)).toEqual(BREADCRUMB_PARTS);
      for (const list of listsOf(react).filter((text) => text !== "breadcrumb")) {
        expect({ list, inSvelte: parts.some((part) => part.includes(list)) }).toEqual({
          list,
          inSvelte: true,
        });
      }
      for (const attribute of [
        'aria-label="breadcrumb"',
        'role="presentation"',
        'role="link"',
        'aria-disabled="true"',
        'aria-current="page"',
      ]) {
        expect({ attribute, inSvelte: parts.some((part) => part.includes(attribute)) }).toEqual({
          attribute,
          inSvelte: true,
        });
      }
      const barrel = read(join(SVELTE_UI, "breadcrumb.ts"));
      for (const part of ["Breadcrumb", ...BREADCRUMB_PARTS.slice(1).map(pascal)]) {
        expect(barrel).toMatch(new RegExp(`export \\{ default as ${part} \\}`));
        expect(react).toMatch(new RegExp(`\\b${part}\\b`));
      }
    });

    it("takes the other attributes of its element, as the React parts do: the rest of the props, spread last, and `className` for the classes", () => {
      for (const part of BREADCRUMB_PARTS) {
        const source = read(join(SVELTE_UI, `${part}.svelte`));
        expect({ part, rest: /\{\.\.\.rest\}/.test(source) }).toEqual({ part, rest: true });
        expect({ part, ownClass: /Omit<[\w<>]+, "children" \| "class">/.test(source) }).toEqual({
          part,
          ownClass: true,
        });
      }
    });

    it("leaves a separator that holds any content, and a chevron when it holds none", () => {
      const source = read(join(SVELTE_UI, "breadcrumb-separator.svelte"));
      expect(source).toMatch(
        /\{#if children\}\{@render children\(\)\}\{:else\}<ChevronRight \/>\{\/if\}/,
      );
    });

    it("leaves `asChild` out, because no file of the site passes it and a Radix slot does not take an Astro child", () => {
      const sources = [...BREADCRUMB_PARTS, "button"].map((part) =>
        read(join(SVELTE_UI, `${part}.svelte`)),
      );
      for (const source of sources) {
        // The comments say why the prop is left out, so they are not part of what is checked.
        expect(source.replace(/^\s*\/\/.*$/gm, "")).not.toMatch(/asChild|Slot\b|radix/);
      }
      const used = files(join(SRC, "presentation"))
        .concat(files(join(SRC, "pages")))
        .filter((file) => /\.(astro|tsx)$/.test(file) && !file.includes("/ui/"))
        .filter((file) => /\basChild\b/.test(read(file)));
      expect(used.map((file) => relative(ROOT, file))).toEqual([]);
      for (const table of [...propsSvelte["breadcrumbs"]!, ...propsSvelte["button"]!])
        expect(table.rows.map((row) => row.name)).not.toContain("asChild");
    });
  });

  describe("Button", () => {
    const svelte = read(join(SVELTE_UI, "button.svelte"));
    const barrel = read(join(SVELTE_UI, "button.ts"));

    it("uses `buttonVariants` of the file with no React in it, and sets the three `data-` attributes of the React button", () => {
      expect(svelte).toMatch(
        /import \{ buttonVariants \} from "@\/presentation\/components\/ui\/button-variants";/,
      );
      expect(svelte).toMatch(/cn\(buttonVariants\(\{ variant, size, className \}\)\)/);
      expect(svelte).toMatch(/data-slot="button"/);
      expect(svelte).toMatch(/data-variant=\{variant\}/);
      expect(svelte).toMatch(/data-size=\{size\}/);
      expect(svelte).not.toMatch(/from "react"|radix-ui|class-variance-authority/);
    });

    it("has the same defaults as the React button, and takes the attributes of a `<button>` without declaring them", () => {
      const react = read(join(REACT_UI, "button.tsx"));
      expect(react).toMatch(/variant = "default",\s+size = "default"/);
      expect(svelte).toMatch(
        /const \{ variant = "default", size = "default", className, children, \.\.\.rest \}: Props = \$props\(\);/,
      );
      expect(svelte).toMatch(
        /interface Props extends Omit<HTMLButtonAttributes, "children" \| "class"> \{/,
      );
      // As in React, the rest of the props comes after the attributes of the look, so it can replace them.
      expect(svelte).toMatch(
        /class=\{cn\(buttonVariants\(\{ variant, size, className \}\)\)\}\s+\{\.\.\.rest\}/,
      );
    });

    it("is reached by `{ Button, buttonVariants }` from a path with no extension, through a `.ts`", () => {
      expect(barrel).toMatch(/export \{ default as Button \} from "\.\/button\.svelte";/);
      expect(barrel).toMatch(/export \{ buttonVariants \} from "\.\/button-variants";/);
    });
  });

  describe("SideCard", () => {
    const svelte = svelteOf("side-card");
    const module = moduleScriptOf(svelte) as {
      SIDE_CARD_VISIBLE_ROWS: number;
      sideCardHasMore: (card: { rows: unknown[]; links: unknown[]; tags: string[] }) => boolean;
    };
    const rows = (count: number) =>
      Array.from({ length: count }, (_, i) => ({ label: `L${i}`, value: `V${i}` }));

    it("shows three rows on a phone, as the React card does, and has something to expand only past them", () => {
      expect(module.SIDE_CARD_VISIBLE_ROWS).toBe(3);
      expect(module.sideCardHasMore({ rows: rows(3), links: [], tags: [] })).toBe(false);
      expect(module.sideCardHasMore({ rows: rows(3), links: [], tags: ["a"] })).toBe(true);
      expect(module.sideCardHasMore({ rows: rows(3), links: [{}], tags: [] })).toBe(true);
      expect(module.sideCardHasMore({ rows: rows(4), links: [], tags: [] })).toBe(true);
    });

    it("marks what a phone hides, and gives the button the attributes that the page script and the style read", () => {
      expect(svelte).toMatch(/data-side-card="true"/);
      expect(svelte).toMatch(/data-extra=\{index >= SIDE_CARD_VISIBLE_ROWS \? "" : undefined\}/);
      expect(svelte).toMatch(/data-side-card-toggle="true"/);
      expect(svelte).toMatch(/\bhidden\b/);
      expect(svelte).toMatch(/aria-expanded="false"/);
      expect(svelte).toMatch(/type="button"/);
      expect(svelte).toContain("min-h-11");
      expect(svelte).toMatch(/\{#if rows\.length > 0\}\s+<dl/);
    });

    it("has no script of its own: the script of the page, which does not change, runs it", () => {
      expect(svelte).not.toMatch(/\$state|\$effect|onMount|document\.|window\./);
      expect(svelte).toContain("presentation/side-card/side-card.ts");
    });
  });

  describe("SiteFooter", () => {
    const svelte = svelteOf("site-footer");

    it("gives the grid one explicit track for the brand and one for each column, at least one", () => {
      const formula = "`minmax(0,2fr) repeat(${Math.max(columns.length, 1)}, minmax(0,1fr))`";
      expect(reactOf("site-footer")).toContain(formula);
      expect(svelte).toContain(formula);
      // A string for `style`, which Svelte writes as it is, with no trailing semicolon, as React does.
      expect(svelte).toContain("style={`--footer-tracks:${tracks}`}");
    });

    it("opens an external link in a new tab with `noopener noreferrer`, and only an external one", () => {
      expect(svelte).toMatch(/target=\{link\.external \? "_blank" : undefined\}/);
      expect(svelte).toMatch(/rel=\{link\.external \? "noopener noreferrer" : undefined\}/);
      expect(svelte).toMatch(/\{#if link\.external\}<ArrowUpRight/);
    });

    it("draws an icon before the label with `Icon`, and links the version only when it has an `href`", () => {
      expect(svelte).toMatch(/import Icon from "\.\/icon\.svelte";/);
      expect(svelte).toMatch(/\{#if link\.icon\}<Icon\s+name=\{link\.icon\}/);
      expect(svelte).toMatch(/\{#if version\.href\}<a/);
      expect(svelte).toMatch(/\{:else\}\{version\.label\}\{\/if\}/);
    });

    it("writes the text against the elements it meets, and a space only where React has one", () => {
      expect(svelte).toMatch(/\/>\{\/if\}\{link\.label\}\{#if link\.external\}/);
      expect(svelte).toMatch(/\{credit\.prefix\}\{" "\}<a/);
      expect(svelte).toMatch(/<Box class="size-5 text-brand" aria-hidden="true" \/> \{name\}/);
    });
  });

  describe("FeatureGrid", () => {
    it("draws each icon with `Icon`, hidden from assistive technology by it, and passes the custom logos on", () => {
      const svelte = svelteOf("feature-grid");
      expect(svelte).toMatch(/import Icon from "\.\/icon\.svelte";/);
      expect(svelte).toMatch(/<Icon name=\{feature\.icon\} \{brands\} className="size-4\.5" \/>/);
      expect(svelte).toMatch(/<h3 /);
    });
  });
});
