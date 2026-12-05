import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { runCli } from "../../presentation";
import { loadSiteConfig } from "../../../template/src/infrastructure";
import { callModule } from "../support/esm";

const ROOT = join(__dirname, "..", "..", "..");
const TEMPLATE_ROOT = join(ROOT, "template");
const RECIPES = join(ROOT, "scripts", "recipes.mjs");
const RECIPE_DOCS = join(ROOT, "scripts", "build-recipe-docs.mjs");
const RECIPES_DIR = join(ROOT, "e2e", "recipes");

jest.setTimeout(60_000);

/** Git without the variables a hook sets, which would aim these commands at the real repository. */
const git = (cwd: string, ...args: string[]) =>
  execFileSync(
    "git",
    [
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.com",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    {
      cwd,
      stdio: "pipe",
      encoding: "utf8",
      env: Object.fromEntries(
        Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
      ),
    },
  );

const apply = (name: string, repository: string) =>
  callModule<string[]>(RECIPES, "applyRecipe", name, repository);
/** The recipes that share one site. The ones that have a site of their own are applied by the tests that name them. */
const sharedRecipes = () => callModule<string[]>(RECIPES, "sharedSiteRecipes");

let repo: string;
let site: string;

/** Run the CLI in the repository, in this process, and keep what it printed. */
function sitekit(...argv: string[]) {
  let out = "";
  let err = "";
  const code = runCli([...argv, "--root", repo], {
    out: (text) => (out += text),
    err: (text) => (err += text),
    cwd: repo,
    templateRoot: TEMPLATE_ROOT,
  });
  return { code, out, err };
}

const write = (path: string, text: string) => {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, text);
};
const manifests = () =>
  readFileSync(join(site, "package.json"), "utf8") +
  readFileSync(join(site, "package-lock.json"), "utf8");
const commit = (message: string) => {
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", message);
};

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "sitekit-recipes-"));
  site = join(repo, "site");
  git(repo, "init", "-q", "-b", "main");
  git(repo, "remote", "add", "origin", "https://github.com/demo/recipes.git");
  write(
    join(repo, "package.json"),
    JSON.stringify({
      name: "recipes",
      version: "1.0.0",
      description: "A project.",
      license: "MIT",
    }),
  );
  write(join(repo, "README.md"), "# Recipes\n\nA project.\n");
  write(join(repo, "docs", "getting-started.md"), "# Getting started\n\nInstall it.\n");
  write(join(repo, "examples", "basic", "README.md"), "# Basic example\n\nThe smallest.\n");
  expect(sitekit("init").code).toBe(0);
  const configPath = join(site, "sitekit.config.json");
  const config = JSON.parse(readFileSync(configPath, "utf8"));
  config.deploy.repositoryVisibility = "public";
  writeFileSync(configPath, JSON.stringify(config, null, 2));
  commit("A site made by init");
});
afterEach(() => rmSync(repo, { recursive: true, force: true }));

describe("every recipe applied to a site made by init", () => {
  it("leaves a config that the closed schema accepts, with the keys the recipes add", () => {
    const before = manifests();
    for (const name of sharedRecipes()) apply(name, repo);
    const config = loadSiteConfig(site);
    expect(config.collections.map((collection) => collection.id)).toEqual([
      "docs",
      "examples",
      "notes",
    ]);
    expect(config.stats).toHaveLength(3);
    expect(config.features.at(-1)?.icon).toBe("brand:custom/compass");
    expect(config.anonymize.denyPatterns).toEqual(["ACME-\\d{4}"]);
    // None of the recipes that share the site declares a package, so none adds one.
    expect(manifests()).toBe(before);
  });

  it("passes sitekit check", () => {
    for (const name of sharedRecipes()) apply(name, repo);
    const result = sitekit("check");
    expect(result.err).toBe("");
    expect(result.out).toMatch(/Safe to publish/);
  });

  it("writes every file of a recipe, and returns the paths it wrote", () => {
    const written = apply("tool-page", repo);
    expect(written).toEqual([
      "site/src/pages/configurator.astro",
      "site/src/presentation/tools/hero-snippet.ts",
    ]);
    for (const path of written) expect(existsSync(join(repo, path))).toBe(true);
  });

  it("says which recipe and which file when a change does not apply", () => {
    rmSync(join(site, "src", "presentation", "components", "site", "stat-row.tsx"));
    expect(() => apply("component", repo)).toThrow(
      /Recipe "component": site\/src\/presentation\/components\/site\/stat-row\.tsx\.diff does not apply/,
    );
  });
});

