import {
  addComponent,
  componentFiles,
  frameworkNamed,
  frameworkOfLock,
  frameworksWith,
  initSite,
  listComponents,
  LOCK_FILE,
  upgradeSite,
} from "../application";
import type {
  ComponentRegistry,
  FlavorSource,
  SiteLock,
  TemplateFile,
  TemplateSource,
} from "../application";
import { fakeEnv, fakeTemplate, MemoryFileSystem, sha } from "./support/memory";

const ROOT = "/work/widget";
const SITE = `${ROOT}/site`;

/**
 * A kit with a shared helper (`cn`), a component in React and Vue (`tone`, with a shared file of rules), a page that needs
 * it (`hero`, which the flavor swaps), a component that is React only (`badge`) and one that needs it (`panel`).
 */
const REGISTRY: ComponentRegistry = {
  components: {
    cn: { description: "helper", files: ["src/cn.ts"], requires: [] },
    badge: { description: "badge", files: ["src/badge.tsx"], requires: ["cn"] },
    tone: {
      description: "tone",
      files: ["src/tone.tsx", "src/tone-rules.ts"],
      requires: ["cn"],
      flavors: { vue: { files: ["src/tone.vue", "src/tone.ts"] } },
    },
    hero: { description: "hero", files: ["src/hero.astro"], requires: ["tone"] },
    panel: { description: "panel", files: ["src/panel.astro"], requires: ["badge"] },
  },
};

const kit = (version: string): TemplateFile[] => [
  {
    path: "package.json",
    content: JSON.stringify({ name: "sitekit-site", dependencies: { clsx: "^2.0.0" } }),
  },
  { path: "src/cn.ts", content: `export const cn = 1; // react ${version}\n` },
  { path: "src/badge.tsx", content: `export const Badge = 1; // ${version}\n` },
  { path: "src/tone.tsx", content: `export const Tone = 1; // ${version}\n` },
  { path: "src/tone-rules.ts", content: `export const rules = 1; // ${version}\n` },
  { path: "src/hero.astro", content: `---\nimport { Tone } from "./tone";\n---\n<!-- react -->\n` },
  { path: "src/panel.astro", content: "<aside />\n" },
];

const vue = (version: string): FlavorSource => ({
  omit: ["**/*.tsx"],
  files: [
    {
      path: "package.json",
      content: JSON.stringify({
        name: "sitekit-site",
        dependencies: { clsx: "^2.0.0", vue: "^3.5.0" },
      }),
    },
    { path: "src/cn.ts", content: `export const cn = 1; // vue ${version}\n` },
    { path: "src/tone.vue", content: `<template><b /></template> <!-- ${version} -->\n` },
    {
      path: "src/tone.ts",
      content: `export { default as Tone } from "./tone.vue"; // ${version}\n`,
    },
    { path: "src/hero.astro", content: `---\nimport { Tone } from "./tone";\n---\n<!-- vue -->\n` },
  ],
});

const kitOf = (version: string, withFlavor = true): TemplateSource =>
  fakeTemplate({
    files: kit(version),
    version,
    registry: REGISTRY,
    ...(withFlavor ? { flavors: { vue: vue(version) } } : {}),
  });

const env = fakeEnv({ remoteUrl: "https://github.com/me/widget.git" });

/** A repository with a site made by `init` at `version`. */
function site(version: string, framework?: string, withFlavor = true) {
  const fs = new MemoryFileSystem({
    [`${ROOT}/package.json`]: JSON.stringify({ name: "@me/widget", description: "A widget." }),
    [`${ROOT}/docs/start.md`]: "# Start\n",
  });
  initSite(
    { fs, env, template: kitOf(version, withFlavor), hash: sha },
    { root: ROOT, siteDir: "site", framework },
  );
  return fs;
}
const lockOf = (fs: MemoryFileSystem) =>
  JSON.parse(fs.readText(`${SITE}/${LOCK_FILE}`)) as SiteLock;
const add = (fs: MemoryFileSystem, name: string, options: { force?: boolean } = {}) =>
  addComponent({ fs, template: kitOf("0.2.0"), hash: sha }, { siteAbs: SITE, name, ...options });
const upgrade = (fs: MemoryFileSystem, template: TemplateSource, apply = true) =>
  upgradeSite({ fs, env, template, hash: sha }, { root: ROOT, siteDir: "site", apply });
