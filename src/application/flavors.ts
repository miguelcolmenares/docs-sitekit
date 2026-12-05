import { matchesAny } from "../../template/src/domain";
import type { ComponentEntry, TemplateFile, TemplateSource } from "./ports";

/** The framework of the template itself. It is the default and it has no folder of flavor. */
export const DEFAULT_FRAMEWORK = "react";

/** The frameworks a site can be made with: React, which is the template, and each flavor the package ships. */
export function frameworksOf(template: TemplateSource): string[] {
  return [DEFAULT_FRAMEWORK, ...template.flavors()];
}

/**
 * The framework a command line asks for. Nothing given (`undefined`, which is what the command line passes) means React.
 * Anything else that is not React or a flavor of the package is an error, an empty text included, never a guess at the
 * nearest name. Run it before anything is written.
 */
export function resolveFramework(template: TemplateSource, requested: string | undefined): string {
  if (requested === undefined) return DEFAULT_FRAMEWORK;
  const known = frameworksOf(template);
  if (!known.includes(requested)) {
    throw new Error(`Unknown framework "${requested}". Pick one of: ${known.join(", ")}.`);
  }
  return requested;
}

/**
 * The files a site of a framework starts from. React is the template as it is. A flavor takes the template without
 * the files it omits, and its own files on top: a file with the path of one of the template's replaces it, in the
 * same place in the order, and any other is added at the end.
 */
export function filesFor(template: TemplateSource, framework: string): TemplateFile[] {
  const base = template.files();
  if (framework === DEFAULT_FRAMEWORK) return base;
  const flavor = template.flavor(framework);
  const own = new Map(flavor.files.map((file) => [file.path, file]));
  const kept = base
    .filter((file) => !matchesAny(file.path, flavor.omit))
    .map((file) => own.get(file.path) ?? file);
  const taken = new Set(kept.map((file) => file.path));
  return [...kept, ...flavor.files.filter((file) => !taken.has(file.path))];
}

/**
 * The framework a site was made with, read from its lock. A lock with no `flavor` key is React, as every site made before
 * flavors. A flavor that this package does not ship is an error, and so is a value that is not a name: a command that
 * went on would write the files of another framework into the site. Run it before anything is written.
 */
export function frameworkOfLock(template: TemplateSource, lock: { flavor?: unknown }): string {
  if (lock.flavor === undefined) return DEFAULT_FRAMEWORK;
  if (typeof lock.flavor !== "string" || lock.flavor === "") {
    throw new Error(
      `The lock file of this site has a "flavor" that is not a name (${JSON.stringify(lock.flavor)}). Remove the key for a site made with React. Nothing was changed.`,
    );
  }
  const known = frameworksOf(template);
  if (!known.includes(lock.flavor)) {
    throw new Error(
      `This site was made with the ${lock.flavor} flavor, which this version of docs-sitekit does not ship (it ships: ${known.join(", ")}). Install the version that made the site. Nothing was changed.`,
    );
  }
  return lock.flavor;
}

/** What `componentFiles` needs to know about a framework: its name and the globs of the files of the template it leaves out. */
export interface Framework {
  name: string;
  omit: readonly string[];
}

/** The framework of a name, with what it omits. React omits nothing. */
export function frameworkNamed(template: TemplateSource, name: string): Framework {
  return {
    name,
    omit: name === DEFAULT_FRAMEWORK ? [] : template.flavor(name).omit,
  };
}

/**
 * The files of a component in a framework, or `undefined` when it has no version in it. In React they are the `files`
 * of the entry. In a flavor they are the files of the entry that the flavor does not omit, which are shared (`icon`
 * keeps its `domain/brands/` files, `button` its `button-variants.ts`), and the files of `flavors.<name>`. An entry
 * that has a file the flavor omits and no `flavors.<name>` is React only.
 */
export function componentFiles(entry: ComponentEntry, framework: Framework): string[] | undefined {
  if (framework.name === DEFAULT_FRAMEWORK) return entry.files;
  const own = entry.flavors?.[framework.name]?.files;
  const shared = entry.files.filter((path) => !matchesAny(path, framework.omit));
  if (own === undefined && shared.length < entry.files.length) return undefined;
  return [...new Set([...shared, ...(own ?? [])])];
}

/** The names of the frameworks that have a version of the component: React always, and each flavor that has files for it. */
export function frameworksWith(template: TemplateSource, entry: ComponentEntry): string[] {
  return frameworksOf(template).filter(
    (name) => componentFiles(entry, frameworkNamed(template, name)) !== undefined,
  );
}
