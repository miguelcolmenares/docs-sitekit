import {
  addComponent,
  filesFor,
  frameworksOf,
  initSite,
  LOCK_FILE,
  resolveFramework,
  upgradeSite,
} from "../application";
import type { FlavorSource, SiteLock, TemplateFile } from "../application";
import { fakeEnv, fakeTemplate, MemoryFileSystem, sha } from "./support/memory";

const ROOT = "/work/widget";
const SITE = `${ROOT}/site`;

/** A flavor like the real one in shape: its own manifest, a file that replaces one, a new file, and the React file it omits. */
const VUE: FlavorSource = {
  omit: ["**/*.tsx", "components.json"],
  files: [
    {
      path: "package.json",
      content: JSON.stringify({
        name: "sitekit-site",
        private: true,
        dependencies: { clsx: "^2.0.0", vue: "^3.5.0" },
      }),
    },
    {
      path: "package-lock.json",
      content: JSON.stringify({ name: "sitekit-site", packages: { "": { name: "sitekit-site" } } }),
    },
    { path: "src/cn.ts", content: "// the cn of the flavor\n" },
    { path: "src/badge.vue", content: "<template><span /></template>\n" },
  ],
};

const base: TemplateFile[] = [
  ...fakeTemplate().files(),
  { path: "components.json", content: "{}\n" },
];

function setup(initial: Record<string, string> = {}) {
  const fs = new MemoryFileSystem({
    [`${ROOT}/package.json`]: JSON.stringify({ name: "@me/widget", description: "A widget." }),
    [`${ROOT}/src/index.ts`]: "export {}",
    [`${ROOT}/docs/start.md`]: "# Start",
    ...initial,
  });
  const template = fakeTemplate({ files: base, flavors: { vue: VUE } });
  const deps = {
    fs,
    env: fakeEnv({ remoteUrl: "https://github.com/me/widget.git" }),
    template,
    hash: sha,
  };
  return {
    fs,
    deps,
    template,
    run: (options: Partial<Parameters<typeof initSite>[1]> = {}) =>
      initSite(deps, { root: ROOT, siteDir: "site", ...options }),
  };
}
const lockOf = (fs: MemoryFileSystem) =>
  JSON.parse(fs.readText(`${SITE}/${LOCK_FILE}`)) as SiteLock;

describe("resolveFramework", () => {
  const { template } = setup();

  it("is React when nothing is given, which is what the command line passes for an option it did not get", () => {
    expect(resolveFramework(template, undefined)).toBe("react");
  });

  it("takes React and each flavor of the package", () => {
    expect(frameworksOf(template)).toEqual(["react", "vue"]);
    expect(resolveFramework(template, "react")).toBe("react");
    expect(resolveFramework(template, "vue")).toBe("vue");
  });

  it.each(["svelte", "Vue", "vue ", "", "reactjs"])(
    "refuses %j, says what the choices are and does not guess the nearest",
    (value) => {
      expect(() => resolveFramework(template, value)).toThrow(
        `Unknown framework "${value}". Pick one of: react, vue.`,
      );
    },
  );
});

describe("filesFor", () => {
  const { template } = setup();

  it("is the template as it is for React", () => {
    expect(filesFor(template, "react")).toEqual(base);
  });

  it("takes the template without what the flavor omits, replaces a file in its place and adds the others at the end", () => {
    const files = filesFor(template, "vue");
    const paths = files.map((file) => file.path);
    expect(paths).not.toContain("src/button.tsx");
    expect(paths).not.toContain("components.json");
    // `src/cn.ts` keeps its place in the order and has the text of the flavor.
    expect(paths.indexOf("src/cn.ts")).toBe(base.findIndex((file) => file.path === "src/cn.ts"));
    expect(files.find((file) => file.path === "src/cn.ts")?.content).toBe(
      "// the cn of the flavor\n",
    );
    expect(paths.slice(-1)).toEqual(["src/badge.vue"]);
    expect(new Set(paths).size).toBe(paths.length);
  });
});

