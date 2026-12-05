import { matchesAny } from "../../template/src/domain";
import type { TemplateFile, TemplateSource } from "./ports";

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

/** Stop a command that does not know flavors yet from touching a site that has one. `sitekit add` and `upgrade` follow it in #140. */
export function assertReactSite(lock: { flavor?: unknown }, command: string): void {
  if (typeof lock.flavor === "string" && lock.flavor !== "") {
    throw new Error(
      `This site was made with the ${lock.flavor} flavor, and \`sitekit ${command}\` does not follow a flavor yet, so it would put React files in it. Nothing was changed.`,
    );
  }
}
