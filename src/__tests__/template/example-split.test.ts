import { SPLIT_MIN_WIDTH, fitsSplit, layoutFor } from "../../../template/src/examples/host/split";

describe("layoutFor, the rule of what an example box shows", () => {
  it("shows both panels and no tabs when the box is side by side, whichever tab was open", () => {
    for (const selected of ["preview", "code"] as const) {
      expect(layoutFor(true, selected)).toEqual({
        tabs: false,
        shown: ["preview", "code"],
        themeSwitch: true,
      });
    }
  });

  it("shows the tab list and only the panel that is open below the width", () => {
    expect(layoutFor(false, "preview")).toEqual({
      tabs: true,
      shown: ["preview"],
      themeSwitch: true,
    });
    expect(layoutFor(false, "code")).toEqual({ tabs: true, shown: ["code"], themeSwitch: false });
  });

  it("keeps the preview first, the order of the page, in the list of what shows", () => {
    expect(layoutFor(true, "code").shown).toEqual(["preview", "code"]);
  });

  it("never exposes tabs and shows two panels at once, in any state", () => {
    for (const split of [true, false]) {
      for (const selected of ["preview", "code"] as const) {
        const layout = layoutFor(split, selected);
        expect(layout.tabs && layout.shown.length > 1).toBe(false);
        expect(!layout.tabs && layout.shown.length < 2).toBe(false);
      }
    }
  });

  it("has the theme switch whenever the preview shows, and only then", () => {
    for (const split of [true, false]) {
      for (const selected of ["preview", "code"] as const) {
        const layout = layoutFor(split, selected);
        expect(layout.themeSwitch).toBe(layout.shown.includes("preview"));
      }
    }
  });
});

describe("SPLIT_MIN_WIDTH and fitsSplit, the width of the box from which it is side by side", () => {
  it("is 800 px, so each half has 400 px or more", () => {
    expect(SPLIT_MIN_WIDTH).toBe(800);
  });

  it("is under the box with both sidebars shown, and over the box of a window of 1024 px", () => {
    // Measured on the built site: the box is the text column and the right column, 820 px with both sidebars shown from a
    // window of 1120 px, 800 px at 1100 px and 724 px at 1024 px. So the default page splits at desktop widths.
    expect(SPLIT_MIN_WIDTH).toBeLessThanOrEqual(820);
    expect(SPLIT_MIN_WIDTH).toBeGreaterThan(724);
    // The widest preview that splits needs a stage of 376 px (`flow-diagram`), and each half has about 400 px.
    expect(SPLIT_MIN_WIDTH / 2 - 1).toBeGreaterThanOrEqual(376);
  });

  it("splits a box of the width or more, and not one pixel under it", () => {
    expect(fitsSplit(SPLIT_MIN_WIDTH, SPLIT_MIN_WIDTH)).toBe(true);
    expect(fitsSplit(849, SPLIT_MIN_WIDTH)).toBe(true);
    expect(fitsSplit(SPLIT_MIN_WIDTH - 1, SPLIT_MIN_WIDTH)).toBe(false);
    expect(fitsSplit(580, SPLIT_MIN_WIDTH)).toBe(false);
  });

  it("never splits a box that has no width written on it, as a variant", () => {
    expect(fitsSplit(2000, 0)).toBe(false);
  });
});