describe("initSite with a framework", () => {
  it("writes the same files as before when no framework is given, and the lock has no flavor", () => {
    const { fs, run } = setup();
    const result = run();
    expect(result.framework).toBe("react");
    expect(fs.listFiles(SITE).sort()).toEqual(
      [...base.map((file) => file.path), "sitekit.config.json", ".gitignore", LOCK_FILE].sort(),
    );
    expect(fs.readText(`${SITE}/src/button.tsx`)).toContain("radix-ui");
    expect(lockOf(fs)).not.toHaveProperty("flavor");
    expect(Object.keys(lockOf(fs))).toEqual(["sitekit", "files"]);
  });

  it("writes exactly the same files for `react` as for nothing, and for `undefined` as the command line passes it", () => {
    const first = setup();
    first.run();
    const second = setup();
    second.run({ framework: "react" });
    const third = setup();
    third.run({ framework: undefined });
    expect([...second.fs.files]).toEqual([...first.fs.files]);
    expect([...third.fs.files]).toEqual([...first.fs.files]);
  });

  it("makes a site of the flavor: its manifest and files, none of the React ones, and the name of the site", () => {
    const { fs, run } = setup();
    const result = run({ framework: "vue" });
    expect(result.framework).toBe("vue");
    expect(fs.exists(`${SITE}/src/button.tsx`)).toBe(false);
    expect(fs.exists(`${SITE}/components.json`)).toBe(false);
    expect(fs.exists(`${SITE}/flavor.json`)).toBe(false);
    expect(fs.readText(`${SITE}/src/badge.vue`)).toContain("<span />");
    expect(fs.readText(`${SITE}/src/cn.ts`)).toBe("// the cn of the flavor\n");
    const manifest = JSON.parse(fs.readText(`${SITE}/package.json`));
    expect(manifest).toMatchObject({
      name: "widget-docs",
      description: "Documentation site for widget.",
      dependencies: { clsx: "^2.0.0", vue: "^3.5.0" },
    });
    expect(JSON.parse(fs.readText(`${SITE}/package-lock.json`)).name).toBe("widget-docs");
    expect(result.written).not.toContain("site/src/button.tsx");
  });

  it("writes the flavor to the lock, and the hash of every file is the one of what was written", () => {
    const { fs, run } = setup();
    run({ framework: "vue" });
    const lock = lockOf(fs);
    expect(lock.flavor).toBe("vue");
    expect(Object.keys(lock)).toEqual(["sitekit", "flavor", "files"]);
    expect(Object.keys(lock.files).sort()).toEqual(
      fs
        .listFiles(SITE)
        .filter((path) => !["sitekit.config.json", ".gitignore", LOCK_FILE].includes(path))
        .sort(),
    );
    for (const [path, hash] of Object.entries(lock.files)) {
      expect(sha(fs.readText(`${SITE}/${path}`))).toBe(hash);
    }
  });

  it("refuses an unknown framework before it writes anything, in a dry run as well", () => {
    const { fs, run } = setup();
    expect(() => run({ framework: "svelte" })).toThrow(
      'Unknown framework "svelte". Pick one of: react, vue.',
    );
    expect(() => run({ framework: "svelte", dryRun: true, force: true })).toThrow(
      /Unknown framework/,
    );
    expect(fs.exists(SITE)).toBe(false);
    expect(fs.exists(`${ROOT}/.github/workflows/docs.yml`)).toBe(false);
  });

  it("writes nothing for the flavor in a dry run, and says which files it would write", () => {
    const { fs, run } = setup();
    const result = run({ framework: "vue", dryRun: true });
    expect(fs.exists(SITE)).toBe(false);
    expect(result.written).toContain("site/src/badge.vue");
    expect(result.written).not.toContain("site/src/button.tsx");
  });

  it("still refuses a folder that has files, and writes into --dir only, in a repository with its own src/", () => {
    const { fs, run } = setup({ [`${SITE}/mine.txt`]: "mine" });
    expect(() => run({ framework: "vue" })).toThrow(/already has files/);
    expect(fs.readText(`${ROOT}/src/index.ts`)).toBe("export {}");
    expect(fs.exists(`${SITE}/src/badge.vue`)).toBe(false);
    run({ framework: "vue", siteDir: "docs-site" });
    expect(fs.exists(`${ROOT}/docs-site/src/badge.vue`)).toBe(true);
    expect(fs.exists(`${ROOT}/src/badge.vue`)).toBe(false);
    expect(fs.readText(`${ROOT}/src/index.ts`)).toBe("export {}");
  });

  it("keeps a file that exists and does not hash it, as for React, unless force is set", () => {
    const { fs, run } = setup({ [`${SITE}/src/cn.ts`]: "// mine\n" });
    // The folder has files, so it takes --force, and then the flavor replaces the file.
    expect(() => run({ framework: "vue" })).toThrow(/already has files/);
    run({ framework: "vue", force: true });
    expect(fs.readText(`${SITE}/src/cn.ts`)).toBe("// the cn of the flavor\n");
  });
});

describe("a site made with a flavor, before #140", () => {
  it("is not changed by `add`, which would put React files in it", () => {
    const { fs, deps, run } = setup();
    run({ framework: "vue" });
    const before = [...fs.files];
    expect(() =>
      addComponent({ fs, template: deps.template, hash: sha }, { siteAbs: SITE, name: "button" }),
    ).toThrow(/made with the vue flavor/);
    expect([...fs.files]).toEqual(before);
  });

  it("is not changed by `upgrade`, which would bring back the files the flavor leaves out", () => {
    const { fs, deps, run } = setup();
    run({ framework: "vue" });
    const before = [...fs.files];
    expect(() => upgradeSite(deps, { root: ROOT, siteDir: "site", apply: true })).toThrow(
      /made with the vue flavor/,
    );
    expect([...fs.files]).toEqual(before);
  });

  it("does not stop a site of React: no flavor in the lock means React, as for every site made before", () => {
    const { fs, deps, run } = setup();
    run();
    expect(() =>
      addComponent({ fs, template: deps.template, hash: sha }, { siteAbs: SITE, name: "button" }),
    ).not.toThrow();
  });
});
