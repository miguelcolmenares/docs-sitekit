import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { ComponentRegistry, FlavorSource, TemplateFile, TemplateSource } from "../application";

/**
 * Folders and files of the template that are never copied into a site. `flavors` holds the files that a flavor adds
 * to a site or replaces in it (`flavors/vue/`, `flavors/svelte/`): it is in the package, but a site that has no flavor gets none of it.
 */
const NEVER_COPIED = new Set([
  "node_modules",
  "dist",
  ".astro",
  "_github",
  "sitekit.config.json",
  ".sitekit.json",
  "registry.json",
  "flavors",
]);

/**
 * Paths of the template, from its root, that belong to the documentation of this project and not to a site:
 * the examples of each component and the layout that shows them. `package.json` leaves them out of the package too.
 */
export const KIT_ONLY_PATHS = ["src/examples", "src/presentation/layouts/collections"] as const;

function collect(directory: string, prefix = ""): TemplateFile[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (NEVER_COPIED.has(entry.name) && prefix === "") return [];
    if (entry.name === ".DS_Store") return [];
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if ((KIT_ONLY_PATHS as readonly string[]).includes(relative)) return [];
    return entry.isDirectory()
      ? collect(join(directory, entry.name), relative)
      : [{ path: relative, content: readFileSync(join(directory, entry.name), "utf8") }];
  });
}

/** The file of a flavor that describes it and is not copied into a site. */
const FLAVOR_FILE = "flavor.json";

/** The flavors the package ships: one folder of `template/flavors/` each, with a `flavor.json`. */
function flavorNames(templateRoot: string): string[] {
  const folder = join(templateRoot, "flavors");
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(folder, entry.name, FLAVOR_FILE)))
    .map((entry) => entry.name)
    .sort();
}

/** Read a flavor: the globs of what it omits, and the files of its folder, `flavor.json` not among them. */
function readFlavor(templateRoot: string, name: string): FlavorSource {
  if (!flavorNames(templateRoot).includes(name)) {
    throw new Error(`There is no flavor "${name}" in this package.`);
  }
  const folder = join(templateRoot, "flavors", name);
  const description = JSON.parse(readFileSync(join(folder, FLAVOR_FILE), "utf8")) as {
    omit?: string[];
  };
  return {
    omit: description.omit ?? [],
    files: collect(folder).filter((file) => file.path !== FLAVOR_FILE),
  };
}

/** The template shipped inside this package. `templateRoot` is the `template/` folder. */
export function packagedTemplate(templateRoot: string): TemplateSource {
  return {
    files: () => collect(templateRoot),
    flavors: () => flavorNames(templateRoot),
    flavor: (name) => readFlavor(templateRoot, name),
    workflow: () => readFileSync(join(templateRoot, "_github", "workflows", "docs.yml"), "utf8"),
    registry: () =>
      JSON.parse(readFileSync(join(templateRoot, "registry.json"), "utf8")) as ComponentRegistry,
    version: () =>
      (
        JSON.parse(readFileSync(join(templateRoot, "..", "package.json"), "utf8")) as {
          version: string;
        }
      ).version,
  };
}

/** Hex SHA-256 of a text. */
export const sha256 = (content: string) => createHash("sha256").update(content).digest("hex");
