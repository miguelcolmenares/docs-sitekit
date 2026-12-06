import { Info, Lightbulb, MessageSquareWarning, OctagonAlert, TriangleAlert } from "@lucide/icons";
import type { LucideIconData, LucideIconNode } from "@lucide/icons";
import type { CalloutKind } from "@/domain";

/** An element of a hast tree, the HTML tree that remark hands to the renderer. */
export interface IconElement {
  type: "element";
  tagName: string;
  properties: Record<string, string>;
  children: IconElement[];
}

const ICONS = {
  note: Info,
  tip: Lightbulb,
  important: MessageSquareWarning,
  warning: TriangleAlert,
  caution: OctagonAlert,
} as const;

/** What every lucide icon is drawn with, as the components of lucide write it: an outline in `currentColor`. */
const SVG_ATTRIBUTES: Record<string, string> = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: "2",
  strokeLinecap: "round",
  strokeLinejoin: "round",
};

const camelCase = (name: string) =>
  name.replace(/-([a-z])/g, (_, char: string) => char.toUpperCase());

/** A node of the data of an icon as a hast element. The `key` of each node is for the renderers that list them. */
function toElement(node: LucideIconNode): IconElement {
  const [tagName, attributes, children] = node;
  const properties: Record<string, string> = {};
  for (const [name, value] of Object.entries(attributes)) {
    if (name !== "key") properties[camelCase(name)] = String(value);
  }
  return { type: "element", tagName, properties, children: (children ?? []).map(toElement) };
}

const cache = new WeakMap<LucideIconData, IconElement>();

/**
 * A lucide icon as a hast `svg` element, drawn with `currentColor` so the color around it colors it. The size is 16 px.
 * The element is a copy, so a caller may change it. The data comes from `@lucide/icons` and not from the components of
 * `@lucide/svelte`: those are `.svelte` files, which Node cannot load, and this file is read when Astro loads its config.
 */
export function lucideIconElement(icon: LucideIconData): IconElement {
  let element = cache.get(icon);
  if (!element) {
    element = {
      type: "element",
      tagName: "svg",
      properties: { ...SVG_ATTRIBUTES, width: "16", height: "16" },
      children: icon.node.map(toElement),
    };
    cache.set(icon, element);
  }
  return structuredClone(element);
}

/**
 * The icon of a callout kind as a hast `svg` element, drawn with `currentColor` so the tone of the
 * callout colors it. It is decorative: the label next to it carries the meaning.
 */
export function calloutIcon(kind: CalloutKind): IconElement {
  return lucideIconElement(ICONS[kind]);
}
