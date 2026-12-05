import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseSiteConfig } from "../../template/src/domain";
import {
  DEFAULT_CHOICES,
  heroProblems,
  heroSnippet,
} from "../../e2e/recipes/tool-page/site/src/presentation/tools/hero-snippet";
import { callModule } from "./support/esm";

const ROOT = join(__dirname, "..", "..");
const RECIPES = join(ROOT, "scripts", "recipes.mjs");
const RECIPE_DOCS = join(ROOT, "scripts", "build-recipe-docs.mjs");
const CONFIG_PATH = "site/sitekit.config.json";
interface RecipeFile {
  path: string;
  kind: "file" | "config" | "diff" | "packages";
}
interface Manifests {
  packageJson: Record<string, unknown>;
  lock: { packages: Record<string, { version: string; resolved?: string }> };
}
const mergeConfig = (base: unknown, patch: unknown) =>
  callModule<unknown>(RECIPES, "mergeConfig", base, patch);
const kindOf = (path: string) => callModule<string>(RECIPES, "kindOf", path);
const recipeNames = () => callModule<string[]>(RECIPES, "recipeNames");
const recipeFiles = (name: string) => callModule<RecipeFile[]>(RECIPES, "recipeFiles", name);
/** An exported constant of the script, which `callModule` cannot read because it calls what it names. */
const constant = <T>(name: string) =>
  JSON.parse(
    execFileSync(
      "node",
      [
        "--input-type=module",
        "-e",
        `const m = await import(${JSON.stringify(pathToFileURL(RECIPES).href)}); process.stdout.write(JSON.stringify(m[${JSON.stringify(name)}]));`,
      ],
      { encoding: "utf8" },
    ),
  ) as T;
const declarationProblems = (declaration: unknown) =>
  callModule<string[]>(RECIPES, "declarationProblems", declaration);
const manifestVerdict = (before: Manifests, after: Manifests, declared: object = {}) =>
  callModule<{ ok: boolean; problems: string[] }>(
    RECIPES,
    "manifestVerdict",
    before,
    after,
    declared,
  );
const independenceProblems = (site: object) =>
  callModule<string[]>(RECIPES, "independenceProblems", site);
const markersOf = (markdown: string) =>
  callModule<Array<{ recipe: string; path: string }>>(RECIPE_DOCS, "markersOf", markdown);
const installMarkersOf = (markdown: string) =>
  callModule<string[]>(RECIPE_DOCS, "installMarkersOf", markdown);
const renderInstall = (recipe: string) => callModule<string>(RECIPE_DOCS, "renderInstall", recipe);
const declaredPackages = (name: string) =>
  callModule<Record<string, string>>(RECIPES, "declaredPackages", name);
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
const DOCS = readdirSync(join(ROOT, "docs"));
const GUIDES = DOCS.filter((file) => /^extend-.+\.md$/.test(file)).sort();
const SPEC = read("e2e/specs/recipes.spec.ts");

describe("mergeConfig", () => {
  it("merges objects key by key, adds the items of a list after the ones there, and replaces the rest", () => {
    const base = { a: { x: 1, list: [1] }, keep: true, text: "old" };
    const patch = { a: { y: 2, list: [2, 3] }, text: "new", added: [{ id: 1 }] };
    expect(mergeConfig(base, patch)).toEqual({
      a: { x: 1, y: 2, list: [1, 2, 3] },
      keep: true,
      text: "new",
      added: [{ id: 1 }],
    });
  });
});

