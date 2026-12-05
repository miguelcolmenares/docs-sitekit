/**
 * The frameworks a component page can show besides React, and what a page says about a component in each one. This
 * module only decides, from the registry entry, so a test can read it. The layout of the pages reads the files.
 *
 * A flavor is added with one line in `FLAVORS`, and its tables of props come from `props.<name>.json`.
 */

/** A framework that the kit ships the components in, as `template/flavors/<name>/`. */
export interface Flavor {
  /** The folder name, the value of `init --framework`, and the key of `flavors` in the registry. */
  name: string;
  /** How a reader knows it. */
  label: string;
  /** The extensions of the files that hold the component, which the page shows as source. */
  extensions: readonly string[];
}

/** Every flavor of the components, in the order of the pages. */
export const FLAVORS: readonly Flavor[] = [
  { name: "vue", label: "Vue", extensions: [".vue"] },
  { name: "svelte", label: "Svelte", extensions: [".svelte"] },
];

/** The part of a registry entry that a page reads. */
export interface FlavorEntry {
  files: readonly string[];
  flavors?: Readonly<Record<string, { files: readonly string[] }>>;
}

/** What a page says about one component in one flavor. */
export type FlavorView =
  /** The component is written in the flavor: its files, and the ones of them that are shown as source. */
  | { kind: "own"; flavor: Flavor; files: readonly string[]; sources: readonly string[] }
  /** The component is an Astro file with no framework in it, so a site of the flavor has the same one. */
  | { kind: "shared"; flavor: Flavor }
  /** The component has a React file and nothing in this flavor. No page has this today, and a test says so. */
  | { kind: "absent"; flavor: Flavor };

/** What the page of an entry says in a flavor. */
export function flavorView(entry: FlavorEntry, flavor: Flavor): FlavorView {
  const own = entry.flavors?.[flavor.name];
  if (own) {
    const sources = own.files.filter((file) => flavor.extensions.some((ext) => file.endsWith(ext)));
    return { kind: "own", flavor, files: own.files, sources };
  }
  return entry.files.some((file) => file.endsWith(".tsx"))
    ? { kind: "absent", flavor }
    : { kind: "shared", flavor };
}

/** The path of a file of a flavor, from the template folder: the source that a site of the flavor gets at `path`. */
export function flavorSourcePath(flavor: Flavor, path: string): string {
  return `flavors/${flavor.name}/${path}`;
}

/** The entries of "On this page" for the flavor sections of a page, in the order of the sections. */
export function flavorHeadings(
  entry: FlavorEntry,
): { depth: number; slug: string; text: string }[] {
  return FLAVORS.filter((flavor) => flavorView(entry, flavor).kind !== "absent").map((flavor) => ({
    depth: 2,
    slug: flavor.name,
    text: `In ${flavor.label}`,
  }));
}
