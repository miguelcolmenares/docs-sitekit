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
import { dirname, join } from "node:path";
import { componentFiles, frameworkNamed, LOCK_FILE } from "../../application";
import type { SiteLock } from "../../application";
import { packagedTemplate, sha256 } from "../../infrastructure";
import { runCli } from "../../presentation";

/** A git hook sets GIT_DIR and GIT_INDEX_FILE, which would aim `git init` at the real repository. */
const GIT_FREE_ENV = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
);

const ROOT = join(__dirname, "..", "..", "..");
const TEMPLATE_ROOT = join(ROOT, "template");
const template = packagedTemplate(TEMPLATE_ROOT);
const registry = template.registry();

/** Every file under a folder, as paths relative to it. */
const tree = (folder: string, prefix = ""): string[] =>
  readdirSync(join(folder, prefix), { withFileTypes: true }).flatMap((entry) => {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    return entry.isDirectory() ? tree(folder, path) : [path];
  });

let repo: string;
const SITE = () => join(repo, "site");
const run = (args: string[]) => {
  let out = "";
  let err = "";
  const code = runCli(args, {
    out: (text) => (out += text),
    err: (text) => (err += text),
    cwd: repo,
    templateRoot: TEMPLATE_ROOT,
  });
  return { code, out, err };
};
const read = (path: string) => readFileSync(join(SITE(), path), "utf8");
const write = (path: string, text: string) => {
  mkdirSync(dirname(join(SITE(), path)), { recursive: true });
  writeFileSync(join(SITE(), path), text);
};
const lockOf = () => JSON.parse(read(LOCK_FILE)) as SiteLock;
/** The whole site as path to text: what a command must leave as it was, or restore. */
const contents = () => Object.fromEntries(tree(SITE()).map((path) => [path, read(path)]));

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "sitekit-flavor-follow-"));
  execFileSync("git", ["init", "-q", "-b", "main"], { cwd: repo, env: GIT_FREE_ENV });
  execFileSync("git", ["remote", "add", "origin", "https://github.com/demo/follow.git"], {
    cwd: repo,
    env: GIT_FREE_ENV,
  });
  writeFileSync(
    join(repo, "package.json"),
    JSON.stringify({ name: "follow", version: "1.0.0", description: "A project." }),
  );
  mkdirSync(join(repo, "docs"));
  writeFileSync(join(repo, "docs", "start.md"), "# Start\n\nInstall it.\n");
});
afterEach(() => rmSync(repo, { recursive: true, force: true }));

