import { addComponent, initSite, kebabCasePath, LOCK_FILE, upgradeSite } from "../application";
import type { SiteLock, TemplateFile } from "../application";
import { fakeEnv, fakeTemplate, MemoryFileSystem, sha } from "./support/memory";

const ROOT = "/work/widget";
const SITE = `${ROOT}/site`;
const HEADER = "src/presentation/components/site/site-header.astro";
const MENU = "src/presentation/components/site/mobile-menu.astro";
const FIT = "src/presentation/components/site/navigation-fit.ts";

const pkg = (dependencies: Record<string, string>) =>
  JSON.stringify({ name: "sitekit-site", private: true, dependencies });

const OLD: TemplateFile[] = [
  { path: "package.json", content: pkg({ clsx: "^2.0.0" }) },
  { path: "src/same.ts", content: "export const same = 1;\n" },
  { path: "src/kit-changes.ts", content: "export const value = 1;\n" },
  { path: "src/you-change.ts", content: "export const mine = 1;\n" },
  { path: "src/both.ts", content: "export const both = 1;\n" },
];

/** The kit one version later: one file changed, one new, one dependency added, one file dropped. */
const NEW: TemplateFile[] = [
  { path: "package.json", content: pkg({ clsx: "^2.0.0", zod: "^4.0.0" }) },
  { path: "src/same.ts", content: "export const same = 1;\n" },
  { path: "src/kit-changes.ts", content: "export const value = 2;\n" },
  { path: "src/you-change.ts", content: "export const mine = 1;\n" },
  { path: "src/both.ts", content: "export const both = 2;\n" },
  { path: "src/presentation/search/search-dialog.astro", content: "<dialog />\n" },
];

interface Setup {
  oldFiles?: TemplateFile[];
  newFiles?: TemplateFile[];
  uncommittedChanges?: boolean;
  /** The default branch git reports, when it can name one. */
  defaultBranch?: string;
  /** Edits the owner makes after `init`, as path -> text. */
  edits?: Record<string, string>;
  extra?: Record<string, string>;
}

function setup({
  oldFiles = OLD,
  newFiles = NEW,
  uncommittedChanges,
  defaultBranch,
  edits = {},
  extra = {},
}: Setup = {}) {
  const fs = new MemoryFileSystem({
    [`${ROOT}/package.json`]: JSON.stringify({ name: "@me/widget", description: "A widget." }),
    [`${ROOT}/docs/start.md`]: "# Start\n",
    [`${ROOT}/CHANGELOG.md`]: "# Changelog\n",
    ...extra,
  });
  const env = fakeEnv({
    remoteUrl: "https://github.com/me/widget.git",
    uncommittedChanges,
    defaultBranch,
  });
  initSite(
    { fs, env, template: fakeTemplate({ files: oldFiles, version: "0.1.0" }), hash: sha },
    { root: ROOT, siteDir: "site" },
  );
  // `init` writes a config without the newer options, as a site made by 0.1.0 has it.
  const config = JSON.parse(fs.readText(`${SITE}/sitekit.config.json`)) as Record<string, unknown>;
  for (const key of ["theme", "search", "llms", "editLink", "lastUpdated"]) delete config[key];
  fs.writeText(`${SITE}/sitekit.config.json`, `${JSON.stringify(config, null, 2)}\n`);
  for (const [path, text] of Object.entries(edits)) fs.writeText(`${SITE}/${path}`, text);
  const lockBefore = fs.readText(`${SITE}/${LOCK_FILE}`);
  return {
    fs,
    lockBefore,
    lock: () => JSON.parse(fs.readText(`${SITE}/${LOCK_FILE}`)) as SiteLock,
    upgrade: (options: { dryRun?: boolean; apply?: boolean } = {}, files = newFiles) =>
      upgradeSite(
        { fs, env, template: fakeTemplate({ files, version: "0.2.0" }), hash: sha },
        { root: ROOT, siteDir: "site", ...options },
      ),
  };
}

