import { execFileSync } from "node:child_process";
import {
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
import { runCli } from "../../presentation";
import { callModule } from "../support/esm";

/** A git hook sets GIT_DIR and GIT_INDEX_FILE, which would aim `git init` at the real repository. */
const GIT_FREE_ENV = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
);

const ROOT = join(__dirname, "..", "..", "..");
const TEMPLATE_ROOT = join(ROOT, "template");
const FLAVORS = join(ROOT, "scripts", "flavors.mjs");
const RECIPES = join(ROOT, "scripts", "recipes.mjs");
const FIXTURES = join(ROOT, "e2e", "flavors");

jest.setTimeout(60_000);

let repo: string;
let site: string;

const write = (path: string, text: string) => {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, text);
};
const tree = (folder: string, prefix = ""): string[] =>
  readdirSync(join(folder, prefix), { withFileTypes: true })
    .filter((entry) => entry.name !== "node_modules")
    .flatMap((entry) => {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      return entry.isDirectory() ? tree(folder, path) : [path];
    })
    .sort();
/** What a flavor should put in a site, read from the registry and from `flavor.json`, which the code under test does not read. */
const registry = JSON.parse(readFileSync(join(TEMPLATE_ROOT, "registry.json"), "utf8")) as {
  components: Record<string, { flavors?: Record<string, { files: string[] }> }>;
};
const listedFor = (flavor: string) =>
  Object.values(registry.components)
    .flatMap((entry) => entry.flavors?.[flavor]?.files ?? [])
    .sort();
/** The packages a flavor adds over a React site: those of its own manifest that the template's does not have. */
const readManifest = (path: string) =>
  JSON.parse(readFileSync(path, "utf8")) as { dependencies: Record<string, string> };
const packagesOf = (flavor: string) =>
  Object.keys(readManifest(join(TEMPLATE_ROOT, "flavors", flavor, "package.json")).dependencies)
    .filter((name) => !(name in readManifest(join(TEMPLATE_ROOT, "package.json")).dependencies))
    .sort();
const manifest = () =>
  JSON.parse(readFileSync(join(site, "package.json"), "utf8")) as {
    dependencies: Record<string, string>;
  };

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "sitekit-flavors-"));
  site = join(repo, "site");
  execFileSync("git", ["init", "-q", "-b", "main"], { cwd: repo, env: GIT_FREE_ENV });
  execFileSync("git", ["remote", "add", "origin", "https://github.com/demo/flavors.git"], {
    cwd: repo,
    env: GIT_FREE_ENV,
  });
  write(
    join(repo, "package.json"),
    JSON.stringify({
      name: "flavors",
      version: "1.0.0",
      description: "A project.",
      license: "MIT",
    }),
  );
  write(join(repo, "README.md"), "# Flavors\n\nA project.\n");
  write(join(repo, "docs", "getting-started.md"), "# Getting started\n\nInstall it.\n");
  const code = runCli(["init", "--root", repo], {
    out: () => undefined,
    err: () => undefined,
    cwd: repo,
    templateRoot: TEMPLATE_ROOT,
  });
  expect(code).toBe(0);
});
afterEach(() => rmSync(repo, { recursive: true, force: true }));

describe("a site made by init, without a flavor", () => {
  it("is the site it always was: no flavors folder, no Vue or Svelte file, no Vue or Svelte package", () => {
    const paths = tree(site);
    expect(paths.filter((path) => path.startsWith("flavors/"))).toEqual([]);
    expect(paths.filter((path) => /\.(vue|svelte)$/.test(path))).toEqual([]);
    expect(Object.keys(manifest().dependencies)).not.toContain("vue");
    expect(Object.keys(manifest().dependencies)).not.toContain("svelte");
    expect(readFileSync(join(site, "astro.config.ts"), "utf8")).not.toMatch(/vue|svelte/);
  });
});

