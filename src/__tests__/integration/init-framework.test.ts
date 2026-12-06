import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { frameworksOf, LOCK_FILE, renderTemplateFile } from "../../application";
import type { SiteLock } from "../../application";
import { packagedTemplate } from "../../infrastructure";
import { runCli } from "../../presentation";

/** A git hook sets GIT_DIR and GIT_INDEX_FILE, which would aim `git init` at the real repository. */
const GIT_FREE_ENV = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
);

const ROOT = join(__dirname, "..", "..", "..");
const TEMPLATE_ROOT = join(ROOT, "template");
const template = packagedTemplate(TEMPLATE_ROOT);

/** Every file under a folder, as paths relative to it. */
const tree = (folder: string, prefix = ""): string[] =>
  readdirSync(join(folder, prefix), { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === ".git") return [];
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    return entry.isDirectory() ? tree(folder, path) : [path];
  });

let repo: string;
const write = (path: string, text: string) => {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, text);
};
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
const text = (path: string) => readFileSync(join(repo, path), "utf8");
const lockOf = (siteDir = "site") => JSON.parse(text(`${siteDir}/${LOCK_FILE}`)) as SiteLock;

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "sitekit-framework-"));
  execFileSync("git", ["init", "-q", "-b", "main"], { cwd: repo, env: GIT_FREE_ENV });
  execFileSync("git", ["remote", "add", "origin", "https://github.com/demo/framework.git"], {
    cwd: repo,
    env: GIT_FREE_ENV,
  });
  write(
    join(repo, "package.json"),
    JSON.stringify({ name: "framework", version: "1.0.0", description: "A project." }),
  );
  write(join(repo, "README.md"), "# Framework\n\nA project.\n");
  // A repository of its own, with a src/ folder that the site must never touch.
  write(join(repo, "src", "index.ts"), "export const mine = 1;\n");
  write(join(repo, "docs", "getting-started.md"), "# Getting started\n\nInstall it.\n");
});
afterEach(() => rmSync(repo, { recursive: true, force: true }));

describe("sitekit init, without a flag", () => {
  it("makes the site it always made: every file of the template as it is, and the three files of init", () => {
    expect(run(["init"]).code).toBe(0);
    const identity = { name: "framework-docs", description: "Documentation site for framework." };
    const files = template.files();
    expect(tree(join(repo, "site")).sort()).toEqual(
      [...files.map((file) => file.path), "sitekit.config.json", ".gitignore", LOCK_FILE].sort(),
    );
    for (const file of files) {
      expect({ path: file.path, text: text(`site/${file.path}`) }).toEqual({
        path: file.path,
        text: renderTemplateFile(file, identity),
      });
    }
    // The React site: React files, React packages, no Vue or Svelte and no flavor in the lock.
    const paths = tree(join(repo, "site"));
    expect(paths.filter((path) => path.endsWith(".tsx")).length).toBeGreaterThan(20);
    expect(paths).toContain("components.json");
    expect(paths.filter((path) => /\.(vue|svelte)$/.test(path))).toEqual([]);
    expect(paths.filter((path) => path.startsWith("flavors/"))).toEqual([]);
    expect(Object.keys(JSON.parse(text("site/package.json")).dependencies)).toEqual(
      expect.arrayContaining(["react", "react-dom", "@astrojs/react", "radix-ui", "lucide-react"]),
    );
    expect(lockOf()).not.toHaveProperty("flavor");
  });

  it("makes the same files with --framework react", () => {
    run(["init"]);
    const first = tree(join(repo, "site")).map((path) => [path, text(`site/${path}`)]);
    rmSync(join(repo, "site"), { recursive: true });
    rmSync(join(repo, ".github"), { recursive: true });
    expect(run(["init", "--framework", "react"]).code).toBe(0);
    expect(tree(join(repo, "site")).map((path) => [path, text(`site/${path}`)])).toEqual(first);
  });
});