describe("the compatible header, menu and measurement files", () => {
  const oldFiles = [
    ...OLD,
    { path: HEADER, content: "old header" },
    { path: MENU, content: "old menu" },
  ];
  const newFiles = [
    ...NEW,
    { path: HEADER, content: "new header" },
    { path: MENU, content: "new menu" },
    { path: FIT, content: "new measurement" },
  ];
  for (const edited of [HEADER, MENU, FIT]) {
    it(`preserves the whole group when ${edited} is customized`, () => {
      const { fs, lock, upgrade } = setup({
        oldFiles,
        newFiles,
        edits: { [edited]: "customized" },
      });
      const before = lock().files;
      const result = upgrade();
      expect(fs.readText(`${SITE}/${HEADER}`)).toBe(
        edited === HEADER ? "customized" : "old header",
      );
      expect(fs.readText(`${SITE}/${MENU}`)).toBe(edited === MENU ? "customized" : "old menu");
      expect(fs.exists(`${SITE}/${FIT}`)).toBe(edited === FIT);
      expect(lock().files[HEADER]).toBe(before[HEADER]);
      expect(lock().files[MENU]).toBe(before[MENU]);
      expect(lock().files[FIT]).toBeUndefined();
      for (const path of [HEADER, MENU, FIT]) expect(result.conflicts).toContain(`site/${path}`);
      const snapshot = new Map(fs.files);
      upgrade();
      expect(new Map(fs.files)).toEqual(snapshot);
    });
  }

  it("reports the blocked group in a dry run without writing files or sidecars", () => {
    const { fs, upgrade } = setup({ oldFiles, newFiles, edits: { [MENU]: "customized" } });
    const before = new Map(fs.files);
    expect(upgrade({ dryRun: true }).conflicts).toContain(`site/${HEADER}`);
    expect(new Map(fs.files)).toEqual(before);
  });

  it("upgrades the unedited group together and only then installs its new helper", () => {
    const { fs, upgrade } = setup({ oldFiles, newFiles });
    const result = upgrade();
    expect(result.replaced).toEqual(expect.arrayContaining([`site/${HEADER}`, `site/${MENU}`]));
    expect(result.added).toContain(`site/${FIT}`);
    expect(fs.readText(`${SITE}/${FIT}`)).toBe("new measurement");
    expect(upgrade().replaced).toHaveLength(0);
    expect(upgrade().added).toHaveLength(0);
  });

  it("keeps later customizations without conflicts when the kit did not change the group", () => {
    const { upgrade } = setup({ oldFiles: newFiles, newFiles, edits: { [MENU]: "customized" } });
    const result = upgrade();
    expect(result.kept).toContain(`site/${MENU}`);
    expect(result.conflicts).not.toContain(`site/${HEADER}`);
  });

  for (const force of [false, true]) {
    it(`restores a header with a customized menu only when force is ${force}`, () => {
      const { fs } = setup({ oldFiles, newFiles, edits: { [MENU]: "customized" } });
      const template = {
        ...fakeTemplate({ files: newFiles }),
        registry: () => ({
          components: {
            "site-header": { description: "", files: [HEADER, FIT], requires: ["mobile-menu"] },
            "mobile-menu": { description: "", files: [MENU], requires: [] },
          },
        }),
      };
      const result = addComponent(
        { fs, template, hash: sha },
        { siteAbs: SITE, name: "site-header", force },
      );
      expect(fs.readText(`${SITE}/${HEADER}`)).toBe(force ? "new header" : "old header");
      expect(fs.readText(`${SITE}/${MENU}`)).toBe(force ? "new menu" : "customized");
      expect(fs.exists(`${SITE}/${FIT}`)).toBe(force);
      if (!force) expect(result.kept).toEqual(expect.arrayContaining([HEADER, MENU, FIT]));
    });
  }

  it("preserves a deleted component directory and the other live members of the group", () => {
    const { fs, upgrade } = setup({ oldFiles, newFiles });
    fs.remove(`${SITE}/${MENU}`);
    fs.writeText(`${SITE}/${MENU}/custom.txt`, "unowned directory");
    const result = upgrade();
    expect(fs.readText(`${SITE}/${HEADER}`)).toBe("old header");
    expect(fs.readText(`${SITE}/${MENU}/custom.txt`)).toBe("unowned directory");
    expect(result.deleted).toContain(`site/${MENU}`);
    expect(result.conflicts).toContain(`site/${HEADER}`);
    expect(fs.exists(`${SITE}/${FIT}`)).toBe(false);
  });

  for (const legacy of ["SiteHeader.astro", "MobileMenu.tsx"]) {
    it(`rejects a customized legacy ${legacy} before any upgrade or restoration writes`, () => {
      const oldFiles = [
        ...OLD,
        { path: HEADER.replace("site-header.astro", "SiteHeader.astro"), content: "old header" },
        { path: MENU.replace("mobile-menu.astro", "MobileMenu.tsx"), content: "old React menu" },
      ];
      const path = `src/presentation/components/site/${legacy}`;
      const { fs, upgrade } = setup({
        oldFiles,
        newFiles,
        edits: { [path]: "customized legacy source" },
      });
      const before = new Map(fs.files);
      expect(() => upgrade()).toThrow(/legacy.*manual/i);
      expect(new Map(fs.files)).toEqual(before);
      expect(() => upgrade({ dryRun: true })).toThrow(/legacy.*manual/i);
      expect(new Map(fs.files)).toEqual(before);
      const template = {
        ...fakeTemplate({ files: newFiles }),
        registry: () => ({
          components: {
            "site-header": { description: "", files: [HEADER, FIT], requires: ["mobile-menu"] },
            "mobile-menu": { description: "", files: [MENU], requires: [] },
          },
        }),
      };
      expect(() =>
        addComponent({ fs, template, hash: sha }, { siteAbs: SITE, name: "site-header" }),
      ).toThrow(/legacy.*manual/i);
      expect(new Map(fs.files)).toEqual(before);
      expect(() =>
        addComponent(
          { fs, template, hash: sha },
          { siteAbs: SITE, name: "site-header", force: true },
        ),
      ).not.toThrow();
    });
  }

  it("rejects a deleted legacy prerequisite before writing any file or lock", () => {
    const legacy = HEADER.replace("site-header.astro", "SiteHeader.astro");
    const { fs, upgrade } = setup({
      oldFiles: [...OLD, { path: legacy, content: "old header" }],
      newFiles,
    });
    fs.remove(`${SITE}/${legacy}`);
    const before = new Map(fs.files);
    expect(() => upgrade()).toThrow(/legacy.*manual/i);
    expect(new Map(fs.files)).toEqual(before);
  });

  for (const force of [false, true]) {
    it(`restores the complete new group when mobile-menu is requested, force ${force}`, () => {
      const { fs } = setup({ oldFiles, newFiles, edits: force ? { [HEADER]: "customized" } : {} });
      const template = {
        ...fakeTemplate({ files: newFiles }),
        registry: () => ({
          components: {
            "site-header": { description: "", files: [HEADER, FIT], requires: ["mobile-menu"] },
            "mobile-menu": { description: "", files: [MENU], requires: [] },
          },
        }),
      };
      const result = addComponent(
        { fs, template, hash: sha },
        { siteAbs: SITE, name: "mobile-menu", force },
      );
      for (const path of [HEADER, MENU, FIT]) expect(result.written).toContain(path);
      expect(fs.readText(`${SITE}/${HEADER}`)).toBe("new header");
      expect(fs.readText(`${SITE}/${FIT}`)).toBe("new measurement");
    });
  }
});

