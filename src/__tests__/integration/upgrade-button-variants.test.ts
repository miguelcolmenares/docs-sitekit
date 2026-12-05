import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { addComponent, initSite, LOCK_FILE } from "../../application";
import type { SiteLock, TemplateSource } from "../../application";
import { nodeEnvironment, nodeFileSystem, packagedTemplate, sha256 } from "../../infrastructure";
import { runCli } from "../../presentation";

const TEMPLATE_ROOT = join(__dirname, "..", "..", "..", "template");
const current = packagedTemplate(TEMPLATE_ROOT);

const UI = "src/presentation/components/ui";
const BUTTON = `${UI}/button.tsx`;
const VARIANTS = `${UI}/button-variants.ts`;
const HERO = "src/presentation/components/site/hero.astro";
const NEW_IMPORT = '"@/presentation/components/ui/button-variants"';
const OLD_IMPORT = '"@/presentation/components/ui/button"';

const templateText = (path: string) => readFileSync(join(TEMPLATE_ROOT, path), "utf8");

/** The `button.tsx` of the version before this change: it defines `buttonVariants` itself and exports it. */
const oldButton = () =>
  `${templateText(VARIANTS)}\nexport function Button() {\n  return null;\n}\n`;

/**
 * The template as the version before this change shipped it: no `button-variants.ts`, a `button.tsx` that holds
 * `buttonVariants`, and `.astro` files that import it from there. It is the current template with those differences.
 */
function olderTemplate(): TemplateSource {
  const files = current
    .files()
    .filter((file) => file.path !== VARIANTS)
    .map((file) =>
      file.path === BUTTON
        ? { ...file, content: oldButton() }
        : file.path.endsWith(".astro")
          ? { ...file, content: file.content.replaceAll(NEW_IMPORT, OLD_IMPORT) }
          : file,
    );
  return { ...current, files: () => files, version: () => "0.5.0" };
}

let root: string;
const SITE = () => join(root, "site");
const read = (path: string) => readFileSync(join(SITE(), path), "utf8");
const lock = () => JSON.parse(readFileSync(join(SITE(), LOCK_FILE), "utf8")) as SiteLock;

function upgrade() {
  let out = "";
  const code = runCli(["upgrade", "--root", root, "--apply"], {
    out: (text) => (out += text),
    err: (text) => (out += text),
    cwd: root,
    templateRoot: TEMPLATE_ROOT,
  });
  return { code, out };
}

/** Every `.astro` file of the site that imports `buttonVariants`, with the file it imports it from. */
const importers = () =>
  current
    .files()
    .filter((file) => file.path.endsWith(".astro") && /buttonVariants/.test(file.content))
    .map((file) => file.path);

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "sitekit-button-variants-"));
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "widget", version: "1.0.0" }));
  mkdirSync(join(root, "docs"));
  writeFileSync(join(root, "docs", "start.md"), "# Start\n\nThe first page.\n");
  writeFileSync(join(root, "README.md"), "# Widget\n\nA widget.\n");
  initSite(
    { fs: nodeFileSystem, env: nodeEnvironment, template: olderTemplate(), hash: sha256 },
    { root, siteDir: "site" },
  );
  // The config of a site made before the newer options existed.
  const path = join(SITE(), "sitekit.config.json");
  const config = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  for (const key of ["theme", "search", "llms", "editLink", "lastUpdated", "analytics"]) {
    delete config[key];
  }
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** Whether a relative or aliased import in the site's files resolves to a file that exports `buttonVariants`. */
function buttonVariantsResolves(file: string): boolean {
  const from =
    /import \{ buttonVariants \} from "@\/presentation\/components\/ui\/(button(?:-variants)?)"/.exec(
      read(file),
    )?.[1];
  if (!from) return true;
  const target = join(SITE(), UI, from === "button" ? "button.tsx" : "button-variants.ts");
  return existsSync(target) && /export[^;]*\bbuttonVariants\b/.test(readFileSync(target, "utf8"));
}