const snapshot = (fs: MemoryFileSystem) => [...fs.files];

describe("frameworkOfLock", () => {
  const template = kitOf("0.2.0");

  it("is React when the lock has no flavor, as for every site made before", () => {
    expect(frameworkOfLock(template, {})).toBe("react");
    expect(frameworkOfLock(template, { flavor: undefined })).toBe("react");
  });

  it("is the flavor the lock names, when the package ships it", () => {
    expect(frameworkOfLock(template, { flavor: "vue" })).toBe("vue");
  });

  it("takes an explicit react as React", () => {
    expect(frameworkOfLock(template, { flavor: "react" })).toBe("react");
  });

  it("stops on a flavor that this package does not ship, and says which ones it ships", () => {
    expect(() => frameworkOfLock(template, { flavor: "svelte" })).toThrow(
      /made with the svelte flavor, which this version of docs-sitekit does not ship \(it ships: react, vue\).*Nothing was changed/,
    );
  });

  it.each([3, null, "", {}, true])("stops on %j, which is not a name", (value) => {
    expect(() => frameworkOfLock(template, { flavor: value })).toThrow(/not a name/);
  });
});

describe("componentFiles", () => {
  const template = kitOf("0.2.0");
  const react = frameworkNamed(template, "react");
  const flavor = frameworkNamed(template, "vue");
  const entry = (name: string) => REGISTRY.components[name]!;

  it("is the files of the entry for React", () => {
    expect(componentFiles(entry("tone"), react)).toEqual(["src/tone.tsx", "src/tone-rules.ts"]);
    expect(componentFiles(entry("badge"), react)).toEqual(["src/badge.tsx"]);
  });

  it("is the shared files of the entry and the files of the flavor, and none of the React files", () => {
    expect(componentFiles(entry("tone"), flavor)).toEqual([
      "src/tone-rules.ts",
      "src/tone.vue",
      "src/tone.ts",
    ]);
  });

  it("keeps the files that no flavor replaces, for a component that is not React", () => {
    expect(componentFiles(entry("cn"), flavor)).toEqual(["src/cn.ts"]);
    expect(componentFiles(entry("hero"), flavor)).toEqual(["src/hero.astro"]);
  });

  it("is nothing for a component with a React file and no version in the flavor", () => {
    expect(componentFiles(entry("badge"), flavor)).toBeUndefined();
  });

  it("names the frameworks that have a component", () => {
    expect(frameworksWith(template, entry("badge"))).toEqual(["react"]);
    expect(frameworksWith(template, entry("tone"))).toEqual(["react", "vue"]);
    expect(frameworksWith(template, entry("cn"))).toEqual(["react", "vue"]);
  });
});

describe("listComponents of a framework", () => {
  const template = kitOf("0.2.0");
  const names = (framework?: string) =>
    listComponents(REGISTRY, framework ? frameworkNamed(template, framework) : undefined).map(
      (component) => component.name,
    );

  it("lists every component when no site is given, and for React", () => {
    expect(names()).toEqual(["badge", "cn", "hero", "panel", "tone"]);
    expect(names("react")).toEqual(["badge", "cn", "hero", "panel", "tone"]);
  });

  it("lists only the components that have a version in the flavor", () => {
    expect(names("vue")).toEqual(["cn", "hero", "tone"]);
  });

  it("leaves out a component that needs one without a version, which `add` would refuse", () => {
    expect(names("vue")).not.toContain("panel");
  });
});

describe("addComponent in a site with no flavor", () => {
  it("writes the React files and keeps the lock as it was, with no flavor", () => {
    const fs = site("0.1.0");
    for (const path of ["src/tone.tsx", "src/tone-rules.ts", "src/cn.ts"])
      fs.remove(`${SITE}/${path}`);
    const result = add(fs, "tone");
    expect(result.written.sort()).toEqual(["src/cn.ts", "src/tone-rules.ts", "src/tone.tsx"]);
    expect(fs.readText(`${SITE}/src/tone.tsx`)).toContain("0.2.0");
    expect(fs.exists(`${SITE}/src/tone.vue`)).toBe(false);
    expect(lockOf(fs)).not.toHaveProperty("flavor");
    expect(Object.keys(lockOf(fs))).toEqual(["sitekit", "files"]);
  });

  it("takes a lock without a flavor as React even when the package ships a flavor, and a React-only component is written", () => {
    const fs = site("0.1.0");
    fs.remove(`${SITE}/src/badge.tsx`);
    expect(add(fs, "badge").written.sort()).toEqual(["src/badge.tsx", "src/cn.ts"]);
  });

  it("works with no lock at all, as before", () => {
    const fs = new MemoryFileSystem();
    expect(add(fs, "badge").written).toEqual(["src/cn.ts", "src/badge.tsx"]);
    expect(lockOf(fs)).not.toHaveProperty("flavor");
  });
});