describe.each(["vue", "svelte"] as const)("applyFlavorOverReact, the %s flavor", (flavor) => {
  const listed = listedFor(flavor);
  const flavorPackages = packagesOf(flavor);
  const extension = `.${flavor}`;
  const majors =
    flavor === "vue"
      ? { framework: /^\^3\./, integration: /^\^7\./ }
      : { framework: /^\^5\./, integration: /^\^9\./ };
  const apply = () =>
    callModule<{ written: string[]; dependencies: string[] }>(
      FLAVORS,
      "applyFlavorOverReact",
      flavor,
      site,
      TEMPLATE_ROOT,
    );

  it("knows the flavors of the template by the folders in template/flavors", () => {
    expect(callModule<string[]>(FLAVORS, "flavorNames", TEMPLATE_ROOT)).toEqual(["svelte", "vue"]);
  });

  it("copies the files of the flavor over the site, and not flavor.json", () => {
    const before = tree(site);
    const { written } = apply();
    // The config replaces the site's own, and every file that the registry lists for the flavor is new in the site.
    expect([...written].sort()).toEqual(["astro.config.ts", ...listed].sort());
    expect(listed).toContain(`src/presentation/components/site/tone-badge${extension}`);
    expect(tree(site).filter((path) => !before.includes(path))).toEqual(listed);
    for (const path of written.filter((file) => file !== "astro.config.ts")) {
      expect(readFileSync(join(site, path), "utf8")).toBe(
        readFileSync(join(TEMPLATE_ROOT, "flavors", flavor, path), "utf8"),
      );
    }
    // The config is the one of the flavor with React back in, because this site has both.
    expect(readFileSync(join(site, "astro.config.ts"), "utf8")).toMatch(
      new RegExp(`integrations: \\[react\\(\\), ${flavor}\\(\\), sitemap\\(\\)`),
    );
    expect(existsSync(join(site, "flavor.json"))).toBe(false);
  });

  it("leaves the manifest of the flavor, its lock, its tsconfig and the eight swapped files out: React draws their icons here", () => {
    const before = (path: string) => readFileSync(join(site, path), "utf8");
    const tsconfig = before("tsconfig.json");
    const header = before("src/presentation/components/site/site-header.astro");
    const { written } = apply();
    expect(
      written.filter((path) => /package|tsconfig|code-blocks|callout-icons|\.astro$/.test(path)),
    ).toEqual([]);
    expect(before("tsconfig.json")).toBe(tsconfig);
    expect(before("src/presentation/components/site/site-header.astro")).toBe(header);
    expect(header).toMatch(/lucide-react/);
  });

  it("adds the packages of the flavor to the dependencies, in order, and keeps every other one", () => {
    const before = manifest().dependencies;
    expect(apply().dependencies).toEqual(flavorPackages);
    expect(flavorPackages).toEqual(
      expect.arrayContaining([flavor, `@astrojs/${flavor}`, `@lucide/${flavor}`]),
    );
    const after = manifest().dependencies;
    expect(Object.keys(after)).toEqual(Object.keys(after).sort());
    expect(after[flavor]).toMatch(majors.framework);
    expect(after[`@astrojs/${flavor}`]).toMatch(majors.integration);
    expect(after[`@lucide/${flavor}`]).toMatch(/^\^1\./);
    for (const [name, range] of Object.entries(before)) expect(after[name]).toBe(range);
    expect(Object.keys(after).length).toBe(Object.keys(before).length + flavorPackages.length);
  });

  it("leaves the lockfile alone, and the React files and packages where they are", () => {
    const lock = readFileSync(join(site, "package-lock.json"), "utf8");
    const react = readFileSync(
      join(site, "src/presentation/components/site/tone-badge.tsx"),
      "utf8",
    );
    apply();
    expect(readFileSync(join(site, "package-lock.json"), "utf8")).toBe(lock);
    expect(
      readFileSync(join(site, "src/presentation/components/site/tone-badge.tsx"), "utf8"),
    ).toBe(react);
    expect(Object.keys(manifest().dependencies)).toEqual(
      expect.arrayContaining(["react", "react-dom", "@astrojs/react"]),
    );
  });

  it("says which flavors there are when the name is wrong", () => {
    expect(() =>
      callModule(FLAVORS, "applyFlavorOverReact", "angular", site, TEMPLATE_ROOT),
    ).toThrow(/There is no flavor "angular"\. The flavors are: svelte, vue\./);
  });

  it("takes a fixture of the e2e that applies on top of it: a diff of ItemCard and a page", () => {
    apply();
    const written = callModule<string[]>(RECIPES, "applyRecipe", `${flavor}-tone-badge`, repo, {
      recipesDir: FIXTURES,
    });
    expect(written.sort()).toEqual(["item-card", "site/src/pages/flavor-tone-badge.astro"]);
    expect(
      readFileSync(join(site, "src/presentation/components/site/item-card.tsx"), "utf8"),
    ).toMatch(/import \{ ToneBadge \} from "\.\/tone-badge\.tsx";/);
    expect(existsSync(join(site, "src/pages/flavor-tone-badge.astro"))).toBe(true);
  });

  it("takes the fixture of batch A too: the React files that import Icon name the React file, and a page shows both", () => {
    apply();
    const written = callModule<string[]>(RECIPES, "applyRecipe", `${flavor}-batch-a`, repo, {
      recipesDir: FIXTURES,
    });
    expect(written.sort()).toEqual([
      "react-files-that-import-icon",
      "site/src/pages/flavor-batch-a.astro",
    ]);
    for (const file of ["site-footer", "feature-grid"]) {
      expect(
        readFileSync(join(site, `src/presentation/components/site/${file}.tsx`), "utf8"),
      ).toMatch(/import \{ Icon \} from "\.\/icon\.tsx";/);
    }
    expect(existsSync(join(site, "src/pages/flavor-batch-a.astro"))).toBe(true);
  });

  it("takes the fixture of batch B too: breadcrumbs.tsx names the React primitive, and a page shows both", () => {
    apply();
    const written = callModule<string[]>(RECIPES, "applyRecipe", `${flavor}-batch-b`, repo, {
      recipesDir: FIXTURES,
    });
    expect(written.sort()).toEqual([
      "react-files-that-import-breadcrumb",
      "site/src/pages/flavor-batch-b.astro",
    ]);
    expect(
      readFileSync(join(site, "src/presentation/components/site/breadcrumbs.tsx"), "utf8"),
    ).toMatch(/from "@\/presentation\/components\/ui\/breadcrumb\.tsx";/);
    expect(existsSync(join(site, "src/pages/flavor-batch-b.astro"))).toBe(true);
  });

  it("puts every file of batch B in the site, the `ui` folder included", () => {
    const { written } = apply();
    for (const path of [
      `src/presentation/components/ui/button${extension}`,
      `src/presentation/components/ui/breadcrumb-list${extension}`,
      `src/presentation/components/site/card-grid${extension}`,
      `src/presentation/components/site/side-card${extension}`,
    ]) {
      expect(written).toContain(path);
      expect(existsSync(join(site, path))).toBe(true);
    }
  });
});

describe("the manifest of each flavor", () => {
  const dependabot = readFileSync(join(ROOT, ".github", "dependabot.yml"), "utf8");
  const flavors = callModule<string[]>(FLAVORS, "flavorNames", TEMPLATE_ROOT);

  it.each(flavors)(
    "has an entry of Dependabot, as /template has, and a lock of its own (%s)",
    (name) => {
      expect(existsSync(join(TEMPLATE_ROOT, "flavors", name, "package.json"))).toBe(true);
      expect(existsSync(join(TEMPLATE_ROOT, "flavors", name, "package-lock.json"))).toBe(true);
      const entries = dependabot.split(/\n {2}- package-ecosystem: /).slice(1);
      const entry = entries.find((text) => text.includes(`directory: /template/flavors/${name}\n`));
      expect(entry).toBeDefined();
      expect(entry).toMatch(/^npm\n/);
      expect(entry).toMatch(/interval: weekly/);
    },
  );

  it("has an entry for /template itself, which the flavors must not replace", () => {
    expect(dependabot).toMatch(/directory: \/template\n/);
  });
});
