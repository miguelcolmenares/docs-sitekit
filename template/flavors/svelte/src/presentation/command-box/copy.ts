// The rules of `CommandBox` that do not need a framework: how long "Copied" stays, the name of the button, and the copy
// itself. `command-box.tsx` has the same numbers inline, and a test reads that file for them, so the two cannot drift.

/** How long the button says "Copied" after a copy, in milliseconds. A second copy starts the time again. */
export const COPIED_MS = 1800;

/**
 * The accessible name of the copy button: `label` when it is given, otherwise "Copy command: " and the command. An empty
 * `label` is a label, so it is kept.
 */
export function copyLabel(command: string, label?: string): string {
  return label ?? `Copy command: ${command}`;
}

/** The part of the clipboard that a copy uses. The browser's `navigator.clipboard` is one. */
export interface ClipboardLike {
  writeText(text: string): Promise<void>;
}

/**
 * Write `text` to the clipboard. It answers `true` when the text was written, and `false` when it was not: there is no
 * clipboard (a page that is not a secure context has none) or the browser refused. It never throws, because a refused
 * copy is not an error to show: the command stays on the page and can be selected.
 */
export async function copyToClipboard(
  text: string,
  clipboard: ClipboardLike | undefined = globalThis.navigator?.clipboard,
): Promise<boolean> {
  try {
    if (!clipboard) return false;
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