describe("addComponent in a site with the vue flavor", () => {
  it("restores the files of the flavor, its shared files and the helper, and no React file", () => {
    const fs = site("0.1.0", "vue");
    for (const path of ["src/tone.vue", "src/tone.ts", "src/tone-rules.ts", "src/cn.ts"]) {
      fs.remove(`${SITE}/${path}`);
    }
    const result = add(fs, "tone");
    expect(result.written.sort()).toEqual([
      "src/cn.ts",
      "src/tone-rules.ts",
      "src/tone.ts",
      "src/tone.vue",
    ]);
    expect(fs.readText(`${SITE}/src/tone.vue`)).toContain("0.2.0");
    // `cn.ts` is the flavor's copy, not the template's.
    expect(fs.readText(`${SITE}/src/cn.ts`)).toContain("vue 0.2.0");
    expect(fs.exists(`${SITE}/src/tone.tsx`)).toBe(false);
    expect(fs.listFiles(SITE).filter((path) => path.endsWith(".tsx"))).toEqual([]);
  });

  it("keeps the flavor in the lock, with the key where it was, and records the hash of each file it wrote", () => {
    const fs = site("0.1.0", "vue");
    fs.remove(`${SITE}/src/tone.vue`);
    add(fs, "tone");
    const lock = lockOf(fs);
    expect(Object.keys(lock)).toEqual(["sitekit", "flavor", "files"]);
    expect(lock.flavor).toBe("vue");
    expect(lock.files["src/tone.vue"]).toBe(sha(fs.readText(`${SITE}/src/tone.vue`)));
  });

  it("restores a file that a site deleted, and keeps one it edited unless force is given", () => {
    const fs = site("0.1.0", "vue");
    fs.writeText(`${SITE}/src/tone.vue`, "<template>mine</template>\n");
    const kept = add(fs, "tone");
    expect(kept.kept).toEqual(["src/tone.vue"]);
    expect(fs.readText(`${SITE}/src/tone.vue`)).toBe("<template>mine</template>\n");
    const forced = add(fs, "tone", { force: true });
    expect(forced.written).toContain("src/tone.vue");
    expect(fs.readText(`${SITE}/src/tone.vue`)).toContain("0.2.0");
  });

  it("writes the swapped copy of a file that the flavor replaces, not the template's", () => {
    const fs = site("0.1.0", "vue");
    fs.remove(`${SITE}/src/hero.astro`);
    add(fs, "hero");
    expect(fs.readText(`${SITE}/src/hero.astro`)).toContain("<!-- vue -->");
  });

  it("refuses a component that has no version in the flavor, writes nothing and says which frameworks have it", () => {
    const fs = site("0.1.0", "vue");
    const before = snapshot(fs);
    expect(() => add(fs, "badge")).toThrow(
      'The component "badge" has no vue version, and this site was made with the vue flavor. It exists for: react. No files were written.',
    );
    expect(snapshot(fs)).toEqual(before);
    expect(fs.exists(`${SITE}/src/badge.tsx`)).toBe(false);
  });

  it("names the component that needs one without a version, and writes nothing, not even what comes first", () => {
    const fs = site("0.1.0", "vue");
    for (const path of ["src/cn.ts", "src/panel.astro"]) fs.remove(`${SITE}/${path}`);
    const before = snapshot(fs);
    expect(() => add(fs, "panel")).toThrow(
      /The component "badge" \(required by panel\) has no vue version/,
    );
    expect(snapshot(fs)).toEqual(before);
  });

  it("still says that an unknown component is unknown", () => {
    const fs = site("0.1.0", "vue");
    expect(() => add(fs, "nope")).toThrow(/Unknown component "nope".*sitekit list/);
  });

  it("checks the paths of the files of the flavor before it writes any", () => {
    const fs = site("0.1.0", "vue");
    for (const path of ["src/cn.ts", "src/tone-rules.ts", "src/tone.vue", "src/tone.ts"]) {
      fs.remove(`${SITE}/${path}`);
    }
    // `src/tone.ts` of the flavor would be written where there is a folder.
    fs.writeText(`${SITE}/src/tone.ts/inside.txt`, "mine");
    const before = snapshot(fs);
    expect(() => add(fs, "tone")).toThrow(/Unsafe managed path "src\/tone\.ts"/);
    expect(snapshot(fs)).toEqual(before);
  });

  it("stops on a lock that names a flavor the package does not ship, before it writes", () => {
    const fs = site("0.1.0", "vue");
    const lock = lockOf(fs);
    fs.writeText(`${SITE}/${LOCK_FILE}`, JSON.stringify({ ...lock, flavor: "svelte" }));
    fs.remove(`${SITE}/src/tone.vue`);
    const before = snapshot(fs);
    expect(() => add(fs, "tone")).toThrow(/svelte flavor, which this version of docs-sitekit/);
    expect(snapshot(fs)).toEqual(before);
  });
});