describe("the files of a recipe", () => {
  it("are told apart by their path: the config is merged, a .diff is applied, the rest is copied", () => {
    expect(kindOf(CONFIG_PATH)).toBe("config");
    expect(kindOf("site/design/tokens.json.diff")).toBe("diff");
    expect(kindOf("site/src/pages/tool.astro")).toBe("file");
    expect(kindOf("notes/sitekit.config.json")).toBe("file");
  });

  it("tell packages.json at the root of the recipe from any other file with that name", () => {
    expect(kindOf("packages.json")).toBe("packages");
    expect(kindOf("site/packages.json")).toBe("file");
    expect(kindOf("notes/packages.json")).toBe("file");
  });

  it("are listed for each recipe, and an unknown recipe says which ones there are", () => {
    expect(recipeFiles("tool-page").map((file) => file.path)).toEqual([
      "site/src/pages/configurator.astro",
      "site/src/presentation/tools/hero-snippet.ts",
    ]);
    expect(() => recipeFiles("nope")).toThrow(/no recipe "nope".*brand-and-layout, collection/);
  });

  it("only write under site/ or in a folder of content, never outside the repository", () => {
    for (const name of recipeNames())
      for (const { path } of recipeFiles(name)) {
        expect(path.startsWith("/") || path.includes("..")).toBe(false);
      }
  });
});

describe("heroSnippet, the function of the interactive page", () => {
  const SITE = { name: "Demo", description: "A demo", url: "https://me.github.io" };
  const hero = (choices = DEFAULT_CHOICES) => JSON.parse(heroSnippet(choices)).hero;

  it("writes the hero key with two spaces of indent", () => {
    expect(heroSnippet(DEFAULT_CHOICES)).toBe(`{
  "hero": {
    "title": "Documentation that looks like a product",
    "lede": "Guides, reference and examples in one place.",
    "primary": {
      "label": "Get started",
      "href": "/docs/getting-started/"
    }
  }
}`);
  });

  it("leaves out the badge when it is empty or only spaces, and trims it otherwise", () => {
    expect(hero({ ...DEFAULT_CHOICES, badge: "   " })).not.toHaveProperty("badge");
    expect(hero({ ...DEFAULT_CHOICES, badge: " Beta " }).badge).toBe("Beta");
  });

  it("adds the second button only when asked", () => {
    expect(hero()).not.toHaveProperty("secondary");
    expect(hero({ ...DEFAULT_CHOICES, secondary: true }).secondary).toEqual({
      label: "Read the changelog",
      href: "/changelog/",
    });
  });

  it("keeps the text typed, whatever it holds, as JSON", () => {
    const title = 'Say "hi" \\ <b>x</b>\nnext';
    expect(hero({ ...DEFAULT_CHOICES, title }).title).toBe(title);
  });

  it("writes a hero that the real config schema accepts, in each combination of the options", () => {
    for (const badge of ["", "Beta"])
      for (const secondary of [false, true]) {
        const choices = { ...DEFAULT_CHOICES, badge, secondary };
        const config = parseSiteConfig({ site: SITE, hero: hero(choices) });
        expect(config.hero.title).toBe(choices.title);
        expect(config.hero.secondary !== undefined).toBe(secondary);
      }
  });

  it("names each text the schema would refuse, and only those", () => {
    expect(heroProblems(DEFAULT_CHOICES)).toEqual([]);
    expect(heroProblems({ ...DEFAULT_CHOICES, title: "  ", action: "" })).toEqual([
      "The title is empty.",
      "The button text is empty.",
    ]);
    expect(() =>
      parseSiteConfig({ site: SITE, hero: hero({ ...DEFAULT_CHOICES, lede: "" }) }),
    ).toThrow();
    expect(heroProblems({ ...DEFAULT_CHOICES, lede: "" })).toEqual(["The lede is empty."]);
  });
});

