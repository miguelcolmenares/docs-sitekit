import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initSite, LOCK_FILE } from "../../application";
import type { SiteLock, TemplateSource } from "../../application";
import { nodeEnvironment, nodeFileSystem, packagedTemplate, sha256 } from "../../infrastructure";
import { runCli } from "../../presentation";

const ROOT = join(__dirname, "..", "..", "..");
const TEMPLATE_ROOT = join(ROOT, "template");
const current = packagedTemplate(TEMPLATE_ROOT);

jest.setTimeout(60_000);

/**
 * The sites that add a framework, and what each one puts in the site. `name` is how the guide and the report call it. A site with
 * one framework is one recipe. The site with both is the two recipes and the combination (scripts/recipes.mjs, COMBINATIONS).
 */
interface Framework {
  name: string;
  recipes: string[];
  combination?: string;
  /** The words of the frameworks: `svelte` for the import, the integration and the package `@astrojs/svelte`. */
  words: string[];
  islands: string[];
  pages: string[];
  extensions: string[];
}
const ISLAND = (word: string, extension: string) =>
  `src/presentation/tools/${word}-counter${extension}`;
const FRAMEWORKS: Framework[] = [
  {
    name: "Vue",
    recipes: ["vue-island"],
    words: ["vue"],
    islands: [ISLAND("vue", ".vue")],
    pages: ["src/pages/vue-island.astro"],
    extensions: [".vue"],
  },
  {
    name: "Svelte",
    recipes: ["svelte-island"],
    words: ["svelte"],
    islands: [ISLAND("svelte", ".svelte")],
    pages: ["src/pages/svelte-island.astro"],
    extensions: [".svelte"],
  },
  {
    name: "Svelte and Vue",
    recipes: ["svelte-island", "vue-island"],
    combination: "svelte-and-vue",
    words: ["svelte", "vue"],
    islands: [ISLAND("svelte", ".svelte"), ISLAND("vue", ".vue")],
    pages: [
      "src/pages/svelte-island.astro",
      "src/pages/vue-island.astro",
      "src/pages/three-frameworks.astro",
    ],
    extensions: [".svelte", ".vue"],
  },
];

const importLine = (word: string) => `import ${word} from "@astrojs/${word}";`;
const recipePath = (name: string, ...path: string[]) => join(ROOT, "e2e", "recipes", name, ...path);
/** The packages the recipes of a site declare, as { name: range }. */
const packagesOf = ({ recipes }: Framework) =>
  Object.assign(
    {},
    ...recipes.map(
      (recipe) =>
        JSON.parse(readFileSync(recipePath(recipe, "packages.json"), "utf8")).dependencies,
    ),
  ) as Record<string, string>;
const MANIFESTS = ["package.json", "package-lock.json"];
const CONFIG = "astro.config.ts";
const KIT_FILES = [...MANIFESTS, CONFIG];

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

/**
 * The kit one release later than the one that made the site. The current template is the later kit; the earlier one is the
 * same files with the changes named here undone, so the test stays true to the real files without a copy of an old release.
 */
type Change = "dependency" | "config";
function earlierKit(changes: Change[]): TemplateSource {
  const files = current.files().map((file) => {
    if (changes.includes("dependency") && file.path === "package.json") {
      const json = JSON.parse(file.content);
      json.dependencies.zod = "^3.0.0";
      return { ...file, content: JSON.stringify(json) };
    }
    if (changes.includes("dependency") && file.path === "package-lock.json") {
      const json = JSON.parse(file.content);
      json.packages["node_modules/zod"].version = "3.0.0";
      return { ...file, content: JSON.stringify(json) };
    }
    if (changes.includes("config") && file.path === CONFIG) {
      return {
        ...file,
        content: file.content.replace("\nexport default", "\n// an earlier line\nexport default"),
      };
    }
    return file;
  });
  return { ...current, files: () => files, version: () => "0.4.0" };
}