describe("sitekit upgrade, with buttonVariants moved out of button.tsx", () => {
  it("starts from a site that has the old layout", () => {
    expect(existsSync(join(SITE(), VARIANTS))).toBe(false);
    expect(read(HERO)).toContain(OLD_IMPORT);
    expect(importers().length).toBeGreaterThanOrEqual(5);
  });

  it("adds button-variants.ts, replaces what was not edited, and every import still resolves", () => {
    const { code, out } = upgrade();
    expect(code).toBe(0);
    expect(out).toContain(`+ site/${VARIANTS}`);
    expect(read(VARIANTS)).toBe(templateText(VARIANTS));
    expect(read(BUTTON)).toBe(templateText(BUTTON));
    expect(read(HERO)).toContain(NEW_IMPORT);
    expect(read(HERO)).not.toContain(OLD_IMPORT);
    expect(lock().files[VARIANTS]).toBe(sha256(templateText(VARIANTS)));
    for (const file of importers()) expect(buttonVariantsResolves(file)).toBe(true);
    const second = upgrade().out;
    expect(second).toContain("0 replaced, 0 added");
  });

  it("keeps a button.tsx that the site edited, still with its own buttonVariants, and offers the new one next to it", () => {
    const edited = `${oldButton()}// my own change\n`;
    writeFileSync(join(SITE(), BUTTON), edited);
    const before = lock().files[BUTTON];
    const { code, out } = upgrade();
    expect(code).toBe(0);
    expect(read(BUTTON)).toBe(edited);
    expect(read(`${BUTTON}.sitekit-new`)).toBe(templateText(BUTTON));
    expect(out).toContain(`! site/${BUTTON}`);
    expect(lock().files[BUTTON]).toBe(before);
    // The new file is there for the day the owner merges, and the kit's files that import it resolve.
    expect(read(VARIANTS)).toBe(templateText(VARIANTS));
    for (const file of importers()) expect(buttonVariantsResolves(file)).toBe(true);
    // A second run finds the same conflict and writes nothing else.
    expect(upgrade().out).toContain(`! site/${BUTTON}`);
    expect(read(BUTTON)).toBe(edited);
  });

  it("keeps an .astro file that the site edited, and its import from `button` still resolves", () => {
    const edited = `${read(HERO)}<!-- mine -->\n`;
    writeFileSync(join(SITE(), HERO), edited);
    upgrade();
    expect(read(HERO)).toBe(edited);
    expect(read(HERO)).toContain(OLD_IMPORT);
    expect(read(BUTTON)).toBe(templateText(BUTTON));
    expect(buttonVariantsResolves(HERO)).toBe(true);
  });

  it("does not bring button-variants.ts back once the owner deleted it after an upgrade", () => {
    upgrade();
    rmSync(join(SITE(), VARIANTS));
    const { out } = upgrade();
    expect(existsSync(join(SITE(), VARIANTS))).toBe(false);
    expect(out).toContain("0 replaced, 0 added");
  });
});

describe("sitekit add button, with the real registry", () => {
  it("writes button.tsx, button-variants.ts and cn, and asks for no package that the site lacks", () => {
    const site = join(root, "fresh");
    mkdirSync(join(site, dirname(UI)), { recursive: true });
    writeFileSync(
      join(site, "package.json"),
      JSON.stringify({
        dependencies: {
          clsx: "1",
          "tailwind-merge": "3",
          "class-variance-authority": "0.7",
          "radix-ui": "1",
          react: "19",
        },
      }),
    );
    const result = addComponent(
      { fs: nodeFileSystem, template: current, hash: sha256 },
      { siteAbs: site, name: "button" },
    );
    expect(result.written).toEqual(expect.arrayContaining([BUTTON, VARIANTS]));
    expect(result.missingPackages).toEqual([]);
    expect(readFileSync(join(site, VARIANTS), "utf8")).toBe(templateText(VARIANTS));
  });

  it("names class-variance-authority as missing when the site lacks it, because button-variants.ts imports it", () => {
    const site = join(root, "fresh");
    mkdirSync(site, { recursive: true });
    writeFileSync(
      join(site, "package.json"),
      JSON.stringify({
        dependencies: { clsx: "1", "tailwind-merge": "3", "radix-ui": "1", react: "19" },
      }),
    );
    const result = addComponent(
      { fs: nodeFileSystem, template: current, hash: sha256 },
      { siteAbs: site, name: "button" },
    );
    expect(result.missingPackages).toEqual(["class-variance-authority"]);
  });
});