describe("upgradeSite", () => {
  it("replaces a file you did not edit and the kit changed", () => {
    const { fs, upgrade } = setup();
    const result = upgrade();
    expect(result.replaced).toContain("site/src/kit-changes.ts");
    expect(fs.readText(`${SITE}/src/kit-changes.ts`)).toBe("export const value = 2;\n");
  });

  it("keeps a file you edited and the kit did not change", () => {
    const { fs, upgrade } = setup({ edits: { "src/you-change.ts": "export const mine = 99;\n" } });
    const result = upgrade();
    expect(result.kept).toEqual(["site/src/you-change.ts"]);
    expect(fs.readText(`${SITE}/src/you-change.ts`)).toBe("export const mine = 99;\n");
    expect(fs.exists(`${SITE}/src/you-change.ts.sitekit-new`)).toBe(false);
  });

  it("leaves a file you and the kit both changed, with the new version next to it", () => {
    const mine = "export const both = 'mine';\n";
    const { fs, upgrade } = setup({ edits: { "src/both.ts": mine } });
    const result = upgrade();
    expect(result.conflicts).toEqual(["site/src/both.ts"]);
    expect(fs.readText(`${SITE}/src/both.ts`)).toBe(mine);
    expect(fs.readText(`${SITE}/src/both.ts.sitekit-new`)).toBe("export const both = 2;\n");
  });

  it("adds a file that is new in the kit", () => {
    const { fs, upgrade } = setup();
    const result = upgrade();
    expect(result.added).toEqual(["site/src/presentation/search/search-dialog.astro"]);
    expect(fs.readText(`${SITE}/src/presentation/search/search-dialog.astro`)).toBe("<dialog />\n");
  });

  it("counts a file that neither side changed as current", () => {
    const { upgrade } = setup();
    expect(upgrade().unchanged).toEqual(["site/src/same.ts", "site/src/you-change.ts"]);
  });

  it("writes the new lock for the files that were replaced or added, and keeps the old hash of a conflict", () => {
    const { lock, upgrade } = setup({ edits: { "src/both.ts": "export const both = 'mine';\n" } });
    const before = lock();
    upgrade();
    const after = lock();
    expect(after.sitekit).toBe("0.2.0");
    expect(after.files["src/kit-changes.ts"]).toBe(sha("export const value = 2;\n"));
    expect(after.files["src/presentation/search/search-dialog.astro"]).toBe(sha("<dialog />\n"));
    expect(after.files["src/both.ts"]).toBe(before.files["src/both.ts"]);
    expect(after.files["src/same.ts"]).toBe(before.files["src/same.ts"]);
  });

  it("renders the manifest with the name the site already has, so the name is not a change", () => {
    const { fs, upgrade } = setup();
    const result = upgrade();
    expect(result.replaced).toContain("site/package.json");
    const manifest = JSON.parse(fs.readText(`${SITE}/package.json`)) as {
      name: string;
      description: string;
      dependencies: Record<string, string>;
    };
    expect(manifest.name).toBe("widget-docs");
    expect(manifest.description).toBe("Documentation site for widget.");
    expect(manifest.dependencies.zod).toBe("^4.0.0");
  });

  it("does not report the manifest as changed when the kit left it alone", () => {
    const { upgrade } = setup({ oldFiles: NEW });
    expect(upgrade().replaced).toEqual([]);
  });

  describe("never writes outside the lock", () => {
    it("leaves content, the repository and files of your own alone", () => {
      const { fs, upgrade } = setup({
        edits: { "src/mine.ts": "export const unrelated = 1;\n" },
        extra: { [`${ROOT}/src/index.ts`]: "export {}\n" },
      });
      const outside = new Map(
        [...fs.files].filter(
          ([path]) => !path.startsWith(`${SITE}/src/`) && !path.endsWith("package.json"),
        ),
      );
      upgrade();
      expect(fs.readText(`${SITE}/src/mine.ts`)).toBe("export const unrelated = 1;\n");
      for (const [path, text] of outside) {
        if (path.endsWith(LOCK_FILE) || path.endsWith("sitekit.config.json")) continue;
        expect(fs.readText(path)).toBe(text);
      }
      expect(fs.readText(`${ROOT}/docs/start.md`)).toBe("# Start\n");
    });

    it("leaves a file the kit no longer ships where it is, and says so", () => {
      const { fs, upgrade } = setup();
      const result = upgrade(
        {},
        NEW.filter((file) => file.path !== "src/same.ts"),
      );
      expect(result.retired).toEqual(["site/src/same.ts"]);
      expect(fs.readText(`${SITE}/src/same.ts`)).toBe("export const same = 1;\n");
    });

    it("does not bring back a file you deleted", () => {
      const { fs, upgrade } = setup();
      fs.files.delete(`${SITE}/src/kit-changes.ts`);
      const result = upgrade();
      expect(result.deleted).toEqual(["site/src/kit-changes.ts"]);
      expect(fs.exists(`${SITE}/src/kit-changes.ts`)).toBe(false);
    });

    it("does not overwrite a file of yours that sits where a new file of the kit goes", () => {
      const { fs, upgrade } = setup();
      fs.writeText(`${SITE}/src/presentation/search/search-dialog.astro`, "<mine />\n");
      const result = upgrade();
      expect(result.conflicts).toEqual(["site/src/presentation/search/search-dialog.astro"]);
      expect(fs.readText(`${SITE}/src/presentation/search/search-dialog.astro`)).toBe("<mine />\n");
      expect(fs.readText(`${SITE}/src/presentation/search/search-dialog.astro.sitekit-new`)).toBe(
        "<dialog />\n",
      );
    });
  });

  it("takes a file you already copied from the new version as current", () => {
    const { lock, upgrade } = setup({ edits: { "src/both.ts": "export const both = 2;\n" } });
    const result = upgrade();
    expect(result.conflicts).toEqual([]);
    expect(result.unchanged).toContain("site/src/both.ts");
    expect(lock().files["src/both.ts"]).toBe(sha("export const both = 2;\n"));
  });

  it("is safe to run twice: a conflict stays a conflict and a replaced file is current", () => {
    const { fs, upgrade } = setup({ edits: { "src/both.ts": "export const both = 'mine';\n" } });
    upgrade();
    const second = upgrade();
    expect(second.replaced).toEqual([]);
    expect(second.added).toEqual([]);
    expect(second.conflicts).toEqual(["site/src/both.ts"]);
    expect(fs.readText(`${SITE}/src/both.ts`)).toBe("export const both = 'mine';\n");
  });

  describe("options that did not exist before", () => {
    it("adds theme, search, llms, editLink and lastUpdated with the values that keep the site as it was", () => {
      const { fs, upgrade } = setup();
      const result = upgrade();
      expect(result.options.map((option) => option.key)).toEqual([
        "theme",
        "search",
        "llms",
        "editLink",
        "lastUpdated",
      ]);
      const config = JSON.parse(fs.readText(`${SITE}/sitekit.config.json`)) as Record<
        string,
        unknown
      >;
      expect(config.theme).toEqual({ default: "dark" });
      expect(config.search).toEqual({ enabled: false });
      expect(config.llms).toEqual({ enabled: false, optional: [], markdownPages: false });
      expect(config.editLink).toEqual({ enabled: false, branch: "main" });
      expect(config.lastUpdated).toEqual({ enabled: false });
      expect((config.site as { name: string }).name).toBe("widget");
    });

    it("turns the edit link on the default branch the repository has, when git can name it", () => {
      const { fs, upgrade } = setup({ defaultBranch: "master" });
      upgrade();
      const config = JSON.parse(fs.readText(`${SITE}/sitekit.config.json`)) as Record<
        string,
        unknown
      >;
      expect(config.editLink).toEqual({ enabled: false, branch: "master" });
    });

    it("does not touch an option the owner has set", () => {
      const { fs, upgrade } = setup();
      const path = `${SITE}/sitekit.config.json`;
      const config = JSON.parse(fs.readText(path)) as Record<string, unknown>;
      config.search = { enabled: true };
      config.theme = { default: "light" };
      fs.writeText(path, JSON.stringify(config));
      const result = upgrade();
      expect(result.options.map((option) => option.key)).toEqual([
        "llms",
        "editLink",
        "lastUpdated",
      ]);
      const after = JSON.parse(fs.readText(path)) as Record<string, unknown>;
      expect(after.search).toEqual({ enabled: true });
      expect(after.theme).toEqual({ default: "light" });
    });

    it("keeps an analytics key the owner has set, and never adds one", () => {
      const { fs, upgrade } = setup();
      const path = `${SITE}/sitekit.config.json`;
      const config = JSON.parse(fs.readText(path)) as Record<string, unknown>;
      config.analytics = { provider: "gtm", id: "GTM-ABC1234" };
      fs.writeText(path, JSON.stringify(config));
      const result = upgrade();
      expect(result.options.map((option) => option.key)).not.toContain("analytics");
      const after = JSON.parse(fs.readText(path)) as Record<string, unknown>;
      expect(after.analytics).toEqual({ provider: "gtm", id: "GTM-ABC1234" });
    });

    it("does not turn the edit link or the dates off on a site that already has their files", () => {
      const withBoth = [
        ...OLD,
        { path: "src/domain/edit-link.ts", content: "export {};\n" },
        { path: "src/domain/last-updated.ts", content: "export {};\n" },
      ];
      const { upgrade } = setup({ oldFiles: withBoth });
      const keys = upgrade().options.map((option) => option.key);
      expect(keys).not.toContain("editLink");
      expect(keys).not.toContain("lastUpdated");
    });

    it("does not turn search off on a site that already has the search files", () => {
      const withSearch = [...OLD, NEW[NEW.length - 1]!];
      const { upgrade } = setup({ oldFiles: withSearch });
      expect(upgrade().options.map((option) => option.key)).not.toContain("search");
    });
  });

  describe("dry run", () => {
    it("writes nothing, and reports what it would do", () => {
      const { fs, upgrade } = setup({ edits: { "src/both.ts": "export const both = 'mine';\n" } });
      const before = new Map(fs.files);
      const result = upgrade({ dryRun: true });
      expect(new Map(fs.files)).toEqual(before);
      expect(result.dryRun).toBe(true);
      expect(result.dryRunReason).toBe("requested");
      expect(result.replaced).toContain("site/src/kit-changes.ts");
      expect(result.conflicts).toEqual(["site/src/both.ts"]);
      expect(result.added).toHaveLength(1);
      expect(result.options).toHaveLength(5);
    });

    it("is the default while the working tree has uncommitted changes", () => {
      const { fs, upgrade } = setup({ uncommittedChanges: true });
      const before = new Map(fs.files);
      const result = upgrade();
      expect(result.dryRun).toBe(true);
      expect(result.dryRunReason).toBe("uncommitted-changes");
      expect(new Map(fs.files)).toEqual(before);
    });

    it("is overridden by --apply, which writes over a dirty working tree", () => {
      const { fs, upgrade } = setup({ uncommittedChanges: true });
      const result = upgrade({ apply: true });
      expect(result.dryRun).toBe(false);
      expect(fs.readText(`${SITE}/src/kit-changes.ts`)).toBe("export const value = 2;\n");
    });

    it("stays a dry run when both --dry-run and --apply are given", () => {
      const { lock, lockBefore, upgrade } = setup({ uncommittedChanges: true });
      expect(upgrade({ dryRun: true, apply: true }).dryRun).toBe(true);
      expect(JSON.stringify(lock())).toBe(JSON.stringify(JSON.parse(lockBefore)));
    });

    it("writes on a clean working tree, and when git cannot tell", () => {
      expect(setup({ uncommittedChanges: false }).upgrade().dryRun).toBe(false);
      expect(setup({ uncommittedChanges: undefined }).upgrade().dryRun).toBe(false);
    });
  });

  describe("the deploy workflow", () => {
    it("is reported when it still pins the old version, and is never edited", () => {
      const { fs, upgrade } = setup();
      const workflow = fs.readText(`${ROOT}/.github/workflows/docs.yml`);
      const result = upgrade();
      expect(result.workflowPinned).toBe(".github/workflows/docs.yml");
      expect(fs.readText(`${ROOT}/.github/workflows/docs.yml`)).toBe(workflow);
    });

    it("leaves a branch the owner changed in the workflow as it is", () => {
      const { fs, upgrade } = setup();
      const path = `${ROOT}/.github/workflows/docs.yml`;
      fs.writeText(path, "on:\n  push:\n    branches: [master]\n");
      upgrade();
      expect(fs.readText(path)).toBe("on:\n  push:\n    branches: [master]\n");
    });

    it("is not reported when the site is already at this version", () => {
      const { fs, upgrade } = setup();
      fs.writeText(`${ROOT}/.github/workflows/docs.yml`, "run: npx sitekit@0.2.0 check\n");
      expect(upgrade().workflowPinned).toBeUndefined();
    });
  });

  describe("errors", () => {
    it("says what to do when the folder has no lock", () => {
      const { fs, upgrade } = setup();
      fs.files.delete(`${SITE}/${LOCK_FILE}`);
      expect(() => upgrade()).toThrow(/\.sitekit\.json not found.*--dir/);
    });

    it("refuses a lock that is not one of ours, without writing", () => {
      const { fs, upgrade } = setup();
      fs.writeText(`${SITE}/${LOCK_FILE}`, JSON.stringify({ files: [] }));
      expect(() => upgrade()).toThrow(/not a lock file/);
      expect(fs.exists(`${SITE}/src/presentation/search/search-dialog.astro`)).toBe(false);
    });
  });
});