describe("a recipe that declares packages", () => {
  const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));
  const manifestsOf = () => ({
    packageJson: readJson(join(site, "package.json")),
    lock: readJson(join(site, "package-lock.json")),
  });
  const verdict = (before: object, after: object, declared: object) =>
    callModule<{ ok: boolean; problems: string[] }>(
      RECIPES,
      "manifestVerdict",
      before,
      after,
      declared,
    );
  let recipes: string;
  const recipe = (name: string, files: Record<string, string>) => {
    for (const [path, text] of Object.entries(files)) write(join(recipes, name, path), text);
  };

  /**
   * Apply a recipe from the temporary folder with an installer that edits the two files as npm does and writes down how
   * it was called, so the network is not needed. Returns what applyRecipe returned, or the message it threw.
   * `skipDiffs` is passed to applyRecipe, and `combination` applies the combination of that name with applyCombination instead.
   */
  const applyFrom = (
    name: string,
    recipesDir = recipes,
    { skipDiffs = [], combination = false }: { skipDiffs?: string[]; combination?: boolean } = {},
  ) => {
    const script = [
      `import { readFileSync, writeFileSync, appendFileSync } from "node:fs";`,
      `import { join } from "node:path";`,
      `const module = await import(${JSON.stringify(pathToFileURL(RECIPES).href)});`,
      `const [name, repository, recipesDir, log, skipDiffs, combination] = JSON.parse(process.argv[1]);`,
      `const install = (folder, packages) => {`,
      `  appendFileSync(log, JSON.stringify({ folder, packages }) + "\\n");`,
      `  const manifest = JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));`,
      `  const lock = JSON.parse(readFileSync(join(folder, "package-lock.json"), "utf8"));`,
      `  for (const [pkg, range] of Object.entries(packages)) {`,
      `    const version = range.replace(/^[^0-9]*/, "");`,
      `    manifest.dependencies[pkg] = "^" + version;`,
      `    lock.packages["node_modules/" + pkg] = { version, resolved: "https://registry.npmjs.org/" + pkg + ".tgz" };`,
      `  }`,
      `  writeFileSync(join(folder, "package.json"), JSON.stringify(manifest, null, 2));`,
      `  writeFileSync(join(folder, "package-lock.json"), JSON.stringify(lock, null, 2));`,
      `};`,
      `try {`,
      `  const written = combination`,
      `    ? module.applyCombination(name, repository, { install })`,
      `    : module.applyRecipe(name, repository, { recipesDir, install, skipDiffs });`,
      `  process.stdout.write(JSON.stringify({ written }));`,
      `} catch (error) {`,
      `  process.stdout.write(JSON.stringify({ error: error.message }));`,
      `}`,
    ].join("\n");
    const output = execFileSync(
      "node",
      [
        "--input-type=module",
        "-e",
        script,
        JSON.stringify([
          name,
          repo,
          recipesDir,
          join(recipes, "install.log"),
          skipDiffs,
          combination,
        ]),
      ],
      { encoding: "utf8" },
    );
    return JSON.parse(output) as { written?: string[]; error?: string };
  };
  const installs = () =>
    existsSync(join(recipes, "install.log"))
      ? readFileSync(join(recipes, "install.log"), "utf8")
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line))
      : [];

  beforeEach(() => {
    recipes = join(repo, "test-recipes");
  });

  it("gets its package: packages.json is not copied, the files are, and npm runs in the site for the packages", () => {
    recipe("with-vue", {
      "packages.json": JSON.stringify({ dependencies: { vue: "^3.5.24" } }),
      "site/src/pages/hello.astro": "<p>Hello</p>\n",
    });
    const before = manifestsOf();
    const result = applyFrom("with-vue");
    expect(result).toEqual({ written: ["site/src/pages/hello.astro"] });
    expect(existsSync(join(repo, "packages.json"))).toBe(false);
    expect(existsSync(join(site, "packages.json"))).toBe(false);
    expect(readFileSync(join(site, "src", "pages", "hello.astro"), "utf8")).toBe("<p>Hello</p>\n");
    expect(installs()).toEqual([{ folder: site, packages: { vue: "^3.5.24" } }]);
    expect(verdict(before, manifestsOf(), { vue: "^3.5.24" })).toEqual({ ok: true, problems: [] });
  });

  it("is a change that the check refuses when the recipe did not declare it", () => {
    recipe("with-vue", { "packages.json": JSON.stringify({ dependencies: { vue: "^3.5.24" } }) });
    const before = manifestsOf();
    applyFrom("with-vue");
    const refused = verdict(before, manifestsOf(), {});
    expect(refused.ok).toBe(false);
    expect(refused.problems).toEqual([
      'package.json: "vue" was added, and the recipe does not declare it.',
    ]);
  });

  it("stops on a package outside the list, names it, and writes and installs nothing", () => {
    recipe("with-left-pad", {
      "packages.json": JSON.stringify({ dependencies: { vue: "^3.5.24", "left-pad": "^1.3.0" } }),
      "site/src/pages/hello.astro": "<p>Hello</p>\n",
    });
    const before = manifests();
    const { error, written } = applyFrom("with-left-pad");
    expect(written).toBeUndefined();
    expect(error).toMatch(/^Recipe "with-left-pad": "left-pad" is not in the closed list/);
    expect(error).not.toContain('"vue" is not');
    expect(existsSync(join(site, "src", "pages", "hello.astro"))).toBe(false);
    expect(installs()).toEqual([]);
    expect(manifests()).toBe(before);
  });

  it("stops on a range that was not tested and on a file that is not JSON, naming the recipe", () => {
    recipe("latest", { "packages.json": JSON.stringify({ dependencies: { vue: "latest" } }) });
    expect(applyFrom("latest").error).toMatch(/^Recipe "latest": "vue" needs a version range/);
    recipe("broken", { "packages.json": "{ dependencies: " });
    expect(applyFrom("broken").error).toMatch(/^Recipe "broken": packages\.json is not valid JSON/);
    expect(installs()).toEqual([]);
  });

  it("is told apart from a recipe with no packages.json, which never runs npm and leaves the manifests as they were", () => {
    recipe("plain", { "site/src/pages/plain.astro": "<p>Plain</p>\n" });
    const before = manifests();
    expect(applyFrom("plain")).toEqual({ written: ["site/src/pages/plain.astro"] });
    expect(installs()).toEqual([]);
    expect(manifests()).toBe(before);
  });

  it("is not how the recipes that share a site work: none of them declares a package", () => {
    for (const name of sharedRecipes()) {
      expect(callModule<object>(RECIPES, "declaredPackages", name)).toEqual({});
      expect(
        callModule<Array<{ kind: string }>>(RECIPES, "recipeFiles", name).some(
          (file) => file.kind === "packages",
        ),
      ).toBe(false);
    }
  });

  it("lists packages.json among the files of the recipe, as kind packages, so a page can show it", () => {
    recipe("with-vue", {
      "packages.json": JSON.stringify({ dependencies: { vue: "^3.5.24" } }),
      "site/a.txt": "a",
    });
    const files = callModule<Array<{ path: string; kind: string }>>(
      RECIPES,
      "recipeFiles",
      "with-vue",
      recipes,
    );
    expect(files.map(({ path, kind }) => [path, kind])).toEqual([
      ["packages.json", "packages"],
      ["site/a.txt", "file"],
    ]);
    expect(callModule<object>(RECIPES, "declaredPackages", "with-vue", recipes)).toEqual({
      vue: "^3.5.24",
    });
  });

  describe("the recipe vue-island, on a site of its own", () => {
    const PAGE = "site/src/pages/vue-island.astro";
    const ISLAND = "site/src/presentation/tools/vue-counter.vue";
    const CONFIG = "site/astro.config.ts";
    // The installer writes its log in the folder of the test recipes, which a recipe of the repository does not create.
    beforeEach(() => mkdirSync(recipes, { recursive: true }));

    it("writes the page, the island and the integration, installs its two packages, and the site passes check", () => {
      const before = manifestsOf();
      expect(applyFrom("vue-island", RECIPES_DIR)).toEqual({ written: [CONFIG, PAGE, ISLAND] });
      const config = readFileSync(join(repo, CONFIG), "utf8");
      expect(config).toContain('import vue from "@astrojs/vue";');
      expect(config).toContain("integrations: [react(), vue(), sitemap(), reportFindings()],");
      expect(installs()).toEqual([
        { folder: site, packages: { "@astrojs/vue": "^7.1.6", vue: "^3.5.47" } },
      ]);
      expect(verdict(before, manifestsOf(), { "@astrojs/vue": "^7.1.6", vue: "^3.5.47" })).toEqual({
        ok: true,
        problems: [],
      });
      const result = sitekit("check");
      expect(result.err).toBe("");
      expect(result.out).toMatch(/Safe to publish/);
    });

    it("says which file does not apply when astro.config.ts is not the one of the kit", () => {
      const path = join(repo, CONFIG);
      writeFileSync(
        path,
        readFileSync(path, "utf8").replace(
          "integrations: [react(), ",
          "integrations: [react(), svelte(), ",
        ),
      );
      const { error, written } = applyFrom("vue-island", RECIPES_DIR);
      expect(written).toBeUndefined();
      expect(error).toMatch(/^Recipe "vue-island": site\/astro\.config\.ts\.diff does not apply/);
      expect(existsSync(join(repo, PAGE))).toBe(false);
      expect(installs()).toEqual([]);
    });

    it("imports the island with its extension, and every other import of the page and of the island is a file of the site", () => {
      applyFrom("vue-island", RECIPES_DIR);
      const page = readFileSync(join(repo, PAGE), "utf8");
      expect(page).toContain('from "@/presentation/tools/vue-counter.vue"');
      expect(page).not.toMatch(/from "[^"]*vue-counter"/);
      for (const [, target] of page.matchAll(/from "@\/([^"]+)"/g)) {
        const base = join(site, "src", target!);
        const found = ["", ".ts", ".tsx", ".astro", "/index.ts"].some((ending) => {
          try {
            return readFileSync(`${base}${ending}`) !== undefined;
          } catch {
            return false;
          }
        });
        expect([target, found]).toEqual([target, true]);
      }
    });

    it("draws the island with the classes of the tokens only, and gives its button a 44 px target", () => {
      applyFrom("vue-island", RECIPES_DIR);
      const island = readFileSync(join(repo, ISLAND), "utf8");
      expect(island).not.toMatch(/<style|#[0-9a-fA-F]{3,8}\b|rgba?\(|hsl|shadow|style="/);
      expect(island).toContain("min-h-11");
      expect(island).toContain("min-w-11");
      expect(island).toContain('<slot name="note" />');
    });
  });

  describe("the recipe svelte-island, on a site of its own", () => {
    const PAGE = "site/src/pages/svelte-island.astro";
    const ISLAND = "site/src/presentation/tools/svelte-counter.svelte";
    const CONFIG = "site/astro.config.ts";
    // The installer writes its log in the folder of the test recipes, which a recipe of the repository does not create.
    beforeEach(() => mkdirSync(recipes, { recursive: true }));

    it("writes the page, the island and the integration, installs its two packages, and the site passes check", () => {
      const before = manifestsOf();
      expect(applyFrom("svelte-island", RECIPES_DIR)).toEqual({ written: [CONFIG, PAGE, ISLAND] });
      const config = readFileSync(join(repo, CONFIG), "utf8");
      expect(config).toContain('import svelte from "@astrojs/svelte";');
      expect(config).toContain("integrations: [react(), svelte(), sitemap(), reportFindings()],");
      expect(installs()).toEqual([
        { folder: site, packages: { "@astrojs/svelte": "^9.1.6", svelte: "^5.60.2" } },
      ]);
      expect(
        verdict(before, manifestsOf(), { "@astrojs/svelte": "^9.1.6", svelte: "^5.60.2" }),
      ).toEqual({
        ok: true,
        problems: [],
      });
      const result = sitekit("check");
      expect(result.err).toBe("");
      expect(result.out).toMatch(/Safe to publish/);
    });

    it("says which file does not apply when astro.config.ts is not the one of the kit", () => {
      const path = join(repo, CONFIG);
      writeFileSync(
        path,
        readFileSync(path, "utf8").replace(
          "integrations: [react(), ",
          "integrations: [react(), vue(), ",
        ),
      );
      const { error, written } = applyFrom("svelte-island", RECIPES_DIR);
      expect(written).toBeUndefined();
      expect(error).toMatch(
        /^Recipe "svelte-island": site\/astro\.config\.ts\.diff does not apply/,
      );
      expect(existsSync(join(repo, PAGE))).toBe(false);
      expect(installs()).toEqual([]);
    });

    it("imports the island with its extension, and every other import of the page and of the island is a file of the site", () => {
      applyFrom("svelte-island", RECIPES_DIR);
      const page = readFileSync(join(repo, PAGE), "utf8");
      expect(page).toContain('from "@/presentation/tools/svelte-counter.svelte"');
      expect(page).not.toMatch(/from "[^"]*svelte-counter"/);
      for (const [, target] of page.matchAll(/from "@\/([^"]+)"/g)) {
        const base = join(site, "src", target!);
        const found = ["", ".ts", ".tsx", ".astro", "/index.ts"].some((ending) => {
          try {
            return readFileSync(`${base}${ending}`) !== undefined;
          } catch {
            return false;
          }
        });
        expect([target, found]).toEqual([target, true]);
      }
    });

    it("draws the island with the classes of the tokens only, and gives its button a 44 px target", () => {
      applyFrom("svelte-island", RECIPES_DIR);
      const island = readFileSync(join(repo, ISLAND), "utf8");
      expect(island).not.toMatch(/<style|#[0-9a-fA-F]{3,8}\b|rgba?\(|hsl|shadow|style="/);
      expect(island).toContain("min-h-11");
      expect(island).toContain("min-w-11");
      // Svelte 5: props and state are runes, and the slots are snippets. `<slot>` is the Svelte 4 syntax, deprecated in 5.
      expect(island).toContain("$props()");
      expect(island).toContain("$state(");
      expect(island).toContain("{@render note?.()}");
      expect(island).toContain("{@render children?.()}");
      expect(island).not.toContain("<slot");
    });
  });
  describe("the combination svelte-and-vue, the three frameworks on one site", () => {
    const CONFIG = "site/astro.config.ts";
    const SVELTE_PACKAGES = { "@astrojs/svelte": "^9.1.6", svelte: "^5.60.2" };
    const VUE_PACKAGES = { "@astrojs/vue": "^7.1.6", vue: "^3.5.47" };
    beforeEach(() => mkdirSync(recipes, { recursive: true }));

    /** The file of the kit with the diff of one recipe applied, as a reader of that guide has it. */
    const withRecipeDiff = (name: string) => {
      const folder = mkdtempSync(join(tmpdir(), "sitekit-diff-"));
      try {
        write(join(folder, CONFIG), readFileSync(join(TEMPLATE_ROOT, "astro.config.ts"), "utf8"));
        git(folder, "init", "-q", "-b", "main");
        git(folder, "apply", join(RECIPES_DIR, name, "site", "astro.config.ts.diff"));
        return readFileSync(join(folder, CONFIG), "utf8");
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    };

    it("writes both recipes and the page, installs the packages of both, and the site passes check", () => {
      const before = manifestsOf();
      const result = applyFrom("svelte-and-vue", RECIPES_DIR, { combination: true });
      expect(result.written).toEqual([
        CONFIG,
        "site/src/pages/svelte-island.astro",
        "site/src/presentation/tools/svelte-counter.svelte",
        "site/src/pages/vue-island.astro",
        "site/src/presentation/tools/vue-counter.vue",
        CONFIG,
        "site/src/pages/three-frameworks.astro",
      ]);
      expect(installs()).toEqual([
        { folder: site, packages: SVELTE_PACKAGES },
        { folder: site, packages: VUE_PACKAGES },
      ]);
      expect(verdict(before, manifestsOf(), { ...SVELTE_PACKAGES, ...VUE_PACKAGES })).toEqual({
        ok: true,
        problems: [],
      });
      const page = readFileSync(join(repo, "site/src/pages/three-frameworks.astro"), "utf8");
      expect(page).toContain('from "@/presentation/tools/svelte-counter.svelte"');
      expect(page).toContain('from "@/presentation/tools/vue-counter.vue"');
      expect(page).toContain('<CommandBox command="npx docs-sitekit check" client:load />');
      const check = sitekit("check");
      expect(check.err).toBe("");
      expect(check.out).toMatch(/Safe to publish/);
    });

    it("leaves one config with the three integrations, in the order of the kit's line", () => {
      applyFrom("svelte-and-vue", RECIPES_DIR, { combination: true });
      const config = readFileSync(join(repo, CONFIG), "utf8");
      expect(config).toContain('import react from "@astrojs/react";');
      expect(config).toContain('import svelte from "@astrojs/svelte";');
      expect(config).toContain('import vue from "@astrojs/vue";');
      expect(config).toContain(
        "integrations: [react(), svelte(), vue(), sitemap(), reportFindings()],",
      );
      expect(config.match(/integrations:/g)).toHaveLength(1);
    });

    it("adds to the kit's file what each recipe adds, and nothing else: the config is the two guides put together", () => {
      applyFrom("svelte-and-vue", RECIPES_DIR, { combination: true });
      const combined = readFileSync(join(repo, CONFIG), "utf8");
      // Take the Vue lines out and it is the file of the Svelte guide. Take the Svelte lines out and it is the file of the Vue guide.
      expect(combined.replace('import vue from "@astrojs/vue";\n', "").replace("vue(), ", "")).toBe(
        withRecipeDiff("svelte-island"),
      );
      expect(
        combined.replace('import svelte from "@astrojs/svelte";\n', "").replace("svelte(), ", ""),
      ).toBe(withRecipeDiff("vue-island"));
    });

    it("applies the diff of the second recipe to the file of the kit, and not to the file the first one left", () => {
      // This is why the combination exists: the guide of Vue is a diff against the kit, and it fails after the guide of Svelte.
      applyFrom("svelte-island", RECIPES_DIR);
      const { error, written } = applyFrom("vue-island", RECIPES_DIR);
      expect(written).toBeUndefined();
      expect(error).toMatch(/^Recipe "vue-island": site\/astro\.config\.ts\.diff does not apply/);
    });

    it("skips only the diff it is told to skip, and the rest of the recipe is written", () => {
      applyFrom("svelte-island", RECIPES_DIR);
      const result = applyFrom("vue-island", RECIPES_DIR, {
        skipDiffs: ["site/astro.config.ts.diff"],
      });
      expect(result.written).toEqual([
        "site/src/pages/vue-island.astro",
        "site/src/presentation/tools/vue-counter.vue",
      ]);
      expect(readFileSync(join(repo, CONFIG), "utf8")).not.toContain("vue()");
    });

    it("refuses to skip a file that is not a diff of the recipe, names its diffs, and writes nothing", () => {
      const { error, written } = applyFrom("vue-island", RECIPES_DIR, {
        skipDiffs: ["site/src/pages/vue-island.astro"],
      });
      expect(written).toBeUndefined();
      expect(error).toBe(
        'Recipe "vue-island": there is no diff "site/src/pages/vue-island.astro" to skip. Its diffs are: site/astro.config.ts.diff.',
      );
      expect(existsSync(join(repo, "site/src/pages/vue-island.astro"))).toBe(false);
      expect(installs()).toEqual([]);
    });

    it("says which combinations there are when the name is not one", () => {
      const { error } = applyFrom("svelte-and-react", RECIPES_DIR, { combination: true });
      expect(error).toBe(
        'There is no combination "svelte-and-react". The combinations are: svelte-and-vue.',
      );
    });

    it("says which file does not apply when astro.config.ts is not the one of the kit", () => {
      const path = join(repo, CONFIG);
      writeFileSync(
        path,
        readFileSync(path, "utf8").replace(
          "integrations: [react(), ",
          "integrations: [react(), x(), ",
        ),
      );
      const { error, written } = applyFrom("svelte-and-vue", RECIPES_DIR, { combination: true });
      expect(written).toBeUndefined();
      expect(error).toMatch(
        /^Recipe "svelte-island": site\/astro\.config\.ts\.diff does not apply/,
      );
    });
  });
});

