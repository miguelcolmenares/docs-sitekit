// The rules of `SourceToHtmlTabs` that do not need a framework: the two views, the keys of the tabs, and which panels
// are shown. `source-to-html-tabs.tsx` has the same views and keys inline, and a test reads that file for them.

/** The two views of a sample: the page it builds, and the HTML it writes. */
export const VIEWS = [
  { id: "preview", label: "Preview" },
  { id: "html", label: "HTML" },
] as const;

/** The id of a view. */
export type View = (typeof VIEWS)[number]["id"];

/**
 * The view that a key moves to from the `current` one, or `undefined` for a key that does nothing. Arrow right and down
 * go to the next tab, arrow left and up to the previous one, and both wrap around. Home goes to the first and End to the last.
 */
export function nextView(key: string, current: View): View | undefined {
  const index = VIEWS.findIndex((item) => item.id === current);
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
      return VIEWS[(index + 1) % VIEWS.length]!.id;
    case "ArrowLeft":
    case "ArrowUp":
      return VIEWS[(index + VIEWS.length - 1) % VIEWS.length]!.id;
    case "Home":
      return VIEWS[0]!.id;
    case "End":
      return VIEWS[VIEWS.length - 1]!.id;
    default:
      return undefined;
  }
}

/** Whether a panel is shown: it is of the chosen sample, and it is the source or the chosen view. */
export function isPanelShown(
  panel: { kind: string | undefined; sample: string | undefined },
  sample: number,
  view: View,
): boolean {
  return panel.sample === String(sample) && (panel.kind === "source" || panel.kind === view);
}

/** The part of a panel that `showPanels` uses: an element of the page. */
export interface PanelLike {
  dataset: { stPanel?: string; sample?: string };
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
}

/** The part of the root of a `SourceToHtml` that `showPanels` uses. */
export interface PanelRoot {
  querySelectorAll(selector: string): Iterable<PanelLike>;
}

/** Mark the panels of the chosen sample and view with `data-active`, and take the mark off all the others. */
export function showPanels(root: PanelRoot, sample: number, view: View): void {
  for (const panel of root.querySelectorAll("[data-st-panel]")) {
    const shown = isPanelShown(
      { kind: panel.dataset.stPanel, sample: panel.dataset.sample },
      sample,
      view,
    );
    if (shown) panel.setAttribute("data-active", "");
    else panel.removeAttribute("data-active");
  }
}