describe("upgradeSite follows the flavor of the site", () => {
  it("brings a site with the flavor to the new version with the files of the flavor, and no React file", () => {
    const fs = site("0.1.0", "vue");
    const result = upgrade(fs, kitOf("0.2.0"));
    expect(result.flavor).toBe("vue");
    expect(result.replaced.sort()).toEqual([
      "site/src/cn.ts",
      "site/src/tone-rules.ts",
      "site/src/tone.ts",
      "site/src/tone.vue",
    ]);
    expect(fs.readText(`${SITE}/src/tone.vue`)).toContain("0.2.0");
    expect(fs.readText(`${SITE}/src/cn.ts`)).toContain("vue 0.2.0");
    // What the flavor leaves out does not come back, and the site was never given it.
    expect(fs.listFiles(SITE).filter((path) => path.endsWith(".tsx"))).toEqual([]);
    expect(result.added).toEqual([]);
    expect(result.retired).toEqual([]);
  });

  it("keeps the flavor in the lock, with the key where it was, and the hash of every file the flavor holds", () => {
    const fs = site("0.1.0", "vue");
    upgrade(fs, kitOf("0.2.0"));
    const lock = lockOf(fs);
    expect(Object.keys(lock)).toEqual(["sitekit", "flavor", "files"]);
    expect(lock).toMatchObject({ sitekit: "0.2.0", flavor: "vue" });
    expect(Object.keys(lock.files).some((path) => path.endsWith(".tsx"))).toBe(false);
    for (const [path, hash] of Object.entries(lock.files)) {
      expect(sha(fs.readText(`${SITE}/${path}`))).toBe(hash);
    }
  });

  it("changes nothing at the same version, and a second upgrade has nothing left to do", () => {
    const fs = site("0.1.0", "vue");
    const before = snapshot(fs);
    const same = upgrade(fs, kitOf("0.1.0"));
    expect(snapshot(fs)).toEqual(before);
    expect(same.replaced.concat(same.added, same.conflicts, same.retired)).toEqual([]);
    upgrade(fs, kitOf("0.2.0"));
    const second = upgrade(fs, kitOf("0.2.0"));
    expect(second.replaced.concat(second.added, second.conflicts)).toEqual([]);
  });

  it("keeps a file the site edited, and leaves the new version next to it when both changed", () => {
    const fs = site("0.1.0", "vue");
    fs.writeText(`${SITE}/src/tone.vue`, "<template>mine</template>\n");
    const result = upgrade(fs, kitOf("0.2.0"));
    expect(result.conflicts).toEqual(["site/src/tone.vue"]);
    expect(fs.readText(`${SITE}/src/tone.vue`)).toBe("<template>mine</template>\n");
    expect(fs.readText(`${SITE}/src/tone.vue.sitekit-new`)).toContain("0.2.0");
  });

  it("does not bring back a file of the flavor that the site deleted", () => {
    const fs = site("0.1.0", "vue");
    fs.remove(`${SITE}/src/tone.vue`);
    const result = upgrade(fs, kitOf("0.2.0"));
    expect(result.deleted).toEqual(["site/src/tone.vue"]);
    expect(fs.exists(`${SITE}/src/tone.vue`)).toBe(false);
  });

  it("adds a file that the flavor gained, and retires one that it dropped", () => {
    const fs = site("0.1.0", "vue");
    const next: FlavorSource = {
      ...vue("0.2.0"),
      files: [
        ...vue("0.2.0").files.filter((file) => file.path !== "src/tone.ts"),
        { path: "src/new.vue", content: "<template><i /></template>\n" },
      ],
    };
    const result = upgrade(
      fs,
      fakeTemplate({
        files: kit("0.2.0"),
        version: "0.2.0",
        registry: REGISTRY,
        flavors: { vue: next },
      }),
    );
    expect(result.added).toEqual(["site/src/new.vue"]);
    expect(result.retired).toEqual(["site/src/tone.ts"]);
    expect(fs.exists(`${SITE}/src/tone.ts`)).toBe(true);
  });

  it("checks the paths of the files of the flavor before it writes any", () => {
    const fs = site("0.1.0", "vue");
    fs.writeText(`${SITE}/src/deep`, "a file where the flavor wants a folder");
    const next: FlavorSource = {
      ...vue("0.2.0"),
      files: [...vue("0.2.0").files, { path: "src/deep/new.vue", content: "<template />\n" }],
    };
    const before = snapshot(fs);
    expect(() =>
      upgrade(
        fs,
        fakeTemplate({
          files: kit("0.2.0"),
          version: "0.2.0",
          registry: REGISTRY,
          flavors: { vue: next },
        }),
      ),
    ).toThrow(/Unsafe managed path "src\/deep\/new\.vue"/);
    expect(snapshot(fs)).toEqual(before);
  });

  it("stops on a flavor that the package does not ship, and writes nothing", () => {
    const fs = site("0.1.0", "vue");
    const before = snapshot(fs);
    expect(() => upgrade(fs, kitOf("0.2.0", false))).toThrow(
      /made with the vue flavor, which this version of docs-sitekit does not ship \(it ships: react\)/,
    );
    expect(snapshot(fs)).toEqual(before);
  });

  it("does not take a flavor of its own: the options have none", () => {
    const fs = site("0.1.0", "vue");
    const result = upgradeSite({ fs, env, template: kitOf("0.2.0"), hash: sha }, {
      root: ROOT,
      siteDir: "site",
      apply: true,
      framework: "react",
    } as never);
    expect(result.flavor).toBe("vue");
    expect(fs.listFiles(SITE).filter((path) => path.endsWith(".tsx"))).toEqual([]);
  });
});