describe("recipe collection", () => {
  it("stops sitekit check on a page that no group lists, and says how to fix it", () => {
    apply("collection", repo);
    expect(sitekit("check").code).toBe(0);
    write(join(repo, "notes", "draft.md"), "# Draft\n\nNot in a group yet.\n");
    const result = sitekit("check");
    expect(result.code).not.toBe(0);
    expect(result.err).toMatch(
      /draft is in no group of "Notes"\. Add it to a group, or remove the groups to sort by name\./,
    );
  });

  it("builds the documents in the order of the groups and of their items", () => {
    apply("collection", repo);
    const { collections } = loadSiteConfig(site);
    const notes = collections.find((collection) => collection.id === "notes")!;
    expect(notes.groups.map((group) => [group.name, group.items])).toEqual([
      ["Start", ["welcome", "glossary"]],
      ["Process", ["release-process"]],
    ]);
  });
});

describe("recipe component", () => {
  const STAT_ROW = "src/presentation/components/site/stat-row.tsx";

  it("add restores the file, keeps it once it was changed, and upgrade keeps it too", () => {
    rmSync(join(site, STAT_ROW));
    expect(sitekit("add", "stat-row", "--dir", "site").out).toContain(STAT_ROW);
    expect(readFileSync(join(site, STAT_ROW), "utf8")).toContain("text-fg-bright");

    apply("component", repo);
    const changed = readFileSync(join(site, STAT_ROW), "utf8");
    expect(changed).toContain("wrap-anywhere text-brand");
    expect(changed).not.toContain("wrap-anywhere text-fg-bright");

    const again = sitekit("add", "stat-row", "--dir", "site");
    expect(again.out).toContain("you changed it, kept; use --force to replace");
    expect(readFileSync(join(site, STAT_ROW), "utf8")).toBe(changed);

    commit("Change StatRow");
    const upgrade = sitekit("upgrade", "--dir", "site");
    expect(upgrade.out).toContain(`= site/${STAT_ROW} (you changed it, the kit did not, kept)`);
    expect(upgrade.out).toMatch(/0 replaced, 0 added, 1 kept, 0 to merge/);
    expect(readFileSync(join(site, STAT_ROW), "utf8")).toBe(changed);
    expect(git(repo, "status", "--porcelain").trim()).toBe("");
  });

  it("add --force writes the kit's version over the change", () => {
    apply("component", repo);
    sitekit("add", "stat-row", "--dir", "site", "--force");
    expect(readFileSync(join(site, STAT_ROW), "utf8")).toContain("wrap-anywhere text-fg-bright");
  });
});

