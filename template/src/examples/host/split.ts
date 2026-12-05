/** The two panels of an example box. */
export type Pane = "preview" | "code";

/**
 * The width of the box of the main example, in pixels, from which it shows the preview and the code side by side: 800 px,
 * so each half is 400 px or a little less (the border of the code column takes one). The box takes the room of the text
 * column and of the right column of the page, "On this page" starts under it, and the docs menu stays beside the title. It is
 * 820 px with both sidebars shown (580 of text, a gap of 40 and 200 of the right column), from a window of 1120 px, and 800 px
 * at 1100 px, so the page splits at desktop widths with no change of the sidebars. Under 1100 px it is 724 px at 1024 px, and
 * the tabs stay. Hiding "On this page" leaves it at 820 px, and hiding the docs menu makes it 900 to 996 px at 1024 px and
 * more. It is the width of the box that decides, not the one of the window, because the sidebars decide how much room the
 * page has. It was measured, not guessed. A line of code has 67 px of padding with the room of the copy button, so a half of
 * 400 px shows 40 characters before the code scrolls, and the widest preview that splits needs 376 px (`flow-diagram`).
 * The six examples that need more (`hero`, `site-footer`, `item-card`, `command-table`, `stat-row` and `catalog-filter`)
 * keep their tabs, see `tabsOnly` in `catalog.ts`.
 * It is written on the block (`data-example-split`), so the script after the block and the script of the page read the same
 * number.
 */
export const SPLIT_MIN_WIDTH = 800;

/** True when a box this wide (in pixels) shows its two panels side by side. A `min` of 0 is a box with no such layout. */
export function fitsSplit(width: number, min: number): boolean {
  return min > 0 && width >= min;
}

/** What a box shows: the tab bar and its roles, the panels, and the switch of the preview theme. */
export interface BoxLayout {
  /** True when the tab list is shown, and the tabs and panels carry their tab roles. */
  tabs: boolean;
  /** The panels that are visible. */
  shown: readonly Pane[];
  /** True when the theme switch of the preview is shown: it is about the preview, so only while the preview is. */
  themeSwitch: boolean;
}

/**
 * What a box shows. Side by side both panels are visible, so there is nothing to choose and a tab list would be wrong
 * for assistive technology: no tabs and no tab roles. With tabs, one panel shows, the one that was selected. The
 * selected tab is the state to keep across a resize, so the caller passes it in whatever the layout is.
 */
export function layoutFor(split: boolean, selected: Pane): BoxLayout {
  if (split) return { tabs: false, shown: ["preview", "code"], themeSwitch: true };
  return { tabs: true, shown: [selected], themeSwitch: selected === "preview" };
}
