/**
 * The related components of a component page, derived from `registry.json`. Nobody writes the list: a
 * hand-written one drifts when a `requires` changes. This file is kit documentation, so it is not part of a
 * generated site, and it has no dependency, so a unit test can run it without Astro.
 */

/** The most cards the section shows. */
export const RELATED_CAP = 6;

/** How a related component stands to the one of the page. */
export type Relation =
  /** The component of the page requires it. */
  | "requires"
  /** It requires the component of the page. */
  | "required-by";

/** One related component. */
export interface Related {
  /** The name in `registry.json`, which is also the slug of its page. */
  name: string;
  relation: Relation;
}

/** The part of a registry entry that the relation reads. */
export interface Requiring {
  requires: readonly string[];
}

/**
 * The components related to `name`, in this order: first those it requires, then those that require it, and
 * inside each kind in the order of the registry (not the order of its `requires`). Only entries with a page
 * are kept, so the cards never lead to a page that does not exist. The component itself is never in the list,
 * a name that is in both kinds is there once, as the first, and the list stops at `cap`.
 *
 * @param components - The `components` of `registry.json`, in registry order.
 * @param name - The component of the page.
 * @param pages - The names that have a page.
 * @param cap - The most entries returned.
 * @returns The related entries, or an empty list when there are none.
 */
export function relatedComponents(
  components: Readonly<Record<string, Requiring>>,
  name: string,
  pages: ReadonlySet<string>,
  cap: number = RELATED_CAP,
): Related[] {
  const own = components[name]?.requires ?? [];
  const entries = Object.entries(components).filter(
    ([candidate]) => candidate !== name && pages.has(candidate),
  );
  const requires = entries
    .filter(([candidate]) => own.includes(candidate))
    .map(([candidate]): Related => ({ name: candidate, relation: "requires" }));
  const requiredBy = entries
    .filter(([candidate, entry]) => !own.includes(candidate) && entry.requires.includes(name))
    .map(([candidate]): Related => ({ name: candidate, relation: "required-by" }));
  return [...requires, ...requiredBy].slice(0, Math.max(0, cap));
}
