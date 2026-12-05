/**
 * The script of the Preview and Code tabs, and of the switch that shows a preview in the other theme. The server
 * writes both panels one after the other and the bar hidden, so without this script a visitor reads the preview and
 * then the code. Here the bar is shown by a one line script right after each block (so the first paint is final),
 * and this module wires it: the tabs pattern, with `aria-selected`, a roving `tabindex` and the arrow keys, Home and
 * End. It makes no request.
 *
 * The main example of a page also shows the two panels side by side when its box is wide enough (`split.ts` has the
 * width). Then nothing is selected, so the tab list is hidden and the tab roles are taken off: a tab list with both panels
 * shown would be wrong for assistive technology. The script follows the width of the box with a `ResizeObserver`, so a
 * visitor who hides a sidebar, a window that is resized or a tablet that rotates changes the layout, and it keeps the tab
 * that was open and the theme of the preview. The box is measured and not the window, because the room of the box is what
 * the sidebars leave of the page.
 */
import { fitsSplit, layoutFor } from "./split";
import type { Pane } from "./split";

const root = document.documentElement;

/** The theme the page shows now. A page with no attribute yet (a system theme before its script) is read from the media query. */
const pageTheme = (): "dark" | "light" => {
  const value = root.dataset.theme;
  if (value === "dark" || value === "light") return value;
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
};
const otherTheme = () => (pageTheme() === "light" ? "dark" : "light");

for (const block of document.querySelectorAll<HTMLElement>("[data-example]")) {
  const tabs = [...block.querySelectorAll<HTMLButtonElement>("[data-example-tab]")];
  const panels = new Map(
    [...block.querySelectorAll<HTMLElement>("[data-example-panel]")].map((panel) => [
      panel.dataset.examplePanel!,
      panel,
    ]),
  );
  const tablist = block.querySelector<HTMLElement>("[data-example-tablist]")!;
  const stage = block.querySelector<HTMLElement>("[data-example-stage]")!;
  const toggle = block.querySelector<HTMLButtonElement>("[data-example-theme]")!;
  const toggleText = toggle.querySelector<HTMLElement>("[data-example-theme-text]")!;

  // The width of the box from which the side by side layout shows is written on it by the server, and only the main example
  // has it. It is the width of the box, which is the width of the text column, so it changes when a sidebar is hidden.
  const min = Number(block.dataset.exampleSplit ?? 0);
  let split = false;
  /** The tab that is open below the width, kept while the box is side by side so a resize brings the same one back. */
  let selected: Pane = "preview";

  const render = (focus = false) => {
    split = fitsSplit(block.offsetWidth, min);
    const layout = layoutFor(split, selected);
    if (split) block.dataset.split = "";
    else delete block.dataset.split;
    tablist.hidden = !layout.tabs;
    if (layout.tabs) tablist.setAttribute("role", "tablist");
    else tablist.removeAttribute("role");
    for (const tab of tabs) {
      const active = tab.dataset.exampleTab === selected;
      if (layout.tabs) {
        tab.setAttribute("role", "tab");
        tab.setAttribute("aria-selected", String(active));
        tab.tabIndex = active ? 0 : -1;
        if (active && focus) tab.focus();
      } else {
        tab.removeAttribute("role");
        tab.removeAttribute("aria-selected");
        tab.removeAttribute("tabindex");
      }
    }
    for (const [key, panel] of panels) {
      panel.hidden = !layout.shown.includes(key as Pane);
      // Side by side the panels are two labelled groups of one box, not the panels of a tab list.
      panel.setAttribute("role", layout.tabs ? "tabpanel" : "group");
    }
    // The preview panel is a stop of the keyboard with the tabs (the pattern of the tabs asks for it). Side by side it is
    // content, and what scrolls in it is its own.
    if (layout.tabs) panels.get("preview")!.tabIndex = 0;
    else panels.get("preview")!.removeAttribute("tabindex");
    // The switch is about the preview, so it is only there while the preview is.
    toggle.hidden = !layout.themeSwitch;
  };

  const select = (name: string, focus = false) => {
    selected = name as Pane;
    render(focus);
  };

  const syncTheme = () => {
    const pressed = toggle.getAttribute("aria-pressed") === "true";
    // The name is the aria-label. The visible text (from `sm` up) is updated, and the icon follows the theme by CSS.
    const name = `Preview in the ${otherTheme()} theme`;
    toggle.setAttribute("aria-label", name);
    toggleText.textContent = name;
    if (pressed) stage.dataset.previewTheme = otherTheme();
    else delete stage.dataset.previewTheme;
  };

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => select(tab.dataset.exampleTab!));
    tab.addEventListener("keydown", (event) => {
      const last = tabs.length - 1;
      const target =
        event.key === "ArrowRight"
          ? (index + 1) % tabs.length
          : event.key === "ArrowLeft"
            ? (index - 1 + tabs.length) % tabs.length
            : event.key === "Home"
              ? 0
              : event.key === "End"
                ? last
                : -1;
      if (target === -1) return;
      event.preventDefault();
      select(tabs[target]!.dataset.exampleTab!, true);
    });
  });
  toggle.addEventListener("click", () => {
    toggle.setAttribute("aria-pressed", String(toggle.getAttribute("aria-pressed") !== "true"));
    syncTheme();
  });
  window.addEventListener("themechange", syncTheme);
  // The box has the width of its column whatever it shows, so the layout cannot change its own width: no loop.
  if (min > 0)
    new ResizeObserver(() => {
      if (fitsSplit(block.offsetWidth, min) !== split) render();
    }).observe(block);
  render();
  syncTheme();
}
