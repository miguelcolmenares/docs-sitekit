#!/usr/bin/env node
// Generate the tables of props of the component pages, template/src/examples/props.json, from the TypeScript types
// and the TSDoc of the components. A component that also has a version in a flavor gets its table in props.<flavor>.json,
// read from its `.vue` file (the `Props` and the `Slots` of its script) or from its `.svelte` file (the `Props` of its
// script, where a prop of the type `Snippet` is a slot), so each flavor has a file of its own with the same shape.
//
//   node scripts/build-component-docs.mjs            write the files
//   node scripts/build-component-docs.mjs --check    fail when a file is out of date, and write nothing
//
// A prop or a slot with no description fails the script and is named. The script is TypeScript, so it is bundled first, the way
// build-docs.mjs does it, but into a folder of the repository: `typescript` is not bundled, and it must be found.
// Option, mostly for tests: --out, the file to write or check. The file of a flavor is written next to it, as `<name>.vue.json` and `<name>.svelte.json`.
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { build } from "tsdown";

const ROOT = resolve(import.meta.dirname, "..");
const TEMPLATE = join(ROOT, "template");
const DEFAULT_OUT = join(TEMPLATE, "src", "examples", "props.json");

/** The flavors that have tables, in the order of their files. */
const FLAVORS = ["vue", "svelte"];

/** The file of the tables of a flavor, next to the one of the React tables: `props.json` and `props.vue.json`. */
const flavorOut = (out, flavor) => out.replace(/\.json$/, `.${flavor}.json`);

/** Bundle scripts/component-props.ts and the catalog, and return the JSON they build, one text for each flavor. */
async function buildJson() {
  const dir = mkdtempSync(join(ROOT, ".sitekit-docs-"));
  try {
    await build({
      cwd: ROOT,
      config: false,
      entry: { componentProps: join(ROOT, "scripts", "component-props.ts") },
      outDir: dir,
      format: ["esm"],
      platform: "node",
      dts: false,
      clean: false,
      logLevel: "silent",
      deps: {
        neverBundle: ["typescript"],
        alwaysBundle: [/^(?!typescript$).*/],
        onlyBundle: false,
      },
    });
    const file = readdirSync(dir).find((name) => name.startsWith("componentProps"));
    const reader = await import(join(dir, file));
    const catalog = await bundleCatalog(dir);
    const specs = Object.fromEntries(catalog.PAGES.map((page) => [page.name, page.tables]));
    const flavors = Object.fromEntries(
      FLAVORS.map((flavor) => [
        flavor,
        reader.buildComponentProps(
          TEMPLATE,
          Object.fromEntries(
            catalog.PAGES.filter((page) => page[flavor]).map((page) => [page.name, page[flavor]]),
          ),
        ),
      ]),
    );
    return { react: reader.buildComponentProps(TEMPLATE, specs), ...flavors };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The catalog of the pages is TypeScript too. */
async function bundleCatalog(dir) {
  await build({
    cwd: ROOT,
    config: false,
    entry: { catalog: join(TEMPLATE, "src", "examples", "catalog.ts") },
    outDir: dir,
    format: ["esm"],
    platform: "node",
    dts: false,
    clean: false,
    logLevel: "silent",
  });
  return import(
    join(
      dir,
      readdirSync(dir).find((name) => name.startsWith("catalog")),
    )
  );
}

function main(argv) {
  const check = argv.includes("--check");
  const at = argv.indexOf("--out");
  const out = at === -1 ? DEFAULT_OUT : resolve(argv[at + 1]);
  return buildJson().then((json) => {
    const targets = [
      [out, json.react],
      ...FLAVORS.map((flavor) => [flavorOut(out, flavor), json[flavor]]),
    ];
    if (check) {
      for (const [file, text] of targets) {
        const current = existsSync(file) ? readFileSync(file, "utf8") : "";
        if (current !== text) {
          console.error(`${file} is out of date. Run npm run build:docs and commit the result.`);
          process.exitCode = 1;
          return;
        }
        console.log(`${file} is up to date.`);
      }
      return;
    }
    for (const [file, text] of targets) {
      writeFileSync(file, text);
      console.log(`Wrote ${file}`);
    }
  });
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