describe.each(["vue", "svelte"] as const)("a site made with the %s flavor", (flavor) => {
  const extension = `.${flavor}`;
  beforeEach(() => {
    expect(run(["init", "--framework", flavor]).code).toBe(0);
  });

  it("lists the components it can add: the ones with a version of the flavor, and not the six React primitives", () => {
    const { code, out } = run(["list"]);
    expect(code).toBe(0);
    const listed = out
      .split("\n")
      .filter(Boolean)
      .map((line) => line.split(/\s+/)[0]);
    for (const name of ["tone-badge", "icon", "command-box", "button", "callout", "site-footer"]) {
      expect(listed).toContain(name);
    }
    for (const name of ["badge", "card", "separator", "sheet", "tabs", "tooltip"]) {
      expect(listed).not.toContain(name);
    }
    const framework = frameworkNamed(template, flavor);
    expect(listed.sort()).toEqual(
      Object.entries(registry.components)
        .filter(([, entry]) => componentFiles(entry, framework) !== undefined)
        .map(([name]) => name)
        .sort(),
    );
  });

  it("restores a deleted component from the flavor: same files, same text, no React file, and the lock keeps the flavor", () => {
    const before = contents();
    const lockBefore = read(LOCK_FILE);
    const files = [
      `src/presentation/components/site/tone-badge${extension}`,
      "src/presentation/components/site/tone-badge.ts",
    ];
    for (const path of files) rmSync(join(SITE(), path));
    const { code, out } = run(["add", "tone-badge"]);
    expect(code).toBe(0);
    for (const path of files) expect(out).toContain(`✓ ${path}`);
    expect(contents()).toEqual(before);
    expect(read(LOCK_FILE)).toBe(lockBefore);
    expect(lockOf().flavor).toBe(flavor);
    expect(tree(SITE()).filter((path) => path.endsWith(".tsx"))).toEqual([]);
  });

  it("restores every component it lists, with its shared files and its swapped ones, byte for byte", () => {
    const before = contents();
    const framework = frameworkNamed(template, flavor);
    const names = Object.entries(registry.components)
      .filter(([, entry]) => componentFiles(entry, framework) !== undefined)
      .map(([name]) => name);
    for (const name of names) {
      for (const path of componentFiles(registry.components[name]!, framework)!) {
        rmSync(join(SITE(), path), { force: true });
      }
    }
    expect(Object.keys(contents()).length).toBeLessThan(Object.keys(before).length);
    for (const name of names) expect(run(["add", name])).toMatchObject({ code: 0 });
    expect(contents()).toEqual(before);
  });

  it("restores the shared files of a component that the flavor does not list (the brands of icon, button-variants of button)", () => {
    const shared = [
      "src/domain/brands/brand-data.ts",
      "src/presentation/components/ui/button-variants.ts",
    ];
    for (const path of shared) rmSync(join(SITE(), path));
    rmSync(join(SITE(), `src/presentation/components/site/icon${extension}`));
    expect(run(["add", "icon"]).code).toBe(0);
    expect(run(["add", "button"]).code).toBe(0);
    for (const path of shared) expect(existsSync(join(SITE(), path))).toBe(true);
    expect(existsSync(join(SITE(), `src/presentation/components/site/icon${extension}`))).toBe(
      true,
    );
  });

  it("writes the copy of the flavor of a file that the flavor swaps", () => {
    const path = "src/presentation/components/site/site-header.astro";
    const swapped = template.flavor(flavor).files.find((file) => file.path === path)!.content;
    expect(swapped).not.toBe(template.files().find((file) => file.path === path)!.content);
    rmSync(join(SITE(), path));
    expect(run(["add", "site-header"]).code).toBe(0);
    expect(read(path)).toBe(swapped);
  });

  it("refuses a component that has no version in the flavor: an error, nothing written, and it names where it exists", () => {
    const before = contents();
    const { code, err, out } = run(["add", "badge"]);
    expect(code).toBe(1);
    expect(out).toBe("");
    expect(err).toContain(`The component "badge" has no ${flavor} version`);
    expect(err).toContain("It exists for: react.");
    expect(contents()).toEqual(before);
    expect(existsSync(join(SITE(), "src/presentation/components/ui/badge.tsx"))).toBe(false);
  });

  it("keeps a file you edited, as for React, and --force restores the flavor's version", () => {
    const path = `src/presentation/components/site/tone-badge${extension}`;
    const original = read(path);
    write(path, "mine\n");
    const kept = run(["add", "tone-badge"]);
    expect(kept.out).toContain(`= ${path} (you changed it, kept`);
    expect(read(path)).toBe("mine\n");
    run(["add", "tone-badge", "--force"]);
    expect(read(path)).toBe(original);
  });

  it("is upgraded with nothing to change at the same version: no file moves, no React file comes back, the flavor stays", () => {
    const before = contents();
    const { code, out } = run(["upgrade", "--apply"]);
    expect(code).toBe(0);
    expect(out).toMatch(new RegExp(`^Upgrading site/ \\(${flavor} flavor\\) at `));
    expect(out).toContain("0 replaced, 0 added, 0 kept, 0 to merge");
    expect(contents()).toEqual(before);
    expect(tree(SITE()).filter((path) => path.endsWith(".tsx"))).toEqual([]);
    expect(lockOf().flavor).toBe(flavor);
  });

  it("takes an older version of a flavor file to the packaged one, and keeps the file you edited", () => {
    const old = `src/presentation/components/site/callout${extension}`;
    const edited = `src/presentation/components/site/stat-row${extension}`;
    const lock = lockOf();
    // A site made by an earlier version: its lock is older, and it holds what that version wrote.
    write(old, "an older callout\n");
    lock.sitekit = "0.4.2";
    lock.files[old] = sha256("an older callout\n");
    write(LOCK_FILE, `${JSON.stringify(lock, null, 2)}\n`);
    write(edited, "mine\n");
    const packaged = template.flavor(flavor).files.find((file) => file.path === old)!.content;
    const { code, out } = run(["upgrade", "--apply"]);
    expect(code).toBe(0);
    expect(out).toContain(`site/${old} (replaced)`);
    expect(out).toContain(`site/${edited} (you changed it, the kit did not, kept)`);
    expect(read(old)).toBe(packaged);
    expect(read(edited)).toBe("mine\n");
    expect(tree(SITE()).filter((path) => path.endsWith(".tsx"))).toEqual([]);
    const after = lockOf();
    expect(after.flavor).toBe(flavor);
    expect(after.sitekit).toBe(template.version());
    expect(Object.keys(after)).toEqual(["sitekit", "flavor", "files"]);
  });

  it("reads the flavor from the lock, so a flavor of its own on the command line is a usage error", () => {
    const before = contents();
    for (const args of [
      ["add", "tone-badge", "--framework", "react"],
      ["upgrade", "--framework", flavor],
      ["list", "--framework", "react"],
    ]) {
      const { code, err } = run(args);
      expect(code).toBe(2);
      expect(err).toContain("--framework is only for `sitekit init`");
    }
    expect(contents()).toEqual(before);
  });
});

