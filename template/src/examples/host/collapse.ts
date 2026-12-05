/** What the script reads from a code block that has the collapsed state on: three numbers, in pixels. */
export interface CodeMeasure {
  /** The height of all the code, as the browser lays it out. */
  scrollHeight: number;
  /** The height that shows, which is the limit of the style when the block is collapsed, and zero when the panel is hidden. */
  clientHeight: number;
  /** The height of one line of code. */
  lineHeight: number;
}

/** A block collapses only when the button would show at least this many lines, so it never hides one line. */
export const MIN_HIDDEN_LINES = 2;

/**
 * Whether a code block is long enough to collapse. The limit itself is in the style of the block (see
 * `preview-code.css`), so the script measures with the collapsed state on and asks here what the numbers mean. It
 * answers `undefined` when the block is not laid out (a panel that is `hidden` measures zero), so a hidden panel is
 * never taken for a short one, and the script measures again when the panel shows.
 */
export function isLong({
  scrollHeight,
  clientHeight,
  lineHeight,
}: CodeMeasure): boolean | undefined {
  if (!(clientHeight > 0 && scrollHeight > 0 && lineHeight > 0)) return undefined;
  return scrollHeight - clientHeight >= MIN_HIDDEN_LINES * lineHeight;
}