describe.each(frameworksOf(template).filter((name) => name !== "react"))(
  "sitekit init --framework %s",
  (name) => {
    const extension = `.${name}`;

    it("makes a site with the files of the flavor and no React: no file, no package, no import", () => {
      const { code, out } = run(["init", "--framework", name]);
      expect(code).toBe(0);
      expect(out).toMatch(/Wrote \d+ files/);
      const paths = tree(join(repo, "site"));
      expect(paths.filter((path) => path.endsWith(".tsx"))).toEqual([]);
      expect(paths).not.toContain("components.json");
      expect(
        paths.filter((path) => path.startsWith("flavors/") || path.endsWith("flavor.json")),
      ).toEqual([]);
      expect(paths).toContain(`src/presentation/components/site/tone-badge${extension}`);
      const manifest = text("site/package.json");
      for (const react of ["react", "react-dom", "radix-ui", "@astrojs/react", "lucide-react"]) {
        expect(manifest).not.toContain(`"${react}"`);
      }
      expect(manifest).not.toContain("docs-sitekit");
      expect(JSON.parse(manifest).name).toBe("framework-docs");
      expect(JSON.parse(text("site/package-lock.json")).name).toBe("framework-docs");
      // No file of the site reaches React, from any import, `.astro`, `.vue` and `.svelte` included.
      const reaching = paths.filter(
        (path) =>
          /\.(ts|astro|vue|svelte|mjs)$/.test(path) &&
          /from\s+["'](react|react-dom(\/[^"']*)?|radix-ui|lucide-react|@astrojs\/react)["']/.test(
            text(`site/${path}`),
          ),
      );
      expect(reaching).toEqual([]);
      expect(text("site/astro.config.ts")).toContain(`${name}()`);
      expect(text("site/astro.config.ts")).not.toMatch(/react/);
    });

    it("writes the flavor to the lock, and the hash of each file is the one of what the site holds", () => {
      run(["init", "--framework", name]);
      const lock = lockOf();
      expect(lock.flavor).toBe(name);
      expect(lock.files[`src/presentation/components/site/tone-badge${extension}`]).toMatch(
        /^[0-9a-f]{64}$/,
      );
      expect(lock.files["package-lock.json"]).toMatch(/^[0-9a-f]{64}$/);
      expect(Object.keys(lock.files)).not.toContain("components.json");
    });

    it("takes the other files of the template as they are: one copy of the domain, the application and the infrastructure", () => {
      run(["init", "--framework", name]);
      const own = new Set(template.flavor(name).files.map((file) => file.path));
      for (const file of template.files()) {
        if (own.has(file.path) || /\.tsx$|^components\.json$/.test(file.path)) continue;
        expect({ path: file.path, text: text(`site/${file.path}`) }).toEqual({
          path: file.path,
          text: file.content,
        });
      }
    });

    it("writes into --dir only, refuses a folder that has files and leaves the src/ of the repository alone", () => {
      write(join(repo, "site", "mine.txt"), "mine");
      const refused = run(["init", "--framework", name]);
      expect(refused.code).toBe(1);
      expect(refused.err).toMatch(/already has files/);
      expect(run(["init", "--framework", name, "--dir", "docs-site"]).code).toBe(0);
      expect(text("src/index.ts")).toBe("export const mine = 1;\n");
      expect(tree(repo).filter((path) => path.startsWith("src/"))).toEqual(["src/index.ts"]);
      expect(tree(repo).filter((path) => path.startsWith("site/"))).toEqual(["site/mine.txt"]);
    });

    it("writes nothing in a dry run", () => {
      const { code, out } = run(["init", "--framework", name, "--dry-run"]);
      expect(code).toBe(0);
      expect(out).toMatch(/Would write/);
      expect(tree(repo)).not.toContain("site/package.json");
    });
  },
);

describe("sitekit init --framework, a wrong value", () => {
  it.each(["angular", "Vue", "Svelte", ""])(
    "refuses %j with a clear error and writes nothing",
    (value) => {
      const before = tree(repo).sort();
      const { code, err } = run(["init", "--framework", value]);
      expect(code).toBe(1);
      expect(err).toContain(`Unknown framework "${value}". Pick one of: react, svelte, vue.`);
      expect(tree(repo).sort()).toEqual(before);
    },
  );

  it("is named in the help, with the values", () => {
    const { out } = run(["--help"]);
    expect(out).toMatch(/--framework react\|vue\|svelte/);
  });
});