describe("recipe safe-build", () => {
  it("makes check fail on a leak of the pattern, masked, and pass again once the text is allowed", () => {
    apply("safe-build", repo);
    expect(sitekit("check").code).toBe(0);
    write(join(repo, "docs", "ticket.md"), "# Ticket\n\nThe fix is tracked in ACME-1042.\n");
    const failed = sitekit("check");
    expect(failed.code).not.toBe(0);
    expect(failed.err).toContain('docs/ticket.md: deny-pattern-1 (high) "ACM…"');
    expect(failed.err).not.toContain("ACME-1042");

    const configPath = join(site, "sitekit.config.json");
    const config = JSON.parse(readFileSync(configPath, "utf8"));
    config.anonymize.allow = ["ACME-1042"];
    writeFileSync(configPath, JSON.stringify(config, null, 2));
    expect(sitekit("check").code).toBe(0);
  });
});

describe("recipe tokens", () => {
  const run = (script: string, args: string[] = []) =>
    spawnSync("node", [script, ...args], { cwd: site, encoding: "utf8" });

  it("the site has the script, which follows tokens.json and fails --check while the CSS is behind", () => {
    expect(readFileSync(join(site, "package.json"), "utf8")).toContain(
      '"build:tokens": "node scripts/build-tokens.mjs"',
    );
    expect(run("scripts/build-tokens.mjs", ["--check"]).status).toBe(0);
    apply("tokens", repo);
    const stale = run("scripts/build-tokens.mjs", ["--check"]);
    expect(stale.status).toBe(1);
    expect(stale.stderr).toMatch(/src\/styles\/tokens\.css is out of date/);
    expect(run("scripts/build-tokens.mjs").status).toBe(0);
    const css = readFileSync(join(site, "src", "styles", "tokens.css"), "utf8");
    expect(css).toContain("--sk-accent: #2dd4bf;");
    expect(css).toContain("--sk-accent-strong: #0f766e;");
    expect(css).toContain("--sk-accent: #0b5f59;");
    expect(run("scripts/build-tokens.mjs", ["--check"]).status).toBe(0);
  });

  it("writes the same CSS as the script of the kit for the tokens of the kit", () => {
    const before = readFileSync(join(site, "src", "styles", "tokens.css"), "utf8");
    expect(before).toBe(readFileSync(join(TEMPLATE_ROOT, "src", "styles", "tokens.css"), "utf8"));
    rmSync(join(site, "src", "styles", "tokens.css"));
    expect(run("scripts/build-tokens.mjs").status).toBe(0);
    expect(readFileSync(join(site, "src", "styles", "tokens.css"), "utf8")).toBe(before);
  });

  it("refuses a light set that does not have the keys of the dark one", () => {
    const file = join(site, "design", "tokens.json");
    const tokens = JSON.parse(readFileSync(file, "utf8"));
    delete tokens.themes.light.color["accent-strong"];
    writeFileSync(file, JSON.stringify(tokens));
    const result = run("scripts/build-tokens.mjs");
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/Only in dark: accent-strong/);
  });

  it("the contrast script passes for the new accent and for the default one", () => {
    expect(run("scripts/build-tokens.mjs").status).toBe(0);
    apply("tokens", repo);
    const result = run("scripts/check-contrast.mjs");
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/^102 pairs reach the contrast they need\./);
  });

  it.each([
    [
      "accent-strong",
      "#6d28d9",
      /dark: accent-strong #6d28d9 on surface-3 #1c1c21 is 2\.39:1, the focus ring needs 3:1/,
    ],
    ["accent", "#3b3b46", /dark: accent #3b3b46 on bg #09090b is \d\.\d\d:1, text needs 4\.5:1/],
    [
      "accent-contrast",
      "#a1a1aa",
      /dark: accent-contrast #a1a1aa on accent-strong #0f766e is [\d.]+:1, text on a fill needs 4\.5:1/,
    ],
  ])("the contrast script names the pair of a bad %s", (token, color, message) => {
    apply("tokens", repo);
    const file = join(site, "design", "tokens.json");
    const tokens = JSON.parse(readFileSync(file, "utf8"));
    tokens.color[token] = color;
    writeFileSync(file, JSON.stringify(tokens));
    const result = run("scripts/check-contrast.mjs");
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(message);
    expect(result.stderr).toMatch(/\d+ of 102 pairs are too low\./);
  });

  it("the contrast script finds a pair that is low only in the light set", () => {
    apply("tokens", repo);
    const file = join(site, "design", "tokens.json");
    const tokens = JSON.parse(readFileSync(file, "utf8"));
    tokens.themes.light.color.accent = "#7dd3c8";
    writeFileSync(file, JSON.stringify(tokens));
    const result = run("scripts/check-contrast.mjs");
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/light: accent #7dd3c8 on bg #ffffff/);
    expect(result.stderr).not.toMatch(/dark:/);
  });
});