describe("a site made with React, before flavors", () => {
  beforeEach(() => {
    expect(run(["init"]).code).toBe(0);
  });

  it("lists every component, as it always did, with and without a site", () => {
    const inside = run(["list"]).out;
    expect(inside.split("\n").filter(Boolean)).toHaveLength(
      Object.keys(registry.components).length,
    );
    expect(inside).toContain("badge");
    rmSync(join(SITE(), LOCK_FILE));
    expect(run(["list"]).out).toBe(inside);
    expect(run(["list", "--dir", "nowhere"]).out).toBe(inside);
  });

  it("restores the React files with add, including a primitive that the flavor leaves out", () => {
    rmSync(join(SITE(), "src/presentation/components/ui/badge.tsx"));
    expect(run(["add", "badge"]).code).toBe(0);
    expect(existsSync(join(SITE(), "src/presentation/components/ui/badge.tsx"))).toBe(true);
    expect(lockOf()).not.toHaveProperty("flavor");
  });

  it("upgrades with no change when its lock was written by 0.5.0: same files, no flavor, no Vue or Svelte file", () => {
    // 0.5.0 wrote a lock with `sitekit` and `files`, and nothing else. Only the version is older here.
    const lock = lockOf();
    expect(Object.keys(lock)).toEqual(["sitekit", "files"]);
    write(LOCK_FILE, `${JSON.stringify({ ...lock, sitekit: "0.5.0" }, null, 2)}\n`);
    const before = contents();
    const { code, out } = run(["upgrade", "--apply"]);
    expect(code).toBe(0);
    expect(out).not.toContain("flavor");
    expect(out).toContain("0 replaced, 0 added, 0 kept, 0 to merge");
    const after = contents();
    const { [LOCK_FILE]: lockAfter, ...files } = after;
    const { [LOCK_FILE]: lockBefore, ...filesBefore } = before;
    expect(files).toEqual(filesBefore);
    expect(JSON.parse(lockAfter!)).toEqual({
      ...JSON.parse(lockBefore!),
      sitekit: template.version(),
    });
    expect(Object.keys(JSON.parse(lockAfter!))).toEqual(["sitekit", "files"]);
    expect(tree(SITE()).filter((path) => /\.(vue|svelte)$/.test(path))).toEqual([]);
  });
});

describe("a lock that names a flavor the package does not ship", () => {
  it("stops add, upgrade and list with a clear error and writes nothing", () => {
    run(["init", "--framework", "vue"]);
    write(LOCK_FILE, `${JSON.stringify({ ...lockOf(), flavor: "angular" }, null, 2)}\n`);
    const before = contents();
    for (const args of [["add", "tone-badge", "--force"], ["upgrade", "--apply"], ["list"]]) {
      const { code, err } = run(args);
      expect(code).toBe(1);
      expect(err).toContain("made with the angular flavor, which this version of docs-sitekit");
    }
    expect(contents()).toEqual(before);
  });
});