describe("upgradeSite, a file the kit now names in kebab-case", () => {
  const OLD_NAMES: TemplateFile[] = [
    { path: "package.json", content: pkg({ clsx: "^2.0.0" }) },
    { path: "src/presentation/components/site/SiteHeader.astro", content: "<header>1</header>\n" },
    { path: "src/domain/markdownPage.ts", content: "export const page = 1;\n" },
    { path: "src/domain/siteHref.ts", content: "export const href = 1;\n" },
  ];
  const NEW_NAMES: TemplateFile[] = [
    { path: "package.json", content: pkg({ clsx: "^2.0.0" }) },
    { path: "src/presentation/components/site/site-header.astro", content: "<header>2</header>\n" },
    { path: "src/domain/markdown-page.ts", content: "export const page = 2;\n" },
    { path: "src/domain/site-href.ts", content: "export const href = 1;\n" },
  ];
  const OLD_HEADER = `${SITE}/src/presentation/components/site/SiteHeader.astro`;
  const NEW_HEADER = `${SITE}/src/presentation/components/site/site-header.astro`;

  it("names the old path of a file in kebab-case", () => {
    expect(kebabCasePath("src/presentation/components/site/SiteHeader.astro")).toBe(
      "src/presentation/components/site/site-header.astro",
    );
    expect(kebabCasePath("src/presentation/sideCard/sideCard.ts")).toBe(
      "src/presentation/side-card/side-card.ts",
    );
    expect(kebabCasePath("e2e/StatRow.tsx.diff")).toBe("e2e/stat-row.tsx.diff");
    expect(kebabCasePath("src/domain/brands/brand-data.ts")).toBe(
      "src/domain/brands/brand-data.ts",
    );
  });

  it("moves a file you did not edit, writing the new version under the new name", () => {
    const { fs, lock, upgrade } = setup({ oldFiles: OLD_NAMES, newFiles: NEW_NAMES });
    const result = upgrade();
    expect(result.renamed).toContainEqual({
      from: "site/src/presentation/components/site/SiteHeader.astro",
      to: "site/src/presentation/components/site/site-header.astro",
    });
    expect(fs.exists(OLD_HEADER)).toBe(false);
    expect(fs.readText(NEW_HEADER)).toBe("<header>2</header>\n");
    expect(result.retired).toEqual([]);
    expect(Object.keys(lock().files)).not.toContain(
      "src/presentation/components/site/SiteHeader.astro",
    );
    expect(lock().files["src/domain/site-href.ts"]).toBe(sha("export const href = 1;\n"));
  });

  it("moves a file you edited with your changes, and leaves the new version to merge", () => {
    const { fs, lock, upgrade } = setup({
      oldFiles: OLD_NAMES,
      newFiles: NEW_NAMES,
      edits: { "src/presentation/components/site/SiteHeader.astro": "<header>mine</header>\n" },
    });
    const result = upgrade();
    expect(fs.exists(OLD_HEADER)).toBe(false);
    expect(fs.readText(NEW_HEADER)).toBe("<header>mine</header>\n");
    expect(fs.readText(`${NEW_HEADER}.sitekit-new`)).toBe("<header>2</header>\n");
    expect(result.conflicts).toContain("site/src/presentation/components/site/site-header.astro");
    // The lock keeps the version the owner started from, so the next upgrade still sees the edit.
    expect(lock().files["src/presentation/components/site/site-header.astro"]).toBe(
      sha("<header>1</header>\n"),
    );
  });

  it("does not bring back a file you deleted", () => {
    const { fs, upgrade } = setup({ oldFiles: OLD_NAMES, newFiles: NEW_NAMES });
    fs.remove(OLD_HEADER);
    const result = upgrade();
    expect(result.deleted).toContain("site/src/presentation/components/site/site-header.astro");
    expect(fs.exists(NEW_HEADER)).toBe(false);
    expect(result.renamed.map((file) => file.to)).not.toContain(
      "site/src/presentation/components/site/site-header.astro",
    );
  });

  it("changes nothing in a dry run", () => {
    const { fs, lockBefore, upgrade } = setup({ oldFiles: OLD_NAMES, newFiles: NEW_NAMES });
    const result = upgrade({ dryRun: true });
    expect(result.renamed).toHaveLength(3);
    expect(fs.exists(OLD_HEADER)).toBe(true);
    expect(fs.exists(NEW_HEADER)).toBe(false);
    expect(fs.readText(`${SITE}/${LOCK_FILE}`)).toBe(lockBefore);
  });

  it("is idempotent: a second upgrade finds nothing to rename", () => {
    const { upgrade } = setup({ oldFiles: OLD_NAMES, newFiles: NEW_NAMES });
    upgrade();
    const second = upgrade();
    expect(second.renamed).toEqual([]);
    expect(second.retired).toEqual([]);
    expect(second.conflicts).toEqual([]);
  });
});