describe("the pages of the guides", () => {
  const DOCS = join(ROOT, "docs");
  const build = (docs: string, ...args: string[]) =>
    spawnSync("node", [RECIPE_DOCS, "--docs", docs, ...args], { encoding: "utf8" });
  let copy: string;
  beforeEach(() => {
    copy = join(repo, "docs-copy");
    cpSync(DOCS, copy, { recursive: true });
  });

  it("are up to date: they show the files of the folders of the recipes", () => {
    const result = build(DOCS, "--check");
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
  });

  it("fail the check when a file shown differs from its fixture, name the page, and are repaired by a run", () => {
    const page = join(copy, "extend-tool-page.md");
    writeFileSync(
      page,
      readFileSync(page, "utf8").replace("Read the changelog", "Read the history"),
    );
    const stale = build(copy, "--check");
    expect(stale.status).toBe(1);
    expect(stale.stderr).toContain("docs/extend-tool-page.md is out of date");
    expect(readFileSync(page, "utf8")).toContain("Read the history");

    expect(build(copy).status).toBe(0);
    expect(readFileSync(page, "utf8")).toContain("Read the changelog");
    expect(build(copy, "--check").status).toBe(0);
  });

  it("fill a marker that has no block yet, and fail on a file the recipe does not have", () => {
    write(
      join(copy, "new.md"),
      "# New\n\n<!-- recipe-file: collection notes/welcome.md -->\n<!-- /recipe-file -->\n",
    );
    expect(build(copy).status).toBe(0);
    const text = readFileSync(join(copy, "new.md"), "utf8");
    expect(text).toContain('```md title="notes/welcome.md"');
    expect(text).toContain("Short notes the team keeps next to the code.");

    write(
      join(copy, "bad.md"),
      "<!-- recipe-file: collection notes/nope.md -->\n<!-- /recipe-file -->\n",
    );
    const failed = build(copy);
    expect(failed.status).toBe(1);
    expect(failed.stderr).toMatch(/Recipe "collection" has no file notes\/nope\.md\. It has: /);
  });

  it("print the install command from packages.json, repair it when it was edited, and fail for a recipe with no packages", () => {
    const page = join(copy, "extend-vue-island.md");
    const command = "npm install @astrojs/vue@^7.1.6 vue@^3.5.47";
    expect(readFileSync(page, "utf8")).toContain(`\`\`\`bash\ncd site\n${command}\n\`\`\``);

    writeFileSync(page, readFileSync(page, "utf8").replace(command, "npm install vue@latest"));
    const stale = build(copy, "--check");
    expect(stale.status).toBe(1);
    expect(stale.stderr).toContain("docs/extend-vue-island.md is out of date");
    expect(build(copy).status).toBe(0);
    expect(readFileSync(page, "utf8")).toContain(command);
    expect(readFileSync(page, "utf8")).not.toContain("vue@latest");
    expect(build(copy, "--check").status).toBe(0);

    write(
      join(copy, "no-packages.md"),
      "<!-- recipe-install: collection -->\n<!-- /recipe-install -->\n",
    );
    const failed = build(copy);
    expect(failed.status).toBe(1);
    expect(failed.stderr).toContain('Recipe "collection" declares no packages');
  });

  it("show a diff with the name of the file it changes, not of the diff", () => {
    const page = readFileSync(join(DOCS, "extend-tokens.md"), "utf8");
    expect(page).toContain('```diff title="site/design/tokens.json"');
    expect(page).not.toContain('title="site/design/tokens.json.diff"');
  });
});
