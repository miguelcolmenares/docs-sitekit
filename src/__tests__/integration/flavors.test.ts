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
const packagesOf = (flavor: string) =>
  Object.keys(
    (
      JSON.parse(readFileSync(join(TEMPLATE_ROOT, "flavors", flavor, "flavor.json"), "utf8")) as {
        dependencies: Record<string, string>;
      }
    ).dependencies,
  );
const listed = listedFor("vue");
const flavorPackages = packagesOf("vue");
const manifest = () =>
  JSON.parse(readFileSync(join(site, "package.json"), "utf8")) as {
    dependencies: Record<string, string>;
  };

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "sitekit-flavors-"));
  site = join(repo, "site");
  execFileSync("git", ["init", "-q", "-b", "main"], { cwd: repo });
  execFileSync("git", ["remote", "add", "origin", "https://github.com/demo/flavors.git"], {
    cwd: repo,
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

describe("applyFlavor", () => {
  const apply = () =>
    callModule<{ written: string[]; dependencies: string[] }>(
      FLAVORS,
      "applyFlavor",
      "vue",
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
    expect(listed).toContain("src/presentation/components/site/tone-badge.vue");
    expect(tree(site).filter((path) => !before.includes(path))).toEqual(listed);
    for (const path of written) {
      expect(readFileSync(join(site, path), "utf8")).toBe(
        readFileSync(join(TEMPLATE_ROOT, "flavors", "vue", path), "utf8"),
      );
    }
    expect(existsSync(join(site, "flavor.json"))).toBe(false);
  });

  it("adds the packages of the flavor to the dependencies, in order, and keeps every other one", () => {
    const before = manifest().dependencies;
    expect(apply().dependencies).toEqual(flavorPackages);
    expect(flavorPackages).toEqual(expect.arrayContaining(["vue", "@astrojs/vue", "@lucide/vue"]));
    const after = manifest().dependencies;
    expect(Object.keys(after)).toEqual(Object.keys(after).sort());
    expect(after["vue"]).toMatch(/^\^3\./);
    expect(after["@astrojs/vue"]).toMatch(/^\^7\./);
    expect(after["@lucide/vue"]).toMatch(/^\^1\./);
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
    expect(() => callModule(FLAVORS, "applyFlavor", "angular", site, TEMPLATE_ROOT)).toThrow(
      /There is no flavor "angular"\. The flavors are: svelte, vue\./,
    );
  });

  it("takes a fixture of the e2e that applies on top of it: a diff of ItemCard and a page", () => {
    apply();
    const written = callModule<string[]>(RECIPES, "applyRecipe", "vue-tone-badge", repo, FIXTURES);
    expect(written.sort()).toEqual(["item-card", "site/src/pages/flavor-tone-badge.astro"]);
    expect(
      readFileSync(join(site, "src/presentation/components/site/item-card.tsx"), "utf8"),
    ).toMatch(/import \{ ToneBadge \} from "\.\/tone-badge\.tsx";/);
    expect(existsSync(join(site, "src/pages/flavor-tone-badge.astro"))).toBe(true);
  });

  it("takes the fixture of batch A too: the React files that import Icon name the React file, and a page shows both", () => {
    apply();
    const written = callModule<string[]>(RECIPES, "applyRecipe", "vue-batch-a", repo, FIXTURES);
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
    const written = callModule<string[]>(RECIPES, "applyRecipe", "vue-batch-b", repo, FIXTURES);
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
      "src/presentation/components/ui/button.vue",
      "src/presentation/components/ui/breadcrumb-list.vue",
      "src/presentation/components/site/card-grid.vue",
      "src/presentation/components/site/side-card.vue",
    ]) {
      expect(written).toContain(path);
      expect(existsSync(join(site, path))).toBe(true);
    }
  });
});

describe("applyFlavor, the Svelte flavor", () => {
  const apply = () =>
    callModule<{ written: string[]; dependencies: string[] }>(
      FLAVORS,
      "applyFlavor",
      "svelte",
      site,
      TEMPLATE_ROOT,
    );

  it("copies the files of the flavor over the site: a config, and every file that the registry lists for it", () => {
    const before = tree(site);
    const { written } = apply();
    const svelte = listedFor("svelte");
    expect([...written].sort()).toEqual(["astro.config.ts", ...svelte].sort());
    expect(svelte).toContain("src/presentation/components/site/tone-badge.svelte");
    expect(svelte).toContain("src/presentation/components/site/command-box.svelte");
    expect(svelte).toContain("src/presentation/components/site/source-to-html-tabs.svelte");
    expect(tree(site).filter((path) => !before.includes(path))).toEqual(svelte);
    expect(readFileSync(join(site, "astro.config.ts"), "utf8")).toMatch(
      /integrations: \[react\(\), svelte\(\), sitemap\(\), reportFindings\(\)\]/,
    );
  });

  it("adds the packages of the flavor to the dependencies, in order, and keeps every other one", () => {
    const before = manifest().dependencies;
    const packages = packagesOf("svelte");
    expect(apply().dependencies).toEqual(packages);
    expect(packages).toEqual(
      expect.arrayContaining(["svelte", "@astrojs/svelte", "@lucide/svelte"]),
    );
    const after = manifest().dependencies;
    expect(Object.keys(after)).toEqual(Object.keys(after).sort());
    expect(after["svelte"]).toMatch(/^\^5\./);
    expect(after["@astrojs/svelte"]).toMatch(/^\^9\./);
    expect(after["@lucide/svelte"]).toMatch(/^\^1\./);
    for (const [name, range] of Object.entries(before)) expect(after[name]).toBe(range);
    expect(Object.keys(after).length).toBe(Object.keys(before).length + packages.length);
    expect(Object.keys(after)).not.toContain("vue");
  });

  it("takes a fixture of the e2e that applies on top of it: a diff of ItemCard and a page", () => {
    apply();
    const written = callModule<string[]>(
      RECIPES,
      "applyRecipe",
      "svelte-tone-badge",
      repo,
      FIXTURES,
    );
    expect(written.sort()).toEqual(["item-card", "site/src/pages/flavor-tone-badge.astro"]);
    expect(
      readFileSync(join(site, "src/presentation/components/site/item-card.tsx"), "utf8"),
    ).toMatch(/import \{ ToneBadge \} from "\.\/tone-badge\.tsx";/);
  });

  it("takes the fixture of batch A too: the React files that import Icon name the React file, and a page shows both", () => {
    apply();
    const written = callModule<string[]>(RECIPES, "applyRecipe", "svelte-batch-a", repo, FIXTURES);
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
    const written = callModule<string[]>(RECIPES, "applyRecipe", "svelte-batch-b", repo, FIXTURES);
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
      "src/presentation/components/ui/button.svelte",
      "src/presentation/components/ui/breadcrumb-list.svelte",
      "src/presentation/components/site/card-grid.svelte",
      "src/presentation/components/site/side-card.svelte",
    ]) {
      expect(written).toContain(path);
      expect(existsSync(join(site, path))).toBe(true);
    }
  });
});