let repo: string;
let site: string;
const at = (path: string) => join(site, path);
const read = (path: string) => readFileSync(at(path), "utf8");
const manifest = () => JSON.parse(read("package.json")) as { dependencies: Record<string, string> };
const lockPackages = () =>
  Object.keys((JSON.parse(read("package-lock.json")) as { packages: object }).packages);

function sitekit(command: string, ...args: string[]) {
  let out = "";
  let err = "";
  const code = runCli([command, "--root", repo, ...args], {
    out: (text) => (out += text),
    err: (text) => (err += text),
    cwd: repo,
    templateRoot: TEMPLATE_ROOT,
  });
  return { code, out, err };
}

/** Every file of the repository with its text, outside `.git`, to compare before and after. */
function snapshot(directory: string, prefix = ""): Record<string, string> {
  return Object.assign(
    {},
    ...readdirSync(directory, { withFileTypes: true })
      .filter((entry) => entry.name !== ".git")
      .map((entry) =>
        entry.isDirectory()
          ? snapshot(join(directory, entry.name), `${prefix}${entry.name}/`)
          : { [`${prefix}${entry.name}`]: readFileSync(join(directory, entry.name), "utf8") },
      ),
  );
}

/**
 * Make the site with a kit, then add the framework to it as its guide says: the files of the recipe, its diff of `astro.config.ts`,
 * and the two packages in the manifest and the lock, as `npm install` writes them (the test makes no request to the network).
 */
function frameworkSite(framework: Framework, kit: TemplateSource, { extensions = false } = {}) {
  const packages = packagesOf(framework);
  initSite(
    { fs: nodeFileSystem, env: nodeEnvironment, template: kit, hash: sha256 },
    { root: repo, siteDir: "site" },
  );
  const configPath = at("sitekit.config.json");
  const config = JSON.parse(readFileSync(configPath, "utf8"));
  config.deploy.repositoryVisibility = "public";
  writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "A site made by init");

  // Each recipe brings its files. The first one brings its diff of the config. The others bring theirs against the file of the kit,
  // which does not apply after the first, so a combination brings one that does (applyCombination does the same).
  for (const recipe of framework.recipes) {
    cpSync(recipePath(recipe, "site", "src"), at("src"), { recursive: true });
  }
  git(repo, "apply", recipePath(framework.recipes[0]!, "site", "astro.config.ts.diff"));
  if (framework.combination) {
    const folder = join(ROOT, "e2e", "combinations", framework.combination, "site");
    cpSync(join(folder, "src"), at("src"), { recursive: true });
    git(repo, "apply", join(folder, "astro.config.ts.diff"));
  }
  if (extensions) {
    writeFileSync(
      at(CONFIG),
      read(CONFIG).replace(
        "vite: { plugins: [tailwindcss()] },",
        `vite: { plugins: [tailwindcss()], resolve: { extensions: ${extensionsOf(framework)} } },`,
      ),
    );
  }
  const json = JSON.parse(read("package.json"));
  Object.assign(json.dependencies, packages);
  writeFileSync(at("package.json"), `${JSON.stringify(json, null, 2)}\n`);
  const lock = JSON.parse(read("package-lock.json"));
  for (const [name, range] of Object.entries(packages)) {
    lock.packages[`node_modules/${name}`] = { version: range.replace(/^\D+/, "") };
  }
  writeFileSync(at("package-lock.json"), `${JSON.stringify(lock, null, 2)}\n`);
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", `Add ${framework.name}`);
}

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "sitekit-upgrade-framework-"));
  site = join(repo, "site");
  git(repo, "init", "-q", "-b", "main");
  git(repo, "remote", "add", "origin", "https://github.com/demo/framework-site.git");
  writeFileSync(
    join(repo, "package.json"),
    JSON.stringify({
      name: "framework-site",
      version: "1.0.0",
      description: "A project.",
      license: "MIT",
    }),
  );
  writeFileSync(join(repo, "README.md"), "# Framework site\n\nA project.\n");
  mkdirSync(join(repo, "docs"));
  writeFileSync(join(repo, "docs", "start.md"), "# Start\n\nInstall it.\n");
});
afterEach(() => rmSync(repo, { recursive: true, force: true }));

