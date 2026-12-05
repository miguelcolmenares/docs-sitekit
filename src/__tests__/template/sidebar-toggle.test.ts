import {
  attributeOf,
  choiceValue,
  isHidden,
  labelFor,
  menuStartsHidden,
  storageKey,
} from "../../../template/public/docs-page.js";

describe("isHidden", () => {
  it("is true only for the value hidden", () => {
    expect(isHidden("hidden")).toBe(true);
    expect(isHidden(null)).toBe(false);
    expect(isHidden(undefined)).toBe(false);
    expect(isHidden("")).toBe(false);
    expect(isHidden("shown")).toBe(false);
  });
});

describe("attributeOf and storageKey", () => {
  it("names the attribute on <html> and the saved choice of each sidebar", () => {
    expect(attributeOf("menu")).toBe("data-docs-menu");
    expect(attributeOf("toc")).toBe("data-docs-toc");
    expect(storageKey("menu")).toBe("docs-menu");
    expect(storageKey("toc")).toBe("docs-toc");
  });
});

describe("labelFor", () => {
  it("says what a click does from the state the sidebar is in", () => {
    expect(labelFor("menu", true)).toBe("Hide the docs menu");
    expect(labelFor("menu", false)).toBe("Show the docs menu");
    expect(labelFor("toc", true)).toBe("Hide the table of contents");
    expect(labelFor("toc", false)).toBe("Show the table of contents");
  });
});

describe("menuStartsHidden", () => {
  it("follows the default of the collection when the visitor has not chosen", () => {
    expect(menuStartsHidden(null, "hidden")).toBe(true);
    expect(menuStartsHidden(null, "shown")).toBe(false);
    expect(menuStartsHidden(undefined, "hidden")).toBe(true);
  });

  it("reads a missing default as shown, so a site made before the setting does not change", () => {
    expect(menuStartsHidden(null, undefined)).toBe(false);
    expect(menuStartsHidden(null, null)).toBe(false);
    expect(menuStartsHidden(null, "")).toBe(false);
  });

  it("lets the saved choice win over the default, in both directions", () => {
    expect(menuStartsHidden("shown", "hidden")).toBe(false);
    expect(menuStartsHidden("hidden", "shown")).toBe(true);
    expect(menuStartsHidden("hidden", "hidden")).toBe(true);
    expect(menuStartsHidden("shown", "shown")).toBe(false);
  });

  it("ignores a saved value that is neither, and uses the default", () => {
    expect(menuStartsHidden("", "hidden")).toBe(true);
    expect(menuStartsHidden("open", "hidden")).toBe(true);
    expect(menuStartsHidden("open", "shown")).toBe(false);
  });
});

describe("choiceValue", () => {
  it("saves both states, so showing the menu is a choice too", () => {
    expect(choiceValue(true)).toBe("hidden");
    expect(choiceValue(false)).toBe("shown");
  });
});