/** The two recipes that add a framework: the packages they declare (the same ranges as `packages.json`) and what they leave in the site. */
const OWN_FRAMEWORKS = [
  {
    name: "Vue",
    packages: { "@astrojs/vue": "^7.1.6", vue: "^3.5.47" },
    integration: "vue()",
    extension: ".vue",
    island: "src/presentation/tools/vue-counter.vue",
    page: "src/pages/vue-island.astro",
    source: "<template><button /></template>\n",
  },
  {
    name: "Svelte",
    packages: { "@astrojs/svelte": "^9.1.6", svelte: "^5.60.2" },
    integration: "svelte()",
    extension: ".svelte",
    island: "src/presentation/tools/svelte-counter.svelte",
    page: "src/pages/svelte-island.astro",
    source: "<button>Add one</button>\n",
  },
];

describe.each(OWN_FRAMEWORKS)(
  "upgradeSite, a site with $name packages and an integration of its own",
  (framework) => {
    const config = (integrations: string, more = "") =>
      `export default defineConfig({ integrations: [${integrations}]${more} });\n`;
    const lockOf = (packages: string[]) =>
      JSON.stringify({
        lockfileVersion: 3,
        packages: Object.fromEntries(packages.map((p) => [p, {}])),
      });
    const KIT_V1: TemplateFile[] = [
      { path: "package.json", content: pkg({ astro: "^7.0.0", react: "^19.0.0" }) },
      { path: "package-lock.json", content: lockOf(["node_modules/astro", "node_modules/react"]) },
      { path: "astro.config.ts", content: config("react(), sitemap()") },
      { path: "src/same.ts", content: "export const same = 1;\n" },
    ];
    /** The kit later: a dependency is bumped, so the manifest and the lock change. The config is the same. */
    const KIT_BUMP: TemplateFile[] = [
      { path: "package.json", content: pkg({ astro: "^7.1.0", react: "^19.0.0" }) },
      {
        path: "package-lock.json",
        content: lockOf(["node_modules/astro@7.1", "node_modules/react"]),
      },
      KIT_V1[2]!,
      KIT_V1[3]!,
    ];
    /** The kit later: only the config changes. */
    const KIT_CONFIG: TemplateFile[] = [
      ...KIT_V1.slice(0, 2),
      { path: "astro.config.ts", content: config("react(), sitemap(), analytics()") },
      KIT_V1[3]!,
    ];

    const OWN_PACKAGES = framework.packages;
    const OWN_NAMES = Object.keys(OWN_PACKAGES);
    const OWN: Record<string, string> = {
      "astro.config.ts": config(
        `react(), ${framework.integration}, sitemap()`,
        `, vite: { resolve: { extensions: ["${framework.extension}"] } }`,
      ),
      [framework.island]: framework.source,
      [framework.page]: "---\n---\n<div />\n",
    };
    /** The site as `npm install` leaves it after the two packages of the framework: the kit's manifests with them added. */
    const siteSetup = (newFiles: TemplateFile[]) => {
      const made = setup({ oldFiles: KIT_V1, newFiles, edits: OWN });
      const edit = <T>(path: string, change: (json: T) => void) => {
        const json = JSON.parse(made.fs.readText(`${SITE}/${path}`)) as T;
        change(json);
        made.fs.writeText(`${SITE}/${path}`, `${JSON.stringify(json, null, 2)}\n`);
      };
      edit<{ dependencies: Record<string, string> }>("package.json", (json) =>
        Object.assign(json.dependencies, OWN_PACKAGES),
      );
      edit<{ packages: Record<string, object> }>("package-lock.json", (json) => {
        for (const name of OWN_NAMES) json.packages[`node_modules/${name}`] = {};
      });
      return made;
    };
    const text = (fs: MemoryFileSystem, path: string) => fs.readText(`${SITE}/${path}`);
    /** Every package the site added is still in the manifest and the lock, and every file of its own is as it was. */
    const expectOwnWorkKept = (fs: MemoryFileSystem) => {
      for (const path of Object.keys(OWN)) expect(text(fs, path)).toBe(OWN[path]);
      expect(JSON.parse(text(fs, "package.json")).dependencies).toMatchObject(OWN_PACKAGES);
      expect(Object.keys(JSON.parse(text(fs, "package-lock.json")).packages)).toEqual(
        expect.arrayContaining(OWN_NAMES.map((name) => `node_modules/${name}`)),
      );
    };

    it("keeps all three files and has nothing to merge when the kit did not change them", () => {
      const { fs, lock, lockBefore, upgrade } = siteSetup(KIT_V1);
      const result = upgrade();
      expect(result.kept).toEqual([
        "site/astro.config.ts",
        "site/package-lock.json",
        "site/package.json",
      ]);
      expect(result.conflicts).toEqual([]);
      expect(result.retired).toEqual([]);
      expectOwnWorkKept(fs);
      for (const path of ["package.json", "package-lock.json", "astro.config.ts"]) {
        expect(fs.exists(`${SITE}/${path}.sitekit-new`)).toBe(false);
      }
      expect(lock().files["package.json"]).toBe(JSON.parse(lockBefore).files["package.json"]);
    });

    it("leaves the manifest and the lock to merge when the kit bumps a dependency, and keeps every package", () => {
      const { fs, upgrade } = siteSetup(KIT_BUMP);
      const result = upgrade();
      expect(result.conflicts).toEqual(["site/package-lock.json", "site/package.json"]);
      expect(result.kept).toEqual(["site/astro.config.ts"]);
      expectOwnWorkKept(fs);
      expect(JSON.parse(text(fs, "package.json")).dependencies).toMatchObject(OWN_PACKAGES);
      // The kit's version has the new range and none of the site's packages.
      const theirs = JSON.parse(text(fs, "package.json.sitekit-new"));
      expect(theirs.dependencies).toEqual({ astro: "^7.1.0", react: "^19.0.0" });
      expect(Object.keys(JSON.parse(text(fs, "package-lock.json.sitekit-new")).packages)).toEqual([
        "node_modules/astro@7.1",
        "node_modules/react",
      ]);
    });

    it("leaves astro.config.ts to merge when the kit changes it, and the integration and the extensions stay", () => {
      const { fs, upgrade } = siteSetup(KIT_CONFIG);
      const result = upgrade();
      expect(result.conflicts).toEqual(["site/astro.config.ts"]);
      expect(result.kept).toEqual(["site/package-lock.json", "site/package.json"]);
      expectOwnWorkKept(fs);
      expect(text(fs, "astro.config.ts")).toContain(framework.integration);
      expect(text(fs, "astro.config.ts")).toContain(`extensions: ["${framework.extension}"]`);
      expect(text(fs, "astro.config.ts.sitekit-new")).toBe(KIT_CONFIG[2]!.content);
    });

    it("does not list the files of the site, such as the island, as retired or deleted", () => {
      const { upgrade } = siteSetup(KIT_BUMP);
      const result = upgrade();
      expect(result.retired).toEqual([]);
      expect(result.deleted).toEqual([]);
    });

    it("writes nothing in a dry run, and the lock keeps the hashes of the three files", () => {
      const { fs, lock, lockBefore, upgrade } = siteSetup(KIT_BUMP);
      const files = new Map(fs.files);
      const result = upgrade({ dryRun: true });
      expect(result.conflicts).toEqual(["site/package-lock.json", "site/package.json"]);
      expect(new Map(fs.files)).toEqual(files);
      expect(fs.readText(`${SITE}/${LOCK_FILE}`)).toBe(lockBefore);
      expect(lock().files["package.json"]).toBeDefined();
    });

    it("finds the same conflict at the next upgrade, with the same packages", () => {
      const { fs, upgrade } = siteSetup(KIT_BUMP);
      upgrade();
      const second = upgrade();
      expect(second.conflicts).toEqual(["site/package-lock.json", "site/package.json"]);
      expectOwnWorkKept(fs);
    });
  },
);