describe("the guides of Extending your site", () => {
  const index = read("docs/extending.md");

  it("are one page for each recipe, named after it, and the index", () => {
    expect(GUIDES).toEqual(
      recipeNames()
        .map((name) => `extend-${name}.md`)
        .sort(),
    );
    expect(DOCS).toContain("extending.md");
  });

  it("are the group Extending your site of the project site, with the index first", () => {
    const config = JSON.parse(read("template/sitekit.config.json"));
    const docs = config.collections.find((collection: { id: string }) => collection.id === "docs");
    const group = docs.groups.find(
      (entry: { name: string }) => entry.name === "Extending your site",
    );
    expect(group.items).toEqual(
      ["extending", ...GUIDES.map((file) => file.replace(/\.md$/, ""))].sort(
        (a: string, b: string) => group.items.indexOf(a) - group.items.indexOf(b),
      ),
    );
    expect(group.items[0]).toBe("extending");
  });

  it("are linked from the index, and the index links nothing else as a guide", () => {
    const linked = [...index.matchAll(/\]\(\.\/(extend-[a-z-]+)\.md\)/g)].map((match) => match[1]);
    expect(linked.sort()).toEqual(GUIDES.map((file) => file.replace(/\.md$/, "")));
  });

  it("are linked from the getting started page and the README", () => {
    expect(read("docs/getting-started.md")).toContain("](./extending.md)");
    expect(read("README.md")).toContain("](docs/extending.md)");
  });

  it.each(GUIDES)("%s shows every file of its recipe, and nothing that is not one", (file) => {
    const name = file.replace(/^extend-/, "").replace(/\.md$/, "");
    const shown = markersOf(read(`docs/${file}`));
    expect(shown.every((marker) => marker.recipe === name)).toBe(true);
    expect(shown.map((marker) => marker.path).sort()).toEqual(
      recipeFiles(name)
        .map((entry) => entry.path)
        .sort(),
    );
  });

  it.each(GUIDES)(
    "%s prints the install command of its recipe, only if the recipe has packages",
    (file) => {
      const name = file.replace(/^extend-/, "").replace(/\.md$/, "");
      const page = read(`docs/${file}`);
      const declared = Object.entries(declaredPackages(name)).map(
        ([pkg, range]) => `${pkg}@${range}`,
      );
      expect(installMarkersOf(page)).toEqual(declared.length > 0 ? [name] : []);
      // The page names the packages the test installed, with the range it tested, and no other `npm install`.
      const commands = [...page.matchAll(/npm install ([^\n`]+)/g)].map((match) => match[1]);
      expect(commands).toEqual(declared.length > 0 ? [declared.join(" ")] : []);
      if (declared.length > 0) expect(page).toContain(renderInstall(name));
    },
  );

  it.each(GUIDES)("%s says what covers it, and the files and groups it names exist", (file) => {
    const name = file.replace(/^extend-/, "").replace(/\.md$/, "");
    const page = read(`docs/${file}`);
    expect(page).toMatch(/## How it is tested/);
    const covered = page.split("## How it is tested")[1]!;
    for (const [, path] of covered.matchAll(/`((?:e2e|scripts|src)\/[\w./-]+)`/g)) {
      expect(existsSync(join(ROOT, path!))).toBe(true);
    }
    for (const [, group] of covered.matchAll(/group `(recipe [\w-]+)`/g)) {
      expect(SPEC).toContain(`test.describe("${group}:`);
    }
    // The tests are in the spec, in the script, or both, and the page says which.
    expect(covered).toMatch(/recipes\.spec\.ts|verify-package\.mjs|recipes\.test\.ts/);
    // A recipe with a browser group in the spec has the page say so.
    if (SPEC.includes(`test.describe("recipe ${name}:`)) {
      expect(covered).toContain(`group \`recipe ${name}\``);
    }
  });

  it("have a group in the spec for each recipe that the page says has one, and none without a page", () => {
    const groups = [...SPEC.matchAll(/test\.describe\("recipe ([\w-]+):/g)].map(
      (match) => match[1],
    );
    for (const name of groups) expect(recipeNames()).toContain(name);
  });
});

describe("the closed list of packages a recipe may declare", () => {
  it("is the Vue and Svelte integrations and their runtimes, and nothing else", () => {
    const listed = ["@astrojs/vue", "vue", "@astrojs/svelte", "svelte"];
    expect(constant<string[]>("ALLOWED_PACKAGES")).toEqual(listed);
    expect(
      declarationProblems({
        dependencies: Object.fromEntries(listed.map((name) => [name, "^1.2.3"])),
      }),
    ).toEqual([]);
  });

  it("is the list that docs/extending.md and AGENTS.md name, and the page says the file", () => {
    for (const name of constant<string[]>("ALLOWED_PACKAGES")) {
      expect(read("docs/extending.md")).toContain(`\`${name}\``);
      expect(read("AGENTS.md")).toContain(`\`${name}\``);
    }
    for (const text of [read("docs/extending.md"), read("AGENTS.md")]) {
      expect(text).toContain("packages.json");
      expect(text).not.toMatch(/adds no package to the site\.(?! A guide| The Tailwind)/);
    }
  });

  it("accepts a package of the list with a range, one or several", () => {
    expect(declarationProblems({ dependencies: { vue: "^3.5.24" } })).toEqual([]);
    expect(
      declarationProblems({ dependencies: { "@astrojs/svelte": "~9.1.6", svelte: "5.59.2" } }),
    ).toEqual([]);
  });

  it("refuses a package outside the list, and the message names it and the list", () => {
    const [problem, ...rest] = declarationProblems({
      dependencies: { vue: "^3.5.24", "left-pad": "^1.3.0" },
    });
    expect(rest).toEqual([]);
    expect(problem).toContain('"left-pad" is not in the closed list');
    expect(problem).toContain("@astrojs/vue, vue, @astrojs/svelte, svelte");
  });

  it("refuses a package that looks like one of the list and is not, such as react or a scoped copy", () => {
    for (const name of ["react", "vue-router", "@vue/compiler-sfc", "@silverassist/vue", "Vue"]) {
      expect(declarationProblems({ dependencies: { [name]: "^1.0.0" } })).toHaveLength(1);
    }
  });

  it("refuses a range that was not tested: latest, *, empty, not a range, not a string", () => {
    for (const range of ["latest", "*", "x", "", "  ", "not a range", 3, null]) {
      const [problem, ...rest] = declarationProblems({ dependencies: { vue: range } });
      expect(rest).toEqual([]);
      expect(problem).toContain('"vue" needs a version range it was tested with');
    }
  });

  it("refuses a declaration that is not an object with dependencies, and any other key", () => {
    expect(declarationProblems([])).toHaveLength(1);
    expect(declarationProblems("vue")).toHaveLength(1);
    expect(declarationProblems({})[0]).toContain('"dependencies" must name at least one package');
    expect(declarationProblems({ dependencies: {} })[0]).toContain("at least one package");
    expect(declarationProblems({ dependencies: ["vue"] })[0]).toContain("at least one package");
    expect(
      declarationProblems({ dependencies: { vue: "^3.5.24" }, devDependencies: { vue: "^3" } }),
    ).toEqual(['packages.json has the key "devDependencies", and only "dependencies" is read.']);
  });
});

describe("the recipes that have a site of their own", () => {
  const own = () => constant<string[]>("OWN_SITE_RECIPES");
  const shared = () => callModule<string[]>(RECIPES, "sharedSiteRecipes");
  const declared = (name: string) =>
    Object.keys(callModule<Record<string, string>>(RECIPES, "declaredPackages", name));

  it("are recipes of the repository, and the shared site gets all the others", () => {
    for (const name of own()) expect(recipeNames()).toContain(name);
    expect(shared()).toEqual(recipeNames().filter((name) => !own().includes(name)));
    expect(own()).toEqual(["vue-island", "svelte-island"]);
    for (const name of own()) expect(shared()).not.toContain(name);
  });

  it("are exactly the recipes that declare a framework integration, so two of them never meet in astro.config.ts", () => {
    const addsFramework = recipeNames().filter((name) =>
      declared(name).some((pkg) => pkg.startsWith("@astrojs/")),
    );
    expect([...own()].sort()).toEqual(addsFramework.sort());
  });

  it("change astro.config.ts with a diff against the file of the kit, and no recipe of the shared site changes it", () => {
    for (const name of own()) {
      expect(recipeFiles(name).map((file) => file.path)).toContain("site/astro.config.ts.diff");
    }
    for (const name of shared()) {
      expect(recipeFiles(name).map((file) => file.path)).not.toContain("site/astro.config.ts.diff");
    }
  });

  it.each([
    ["vue-island", "vue", "@astrojs/vue"],
    ["svelte-island", "svelte", "@astrojs/svelte"],
  ])(
    "have a diff, for %s, that adds only the import and the integration, written against the file of the kit",
    (name, integration, pkg) => {
      const diff = read(`e2e/recipes/${name}/site/astro.config.ts.diff`);
      const kit = read("template/astro.config.ts");
      const removed = [...diff.matchAll(/^-(?!--)(.*)$/gm)].map((match) => match[1]);
      const added = [...diff.matchAll(/^\+(?!\+\+)(.*)$/gm)].map((match) => match[1]);
      // Every line it removes is a line of the kit, and what it adds is the import and the integration. Each one is written
      // against the pristine file, never against the file the other recipe leaves, so the two cannot share a site.
      for (const line of removed) expect(kit.split("\n")).toContain(line);
      expect(added).toEqual([
        `import ${integration} from "${pkg}";`,
        `  integrations: [react(), ${integration}(), sitemap(), reportFindings()],`,
      ]);
    },
  );

  it("declare, for vue-island, the integration and the runtime with the range they were tested with", () => {
    expect(callModule<Record<string, string>>(RECIPES, "declaredPackages", "vue-island")).toEqual({
      "@astrojs/vue": "^7.1.6",
      vue: "^3.5.47",
    });
  });

  it("declare, for svelte-island, the integration and the runtime with the range they were tested with", () => {
    expect(
      callModule<Record<string, string>>(RECIPES, "declaredPackages", "svelte-island"),
    ).toEqual({
      "@astrojs/svelte": "^9.1.6",
      svelte: "^5.60.2",
    });
  });

  it("are named by AGENTS.md, with the reason", () => {
    const text = read("AGENTS.md");
    expect(text).toContain("OWN_SITE_RECIPES");
    for (const name of own()) expect(text).toContain(name);
  });
});

describe("the combinations of recipes", () => {
  const combinations = () => constant<Record<string, string[]>>("COMBINATIONS");
  const own = () => constant<string[]>("OWN_SITE_RECIPES");
  const folders = () =>
    readdirSync(join(ROOT, "e2e", "combinations"), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
  const filesOf = (folder: string, prefix = ""): string[] =>
    readdirSync(join(folder, prefix), { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? filesOf(folder, `${prefix}${entry.name}/`) : [`${prefix}${entry.name}`],
    );

  it("are one folder each in e2e/combinations, and every folder there is a combination", () => {
    expect(Object.keys(combinations()).sort()).toEqual(folders());
    expect(Object.keys(combinations())).toEqual(["svelte-and-vue"]);
  });

  it("are not recipes: no guide, and the shared site never gets them", () => {
    for (const name of Object.keys(combinations())) {
      expect(recipeNames()).not.toContain(name);
      expect(GUIDES).not.toContain(`extend-${name}.md`);
    }
  });

  it("are made of recipes that have a site of their own, at least two, each one named once", () => {
    for (const recipes of Object.values(combinations())) {
      expect(recipes.length).toBeGreaterThanOrEqual(2);
      expect(new Set(recipes).size).toBe(recipes.length);
      for (const recipe of recipes) expect(own()).toContain(recipe);
    }
  });

  it("skip the diff of astro.config.ts of every recipe but the first, so each of those recipes has one to skip", () => {
    for (const recipes of Object.values(combinations())) {
      for (const recipe of recipes) {
        expect(recipeFiles(recipe).map((file) => file.path)).toContain("site/astro.config.ts.diff");
      }
    }
  });

  it("bring one diff of the config and the page that uses the frameworks together, and nothing else", () => {
    for (const name of Object.keys(combinations())) {
      expect(filesOf(join(ROOT, "e2e", "combinations", name)).sort()).toEqual([
        "site/astro.config.ts.diff",
        "site/src/pages/three-frameworks.astro",
      ]);
    }
  });

  it("have a diff that adds the import and the integration of the recipes after the first, written against the file the first leaves", () => {
    const diff = read("e2e/combinations/svelte-and-vue/site/astro.config.ts.diff");
    const svelte = read("e2e/recipes/svelte-island/site/astro.config.ts.diff");
    const lines = (text: string, sign: "-" | "+") =>
      [...text.matchAll(new RegExp(`^\\${sign}(?!\\${sign}\\${sign})(.*)$`, "gm"))].map(
        (match) => match[1],
      );
    // The file the Svelte guide leaves has what the Svelte diff adds, so what this one removes is a line of that file.
    const afterSvelte = [...read("template/astro.config.ts").split("\n"), ...lines(svelte, "+")];
    for (const line of lines(diff, "-")) expect(afterSvelte).toContain(line);
    expect(lines(diff, "+")).toEqual([
      'import vue from "@astrojs/vue";',
      "  integrations: [react(), svelte(), vue(), sitemap(), reportFindings()],",
    ]);
  });

  it("have a group in the spec, and the guide of the last recipe says so", () => {
    expect(SPEC).toContain('test.describe("three frameworks:');
    expect(read("docs/extend-svelte-island.md")).toContain("group `three frameworks`");
    expect(read("e2e/playwright.config.ts")).toContain("e2e/.build/three-site-repo/site/dist");
  });

  it("are named by AGENTS.md, with the reason", () => {
    const text = read("AGENTS.md");
    expect(text).toContain("COMBINATIONS");
    for (const name of Object.keys(combinations())) expect(text).toContain(name);
  });
});

describe("manifestVerdict, the check of package.json and the lock file after a recipe", () => {
  const entry = (version: string) => ({
    version,
    resolved: `https://registry.npmjs.org/x/-/x-${version}.tgz`,
  });
  const site = (): Manifests => ({
    packageJson: {
      name: "sitekit-site",
      scripts: { build: "astro build", "build:tokens": "node scripts/build-tokens.mjs" },
      dependencies: { astro: "^7.4.12", zod: "^4.6.7" },
      devDependencies: { typescript: "~6.0.3" },
      engines: { node: ">=22.23.4" },
    },
    lock: {
      packages: {
        "": { version: "0.0.0" },
        "node_modules/astro": entry("7.4.12"),
        "node_modules/zod": entry("4.6.7"),
        "node_modules/typescript": entry("6.0.3"),
        "node_modules/csstype": entry("3.2.3"),
      },
    },
  });
  /** The site after `npm install vue`: one more dependency, new packages, and a transitive one raised. */
  const withVue = (version = "3.5.47"): Manifests => {
    const after = site();
    (after.packageJson.dependencies as Record<string, string>).vue = `^${version}`;
    after.lock.packages["node_modules/vue"] = entry(version);
    after.lock.packages["node_modules/@vue/shared"] = entry(version);
    after.lock.packages["node_modules/csstype"] = entry("3.2.4");
    return after;
  };

  it("passes when nothing changed and nothing was declared, as with the recipes that share a site", () => {
    expect(manifestVerdict(site(), site())).toEqual({ ok: true, problems: [] });
  });

  it("passes when the declared package was added at a version of the range, and the lock grew with it", () => {
    expect(manifestVerdict(site(), withVue(), { vue: "^3.5.24" })).toEqual({
      ok: true,
      problems: [],
    });
  });

  it("ignores the bytes of the lock file: the order of the keys and a package that moved to another folder", () => {
    const after = withVue();
    after.lock.packages = Object.fromEntries(Object.entries(after.lock.packages).reverse());
    // csstype is no longer at the top: it is inside zod, at the same version as before.
    delete after.lock.packages["node_modules/csstype"];
    after.lock.packages["node_modules/zod/node_modules/csstype"] = entry("3.2.3");
    expect(manifestVerdict(site(), after, { vue: "^3.5.24" }).ok).toBe(true);
  });

  it("fails when a package was added and the recipe does not declare it, and names it", () => {
    const after = withVue();
    (after.packageJson.dependencies as Record<string, string>)["left-pad"] = "^1.3.0";
    const verdict = manifestVerdict(site(), after, { vue: "^3.5.24" });
    expect(verdict.ok).toBe(false);
    expect(verdict.problems).toEqual([
      'package.json: "left-pad" was added, and the recipe does not declare it.',
    ]);
  });

  it("fails when a recipe with no declaration adds a package", () => {
    const verdict = manifestVerdict(site(), withVue());
    expect(verdict.ok).toBe(false);
    expect(verdict.problems).toEqual([
      'package.json: "vue" was added, and the recipe does not declare it.',
    ]);
  });

  it("fails when a dependency was removed or its range changed", () => {
    const removed = site();
    delete (removed.packageJson.dependencies as Record<string, string>).zod;
    expect(manifestVerdict(site(), removed).problems).toEqual(['package.json: "zod" was removed.']);

    const changed = site();
    (changed.packageJson.dependencies as Record<string, string>).astro = "^8.0.0";
    expect(manifestVerdict(site(), changed).problems).toEqual([
      'package.json: "astro" changed from ^7.4.12 to ^8.0.0.',
    ]);
  });

  it("fails when a script, a dev dependency or any other field changed, and names where", () => {
    const after = site();
    (after.packageJson.scripts as Record<string, string>).build = "astro build --verbose";
    (after.packageJson.devDependencies as Record<string, string>).typescript = "~6.1.0";
    after.packageJson.engines = { node: ">=24" };
    after.packageJson.postinstall = "node steal.js";
    expect(manifestVerdict(site(), after).problems.sort()).toEqual([
      'package.json: "devDependencies.typescript" changed.',
      'package.json: "engines.node" changed.',
      'package.json: "postinstall" changed.',
      'package.json: "scripts.build" changed.',
    ]);
  });

  it("fails when the declared package is at a version outside the declared range", () => {
    const verdict = manifestVerdict(site(), withVue("3.4.0"), { vue: "^3.5.24" });
    expect(verdict.ok).toBe(false);
    expect(verdict.problems).toEqual([
      'package-lock.json: "vue" is at 3.4.0, which does not satisfy the declared range ^3.5.24.',
    ]);
  });

  it("fails when a declared package is missing from dependencies or from the lock", () => {
    expect(manifestVerdict(site(), site(), { vue: "^3.5.24" }).problems).toEqual([
      'package.json: "vue" is declared and is not in "dependencies".',
    ]);
    const after = withVue();
    delete after.lock.packages["node_modules/vue"];
    expect(manifestVerdict(site(), after, { vue: "^3.5.24" }).problems).toEqual([
      'package-lock.json: "vue" is declared and is not in the lock.',
    ]);
  });

  it("fails when a package left the lock file, or a direct dependency moved in it", () => {
    const removed = withVue();
    delete removed.lock.packages["node_modules/csstype"];
    expect(manifestVerdict(site(), removed, { vue: "^3.5.24" }).problems).toEqual([
      'package-lock.json: "csstype" is no longer in the lock.',
    ]);
    const moved = withVue();
    moved.lock.packages["node_modules/astro"] = entry("7.5.0");
    expect(manifestVerdict(site(), moved, { vue: "^3.5.24" }).problems).toEqual([
      'package-lock.json: "astro" moved from 7.4.12 to 7.5.0.',
    ]);
  });

  it("fails when an added package does not come from the public registry", () => {
    const after = withVue();
    after.lock.packages["node_modules/@vue/shared"] = {
      version: "3.5.47",
      resolved: "https://npm.pkg.github.com/download/@vue/shared/3.5.47/abc",
    };
    expect(manifestVerdict(site(), after, { vue: "^3.5.24" }).problems).toEqual([
      'package-lock.json: "@vue/shared" comes from https://npm.pkg.github.com/download/@vue/shared/3.5.47/abc.',
    ]);
  });
});

describe("independenceProblems, what a generated site must never have", () => {
  const clean = { packageJson: '{"name":"site"}', lock: '{"packages":{}}', hasNpmrc: false };

  it("is empty for a site with public packages only", () => {
    expect(independenceProblems(clean)).toEqual([]);
  });

  it("names a dependency on docs-sitekit, an .npmrc and a private registry", () => {
    expect(
      independenceProblems({ ...clean, packageJson: '{"devDependencies":{"docs-sitekit":"1"}}' }),
    ).toEqual(["the site depends on the CLI"]);
    expect(independenceProblems({ ...clean, hasNpmrc: true })).toEqual(["the site has an .npmrc"]);
    expect(
      independenceProblems({ ...clean, lock: '{"resolved":"https://npm.pkg.github.com/x"}' }),
    ).toEqual(["the lockfile points at a private registry"]);
  });
});
