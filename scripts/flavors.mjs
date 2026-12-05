// The flavors of the components: the same site with its components written in another framework.
//
// A flavor is a folder of the template, template/flavors/<name>/, with the layout of a site:
//
//   template/flavors/vue/src/presentation/components/site/tone-badge.vue   is copied to <site>/src/presentation/...
//   template/flavors/vue/astro.config.ts                                   replaces <site>/astro.config.ts
//   template/flavors/vue/flavor.json                                       is not copied: it names the flavor and the
//                                                                          packages it adds to <site>/package.json
//
// `sitekit init` never copies the folder (see NEVER_COPIED in packaged-template.ts), so a site that has no flavor is the
// one it has always been. Nothing offers a flavor to a person yet: verify-package.mjs applies it to a throwaway site, the
// way scripts/recipes.mjs applies a recipe, and the Playwright specs drive the build.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

/** The template folder of this repository, where the flavors are. */
export const TEMPLATE_DIR = resolve(import.meta.dirname, "..", "template");

/** The file of a flavor that is read and not copied. */
export const FLAVOR_FILE = "flavor.json";

/** Every file under a folder, as paths relative to it, in a stable order. */
function listFiles(folder, prefix = "") {
  return readdirSync(join(folder, prefix), { withFileTypes: true })
    .flatMap((entry) => {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      return entry.isDirectory() ? listFiles(folder, path) : [path];
    })
    .filter((path) => !path.endsWith(".DS_Store"))
    .sort();
}

/** The names of the flavors of a template, sorted. */
export function flavorNames(template = TEMPLATE_DIR) {
  const folder = join(template, "flavors");
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

/** What `flavor.json` says: the name, a description and the packages the flavor adds, by version range. */
export function readFlavor(name, template = TEMPLATE_DIR) {
  const file = join(template, "flavors", name, FLAVOR_FILE);
  if (!existsSync(file)) {
    throw new Error(
      `There is no flavor "${name}". The flavors are: ${flavorNames(template).join(", ") || "none"}.`,
    );
  }
  return JSON.parse(readFileSync(file, "utf8"));
}

/** The files a flavor puts in a site: paths relative to the site, with the absolute path of each source. */
export function flavorFiles(name, template = TEMPLATE_DIR) {
  readFlavor(name, template);
  const folder = join(template, "flavors", name);
  return listFiles(folder)
    .filter((path) => path !== FLAVOR_FILE)
    .map((path) => ({ path, source: join(folder, path) }));
}

/**
 * Apply a flavor to a site made by `init`: copy its files over the site's, and add its packages to the `dependencies` of
 * the site's `package.json`, in alphabetical order. The lockfile is not touched, so the caller runs `npm install` after.
 * Returns what it wrote, relative to the site.
 */
export function applyFlavor(name, site, template = TEMPLATE_DIR) {
  const flavor = readFlavor(name, template);
  const written = [];
  for (const { path, source } of flavorFiles(name, template)) {
    const target = join(site, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, readFileSync(source));
    written.push(path);
  }
  const manifestPath = join(site, "package.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const dependencies = { ...manifest.dependencies, ...flavor.dependencies };
  manifest.dependencies = Object.fromEntries(
    Object.entries(dependencies).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  return { written, dependencies: Object.keys(flavor.dependencies) };
}
