import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as svelteCopy from "../../../template/flavors/svelte/src/presentation/command-box/copy";
import * as svelteTabs from "../../../template/flavors/svelte/src/presentation/source-to-html/tabs";
import * as vueCopy from "../../../template/flavors/vue/src/presentation/command-box/copy";
import * as vueTabs from "../../../template/flavors/vue/src/presentation/source-to-html/tabs";
import type { ClipboardLike } from "../../../template/flavors/vue/src/presentation/command-box/copy";
import type {
  PanelLike,
  View,
} from "../../../template/flavors/vue/src/presentation/source-to-html/tabs";

// The two files that the islands of a flavor have their rules in. Each flavor has its own copy, because a flavor installs
// without the files of another, and the same tests run on both. The React islands have the same numbers and keys inline, and
// the tests that read them are here, so a change to one flavor that the other does not follow fails.
const SITE = join(
  __dirname,
  "..",
  "..",
  "..",
  "template",
  "src",
  "presentation",
  "components",
  "site",
);
const reactBox = readFileSync(join(SITE, "command-box.tsx"), "utf8");
const reactTabs = readFileSync(join(SITE, "source-to-html-tabs.tsx"), "utf8");

describe.each([
  ["Vue", vueCopy, vueTabs],
  ["Svelte", svelteCopy, svelteTabs],
] as const)("the rules of the %s islands", (_flavor, copy, tabsRules) => {
  const { COPIED_MS, copyLabel, copyToClipboard } = copy;
  const { VIEWS, isPanelShown, nextView, showPanels } = tabsRules;

  describe("copyToClipboard, the copy of CommandBox", () => {
    const writing = (): ClipboardLike & { written: string[] } => {
      const written: string[] = [];
      return {
        written,
        writeText: async (text) => {
          written.push(text);
        },
      };
    };

    it("writes the text as it is and answers true", async () => {
      const clipboard = writing();
      expect(await copyToClipboard("npx docs-sitekit init", clipboard)).toBe(true);
      expect(clipboard.written).toEqual(["npx docs-sitekit init"]);
    });

    it("answers false, and does not throw, when the browser refuses", async () => {
      const refused: ClipboardLike = {
        writeText: () => Promise.reject(new Error("NotAllowedError")),
      };
      expect(await copyToClipboard("x", refused)).toBe(false);
    });

    it("answers false when the clipboard throws before it returns a promise", async () => {
      const broken: ClipboardLike = {
        writeText: () => {
          throw new TypeError("not a function");
        },
      };
      expect(await copyToClipboard("x", broken)).toBe(false);
    });

    it("answers false when there is no clipboard, as on a page that is not a secure context", async () => {
      // The default is `navigator.clipboard`, and Node has none that this test could use: the parameter is left out.
      expect(await copyToClipboard("x", undefined)).toBe(false);
    });
  });

  describe("copyLabel, the name of the copy button", () => {
    it("is 'Copy command: ' and the command when there is no label", () => {
      expect(copyLabel("npm install")).toBe("Copy command: npm install");
    });

    it("is the label when there is one, and an empty label is kept, as in the React file", () => {
      expect(copyLabel("npm install", "Copy the install command")).toBe("Copy the install command");
      expect(copyLabel("npm install", "")).toBe("");
    });

    it("is built as the React file builds it", () => {
      expect(reactBox).toContain("label ?? `Copy command: ${command}`");
    });
  });

  describe("COPIED_MS, how long the button says Copied", () => {
    it("is the 1800 ms of the React file", () => {
      expect(COPIED_MS).toBe(1800);
      expect(reactBox).toContain("1800");
    });
  });

  describe("nextView, the keys of the tabs", () => {
    const cases: [string, View, View | undefined][] = [
      ["ArrowRight", "preview", "html"],
      ["ArrowRight", "html", "preview"],
      ["ArrowDown", "preview", "html"],
      ["ArrowDown", "html", "preview"],
      ["ArrowLeft", "html", "preview"],
      ["ArrowLeft", "preview", "html"],
      ["ArrowUp", "html", "preview"],
      ["ArrowUp", "preview", "html"],
      ["Home", "html", "preview"],
      ["Home", "preview", "preview"],
      ["End", "preview", "html"],
      ["End", "html", "html"],
      ["Enter", "preview", undefined],
      ["a", "html", undefined],
      ["Tab", "preview", undefined],
      ["toString", "preview", undefined],
    ];

    it.each(cases)("%s from %s goes to %s", (key, from, to) => {
      expect(nextView(key, from)).toBe(to);
    });

    it("answers for every key that the React file handles", () => {
      const handled = [
        ...(/const next = \{([\s\S]*?)\}\[event\.key\]/.exec(reactTabs)?.[1] ?? "").matchAll(
          /^\s+(\w+):/gm,
        ),
      ]
        .map((match) => match[1])
        .sort();
      expect(handled).toEqual(["ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp", "End", "Home"]);
      for (const key of handled) expect(nextView(key!, "preview")).toBeDefined();
    });

    it("has the two views of the React file, with the same ids and labels", () => {
      const react = [...reactTabs.matchAll(/\{ id: "(\w+)", label: "(\w+)" \}/g)].map((match) => ({
        id: match[1],
        label: match[2],
      }));
      expect(VIEWS.map(({ id, label }) => ({ id, label }))).toEqual(react);
    });
  });

  describe("isPanelShown and showPanels, which panels the bar chooses", () => {
    const panel = (kind: string, sample: number) => ({ kind, sample: String(sample) });

    it("shows the source of the chosen sample in either view, and the chosen view of that sample", () => {
      expect(isPanelShown(panel("source", 1), 1, "preview")).toBe(true);
      expect(isPanelShown(panel("source", 1), 1, "html")).toBe(true);
      expect(isPanelShown(panel("preview", 1), 1, "preview")).toBe(true);
      expect(isPanelShown(panel("html", 1), 1, "preview")).toBe(false);
      expect(isPanelShown(panel("html", 1), 1, "html")).toBe(true);
    });

    it("shows nothing of another sample, and nothing for a panel with no sample or no kind", () => {
      expect(isPanelShown(panel("source", 0), 1, "preview")).toBe(false);
      expect(isPanelShown(panel("preview", 2), 1, "preview")).toBe(false);
      expect(isPanelShown({ kind: "source", sample: undefined }, 0, "preview")).toBe(false);
      expect(isPanelShown({ kind: undefined, sample: "0" }, 0, "preview")).toBe(false);
    });

    it("puts `data-active` on the panels that are shown, takes it off the others, and asks for `[data-st-panel]`", () => {
      const element = (kind: string, sample: number, active: boolean) => {
        const attributes = new Set(active ? ["data-active"] : []);
        return {
          dataset: { stPanel: kind, sample: String(sample) },
          setAttribute: (name: string) => void attributes.add(name),
          removeAttribute: (name: string) => void attributes.delete(name),
          attributes,
        };
      };
      const panels = [
        element("source", 0, true),
        element("source", 1, false),
        element("preview", 0, true),
        element("preview", 1, false),
        element("html", 0, false),
        element("html", 1, false),
      ];
      const asked: string[] = [];
      const root = {
        querySelectorAll: (selector: string): Iterable<PanelLike> => {
          asked.push(selector);
          return panels;
        },
      };
      showPanels(root, 1, "html");
      expect(asked).toEqual(["[data-st-panel]"]);
      expect(panels.map((item) => item.attributes.has("data-active"))).toEqual([
        false,
        true,
        false,
        false,
        false,
        true,
      ]);
      showPanels(root, 0, "preview");
      expect(panels.map((item) => item.attributes.has("data-active"))).toEqual([
        true,
        false,
        true,
        false,
        false,
        false,
      ]);
    });
  });
});