describe("upgradeSite of a React site made before flavors", () => {
  it("gives the same result and the same files as before, with a package that now ships a flavor", () => {
    // 0.5.0: no flavor in the package and none in the lock. Upgraded by a package that has the flavor and one that has not.
    const withFlavor = site("0.5.0", undefined, false);
    const without = site("0.5.0", undefined, false);
    const first = upgrade(withFlavor, kitOf("0.6.0", true));
    const second = upgrade(without, kitOf("0.6.0", false));
    expect(first).toEqual(second);
    expect([...withFlavor.files]).toEqual([...without.files]);
  });

  it("keeps the React files, adds no Vue file, and writes a lock with no flavor", () => {
    const fs = site("0.5.0", undefined, false);
    const result = upgrade(fs, kitOf("0.6.0"));
    expect(result).not.toHaveProperty("flavor");
    expect(result.replaced.sort()).toEqual(
      [
        "site/src/badge.tsx",
        "site/src/cn.ts",
        "site/src/tone-rules.ts",
        "site/src/tone.tsx",
      ].sort(),
    );
    expect(result.added).toEqual([]);
    const paths = fs.listFiles(SITE);
    expect(paths).toEqual(expect.arrayContaining(["src/badge.tsx", "src/tone.tsx"]));
    expect(paths.filter((path) => path.endsWith(".vue"))).toEqual([]);
    expect(fs.readText(`${SITE}/src/cn.ts`)).toContain("react 0.6.0");
    const lock = lockOf(fs);
    expect(lock).not.toHaveProperty("flavor");
    expect(Object.keys(lock)).toEqual(["sitekit", "files"]);
    expect(lock.sitekit).toBe("0.6.0");
  });
});
