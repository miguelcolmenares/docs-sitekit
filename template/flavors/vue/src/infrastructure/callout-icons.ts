import { createSSRApp } from "vue";
import type { FunctionalComponent, VNode } from "vue";
import {
  Info,
  Lightbulb,
  MessageSquareWarning,
  OctagonAlert,
  TriangleAlert,
  type LucideIcon,
} from "@lucide/vue";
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

const SKIPPED = new Set(["xmlns", "class", "aria-hidden", "key"]);

const camelCase = (name: string) =>
  name.replace(/-([a-z])/g, (_, char: string) => char.toUpperCase());

/** What a functional component gets besides its props. An icon of lucide reads only the slots. */
const CONTEXT = { slots: {}, attrs: {}, emit: () => undefined };
const call = (component: unknown, props: Record<string, unknown>) =>
  (component as FunctionalComponent)(props, CONTEXT) as VNode;

/**
 * The `svg` that a lucide icon draws, as a tree of virtual nodes. The icons of `@lucide/vue` are functions: the first
 * returns the shared `Icon` component with the data of the icon, and `Icon` returns the `svg`. Both are called here, in the
 * context of an app because `Icon` reads the props that an app may provide, so no renderer is needed and the result is
 * the same at once (the renderer of Vue gives its string as a promise, and the hooks of the code blocks cannot wait).
 */
function iconNode(icon: LucideIcon): VNode {
  return createSSRApp({}).runWithContext(() => {
    let node = call(icon, {});
    while (typeof node.type === "function") node = call(node.type, node.props ?? {});
    return node;
  });
}

/** Turn a node of the `svg` of lucide into a hast element: its attributes in camel case, and its children. */
function toElement(node: VNode): IconElement {
  const properties: Record<string, string> = {};
  for (const [name, value] of Object.entries(node.props ?? {})) {
    if (!SKIPPED.has(name)) properties[camelCase(name)] = String(value);
  }
  const children = Array.isArray(node.children) ? (node.children as VNode[]) : [];
  return {
    type: "element",
    tagName: String(node.type),
    properties,
    children: children.map(toElement),
  };
}

const cache = new WeakMap<LucideIcon, IconElement>();

/**
 * A lucide icon as a hast `svg` element, drawn with `currentColor` so the color around it colors it. The size is 16 px.
 * The element is a copy, so a caller may change it.
 */
export function lucideIconElement(icon: LucideIcon): IconElement {
  let element = cache.get(icon);
  if (!element) {
    const svg = toElement(iconNode(icon));
    if (svg.tagName !== "svg") throw new Error("The callout icon did not render as an svg.");
    svg.properties = { ...svg.properties, width: "16", height: "16" };
    element = svg;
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
