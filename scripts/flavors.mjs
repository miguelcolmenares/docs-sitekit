// The flavors of the components: the same site with its components written in another framework.
//
// A flavor is a folder of the template, template/flavors/<name>/, with the layout of a site:
//
//   flavors/vue/package.json, package-lock.json, tsconfig.json   replace the site's: a Vue site has no React in them
//   flavors/vue/astro.config.ts                                   replaces the site's: vue() and no react()
//   flavors/vue/src/presentation/components/site/tone-badge.vue   is added to the site, with the `.ts` that names it
//   flavors/vue/src/infrastructure/code-blocks.ts                 replaces the file of the template: the same file with
//                                                                 the icon package of Vue (`swapped` in flavor.json)
//   flavors/vue/flavor.json                                       is not copied: it names the flavor, lists what `init`
//                                                                 leaves out of the template (`omit`) and the files it swaps
//
// `sitekit init --framework vue` makes a site from the template without the files of `omit` and with the files of the
// folder on top (src/application/flavors.ts). That is the site a person gets, and the specs run against it.
//
// `applyFlavorOverReact` below makes the other kind of site, the one that has both: it adds the components of the flavor
// to a React site, so one page can show the Vue component next to the React one and a spec can compare them.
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

/** What `flavor.json` says: the name, a description, the globs of what `init` leaves out of the template, and the files it swaps. */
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

/** The text of the config of a site that has React and a flavor: the config of the flavor, with `react()` back in. */
function configOverReact(flavorConfig) {
  const withImport = flavorConfig.replace(
    'import sitemap from "@astrojs/sitemap";',
    'import react from "@astrojs/react";\nimport sitemap from "@astrojs/sitemap";',
  );
  const config = withImport.replace("integrations: [", "integrations: [react(), ");
  if (config === flavorConfig || !config.includes("react(), ")) {
    throw new Error(
      "The astro.config.ts of the flavor does not have the shape that this script expects.",
    );
  }
  return config;
}

/** The packages that the manifest of a flavor lists and the manifest of the template does not: what the flavor adds. */
export function flavorPackages(name, template = TEMPLATE_DIR) {
  readFlavor(name, template);
  const read = (file) => JSON.parse(readFileSync(file, "utf8"));
  const own = read(join(template, "flavors", name, "package.json")).dependencies;
  const base = read(join(template, "package.json")).dependencies;
  return Object.fromEntries(Object.entries(own).filter(([pkg]) => !(pkg in base)));
}

/**
 * Apply a flavor over a site that `init` made with React: its components, its `.ts` files and its config (with `react()`
 * kept), and its packages added to the `dependencies` of the site's `package.json`, in alphabetical order. The files it
 * swaps are left as they are, because React draws their icons. The lockfile is not touched, so the caller runs
 * `npm install` after. Returns what it wrote, relative to the site.
 */
export function applyFlavorOverReact(name, site, template = TEMPLATE_DIR) {
  const flavor = readFlavor(name, template);
  const own = new Set([
    ...(flavor.swapped ?? []),
    "package.json",
    "package-lock.json",
    "tsconfig.json",
  ]);
  const written = [];
  for (const { path, source } of flavorFiles(name, template)) {
    if (own.has(path)) continue;
    const target = join(site, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(
      target,
      path === "astro.config.ts"
        ? configOverReact(readFileSync(source, "utf8"))
        : readFileSync(source),
    );
    written.push(path);
  }
  const added = flavorPackages(name, template);
  const manifestPath = join(site, "package.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const dependencies = { ...manifest.dependencies, ...added };
  manifest.dependencies = Object.fromEntries(
    Object.entries(dependencies).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  return { written, dependencies: Object.keys(added) };
}
