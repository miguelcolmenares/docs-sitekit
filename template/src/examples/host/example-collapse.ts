/**
 * The script that collapses a long code panel of an example, with a fade at the bottom and an "Expand code"
 * button. The server writes the whole file and the button `hidden`, so without this script a visitor reads all of
 * the code and sees no button. Here each block is measured, not counted in lines, because a long line wraps on a
 * phone and the height is what the visitor sees. The limit is in the style (`preview-code.css`): the script turns
 * the collapsed state on, reads how much of the code is hidden, and keeps the state only if it is two lines or more.
 * It makes no request.
 *
 * The collapse is visual. The text under the fade is in the page, and a screen reader reads all of it. A browser
 * that scrolls the clipped box to a match of "find in page" expands it, because a part of a block cannot be
 * `hidden="until-found"`.
 */
import { isLong } from "./collapse";

const EXPAND = "Expand code";
const COLLAPSE = "Collapse code";

for (const wrap of document.querySelectorAll<HTMLElement>("[data-example-code]")) {
  const more = wrap.parentElement?.querySelector<HTMLElement>("[data-example-more]");
  const button = more?.querySelector<HTMLButtonElement>("[data-example-expand]");
  const pre = wrap.querySelector<HTMLElement>("pre");
  if (!more || !button || !pre) continue;

  /** True when the visitor opened the block. It survives a measure, so a resize does not close it. */
  let open = false;
  let measuredAt = -1;

  const show = () => {
    const collapsed = wrap.dataset.collapse === "collapsed";
    button.setAttribute("aria-expanded", String(!collapsed));
    button.textContent = collapsed ? EXPAND : COLLAPSE;
  };

  const measure = () => {
    // The state to measure is the collapsed one, whatever the block shows now.
    wrap.dataset.collapse = "collapsed";
    const verdict = isLong({
      scrollHeight: pre.scrollHeight,
      clientHeight: pre.clientHeight,
      lineHeight: parseFloat(getComputedStyle(pre).lineHeight),
    });
    if (verdict === undefined) {
      // Not laid out: the panel is hidden. Leave the block as the server wrote it, and wait for the next resize.
      delete wrap.dataset.collapse;
      measuredAt = -1;
      return;
    }
    if (!verdict) {
      delete wrap.dataset.collapse;
      more.hidden = true;
      return;
    }
    // The fade stops above the scrollbar of a block that scrolls sideways.
    wrap.style.setProperty("--example-code-bar", `${pre.offsetHeight - pre.clientHeight}px`);
    if (open) wrap.dataset.collapse = "expanded";
    more.hidden = false;
    show();
  };

  button.addEventListener("click", () => {
    open = wrap.dataset.collapse === "collapsed";
    wrap.dataset.collapse = open ? "expanded" : "collapsed";
    show();
  });
  // Find in page scrolls a clipped box to its match: show the whole file instead of a block that moved by itself.
  pre.addEventListener("scroll", () => {
    if (wrap.dataset.collapse !== "collapsed" || pre.scrollTop === 0) return;
    open = true;
    wrap.dataset.collapse = "expanded";
    show();
  });

  // The panel of the code starts hidden and measures zero. It is measured when it shows, before the paint, and again
  // when its width changes, because the lines wrap differently.
  new ResizeObserver(() => {
    const width = wrap.getBoundingClientRect().width;
    if (width === measuredAt) return;
    measuredAt = width;
    measure();
  }).observe(wrap);
  void document.fonts?.ready.then(measure);
}