/** The `resolve.extensions` a site of its own adds to the config, as the text of the array. */
const extensionsOf = ({ extensions }: Framework) =>
  JSON.stringify([".mjs", ".js", ".ts", ...extensions]).replace(/,/g, ", ");

/** Nothing the site added is gone: the packages, the integration, the island and the page. */
function expectSiteIntact(framework: Framework, before: Record<string, string>) {
  const packages = packagesOf(framework);
  expect(manifest().dependencies).toMatchObject(packages);
  expect(lockPackages()).toEqual(
    expect.arrayContaining(Object.keys(packages).map((name) => `node_modules/${name}`)),
  );
  for (const word of framework.words) {
    expect(read(CONFIG)).toContain(importLine(word));
    expect(read(CONFIG)).toContain(`${word}()`);
  }
  for (const path of [...KIT_FILES, ...framework.islands, ...framework.pages]) {
    expect(read(path)).toBe(before[`site/${path}`]);
  }
}

describe.each(FRAMEWORKS)("sitekit upgrade on a site with $name islands", (framework) => {
  const packages = packagesOf(framework);
  const siteWith = (kit: TemplateSource, options?: { extensions?: boolean }) =>
    frameworkSite(framework, kit, options);
  const expectIntact = (before: Record<string, string>) => expectSiteIntact(framework, before);

  it("keeps every file and has nothing to merge when the kit changed nothing", () => {
    siteWith(current);
    const before = snapshot(repo);
    const { code, out } = sitekit("upgrade");
    expect(code).toBe(0);
    for (const path of KIT_FILES)
      expect(out).toContain(`= site/${path} (you changed it, the kit did not, kept)`);
    expect(out).toContain("0 replaced, 0 added, 3 kept, 0 to merge");
    expect(out).not.toContain(".sitekit-new");
    expect(snapshot(repo)).toEqual(before);
    expectIntact(before);
  });

  it("leaves the manifest and the lock to merge when the kit bumps a dependency", () => {
    siteWith(earlierKit(["dependency"]));
    const before = snapshot(repo);
    const { code, out } = sitekit("upgrade");
    expect(code).toBe(0);
    expect(out).toContain("! site/package.json (you and the kit both changed it");
    expect(out).toContain("! site/package-lock.json (you and the kit both changed it");
    expect(out).toContain("= site/astro.config.ts");
    expect(out).toContain("run `npm install` in site/");
    for (const path of MANIFESTS) {
      expect(existsSync(at(`${path}.sitekit-new`))).toBe(true);
      for (const word of framework.words) {
        expect(read(`${path}.sitekit-new`)).not.toContain(`@astrojs/${word}`);
      }
    }
    expect(existsSync(at(`${CONFIG}.sitekit-new`))).toBe(false);
    expect(JSON.parse(read("package.json.sitekit-new")).dependencies.zod).toBe(
      JSON.parse(readFileSync(join(TEMPLATE_ROOT, "package.json"), "utf8")).dependencies.zod,
    );
    expectIntact(before);
    expect(sitekit("check").out).toMatch(/Safe to publish/);
  });

  it("leaves astro.config.ts to merge when the kit changes it", () => {
    siteWith(earlierKit(["config"]));
    const before = snapshot(repo);
    const { out } = sitekit("upgrade");
    expect(out).toContain("! site/astro.config.ts (you and the kit both changed it");
    expect(out).toContain("= site/package.json");
    expect(out).not.toContain("run `npm install`");
    expect(read(`${CONFIG}.sitekit-new`)).toBe(readFileSync(join(TEMPLATE_ROOT, CONFIG), "utf8"));
    for (const word of framework.words) expect(read(`${CONFIG}.sitekit-new`)).not.toContain(word);
    for (const path of MANIFESTS) expect(existsSync(at(`${path}.sitekit-new`))).toBe(false);
    expectIntact(before);
    expect(sitekit("check").out).toMatch(/Safe to publish/);
  });

  it("leaves all three to merge when the kit changed all three, and still touches nothing of the site", () => {
    siteWith(earlierKit(["dependency", "config"]));
    const before = snapshot(repo);
    const { out } = sitekit("upgrade");
    expect(out).toContain("0 replaced, 0 added, 0 kept, 3 to merge");
    for (const path of KIT_FILES) expect(existsSync(at(`${path}.sitekit-new`))).toBe(true);
    expectIntact(before);
    // Only the three companions and the lock are new or changed: the island, the page and the content are as they were.
    const after = snapshot(repo);
    const changed = Object.keys({ ...before, ...after }).filter(
      (path) => before[path] !== after[path],
    );
    expect(changed.sort()).toEqual(
      [...KIT_FILES.map((path) => `site/${path}.sitekit-new`), `site/${LOCK_FILE}`].sort(),
    );
    const lock = JSON.parse(read(LOCK_FILE)) as SiteLock;
    expect(lock.sitekit).toBe(current.version());
    for (const path of KIT_FILES) {
      expect(lock.files[path]).toBe(JSON.parse(before[`site/${LOCK_FILE}`] as string).files[path]);
    }
  });

  it("keeps a resolve.extensions of your own in astro.config.ts, whether or not the kit changed the file", () => {
    for (const changes of [[], ["config"]] as Change[][]) {
      rmSync(site, { recursive: true, force: true });
      git(repo, "add", "-A");
      git(repo, "commit", "-q", "--allow-empty", "-m", "Start again");
      siteWith(changes.length === 0 ? current : earlierKit(changes), { extensions: true });
      const before = snapshot(repo);
      sitekit("upgrade");
      expect(read(CONFIG)).toContain(`extensions: ${extensionsOf(framework)}`);
      expectIntact(before);
    }
  });

  it("writes nothing in a dry run and says what it would leave to merge", () => {
    siteWith(earlierKit(["dependency", "config"]));
    const before = snapshot(repo);
    const { code, out } = sitekit("upgrade", "--dry-run");
    expect(code).toBe(0);
    expect(out).toContain("Dry run: nothing was written.");
    expect(out).toContain("3 to merge");
    expect(snapshot(repo)).toEqual(before);
  });

  it("finds the same conflicts at the next upgrade, and the site is still intact", () => {
    siteWith(earlierKit(["dependency"]));
    sitekit("upgrade");
    git(repo, "add", "-A");
    git(repo, "commit", "-q", "-m", "Upgrade");
    const before = snapshot(repo);
    const { out } = sitekit("upgrade");
    expect(out).toContain("! site/package.json");
    expect(out).toContain("! site/package-lock.json");
    expectIntact(before);
  });

  it("never removes a package the site added, whatever the kit changes in its dependencies", () => {
    siteWith(earlierKit(["dependency"]));
    const json = JSON.parse(read("package.json"));
    json.dependencies["date-fns"] = "^4.1.0";
    json.devDependencies["@types/own"] = "^1.0.0";
    writeFileSync(at("package.json"), `${JSON.stringify(json, null, 2)}\n`);
    git(repo, "add", "-A");
    git(repo, "commit", "-q", "-m", "More packages");
    sitekit("upgrade");
    const after = JSON.parse(read("package.json"));
    expect(after.dependencies).toMatchObject({ ...packages, "date-fns": "^4.1.0" });
    expect(after.devDependencies["@types/own"]).toBe("^1.0.0");
  });

  it("passes sitekit check on the site, with the files to merge next to it", () => {
    siteWith(earlierKit(["dependency", "config"]));
    sitekit("upgrade");
    const { code, out, err } = sitekit("check");
    expect(err).toBe("");
    expect(code).toBe(0);
    expect(out).toMatch(/Safe to publish/);
  });
});
