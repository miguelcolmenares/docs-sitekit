import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  FLAVORS,
  flavorHeadings,
  flavorSourcePath,
  flavorView,
} from "../../../template/src/examples/host/flavors";
import { PAGES } from "../../../template/src/examples/catalog";

const TEMPLATE = join(__dirname, "..", "..", "..", "template");
const registry = JSON.parse(readFileSync(join(TEMPLATE, "registry.json"), "utf8")) as {
  components: Record<string, { files: string[]; flavors?: Record<string, { files: string[] }> }>;
};
const vue = FLAVORS.find((flavor) => flavor.name === "vue")!;
const svelte = FLAVORS.find((flavor) => flavor.name === "svelte")!;

describe("what a component page says about a flavor", () => {
  it("shows the .vue files of a component written in Vue as source, and lists all its files", () => {
    const view = flavorView(registry.components["item-card"]!, vue);
    expect(view.kind).toBe("own");
    if (view.kind !== "own") return;
    expect(view.sources).toEqual([
      "src/presentation/components/site/item-card.vue",
      "src/presentation/components/site/card-grid.vue",
    ]);
    expect(view.files).toContain("src/presentation/components/site/item-card.ts");
  });

  it("shows the .svelte files of a component written in Svelte as source, and lists all its files", () => {
    const view = flavorView(registry.components["item-card"]!, svelte);
    expect(view.kind).toBe("own");
    if (view.kind !== "own") return;
    expect(view.sources).toEqual([
      "src/presentation/components/site/item-card.svelte",
      "src/presentation/components/site/card-grid.svelte",
    ]);
    expect(view.files).toContain("src/presentation/components/site/item-card.ts");
  });

  it("says an Astro component with no React file is the same in a site of the flavor", () => {
    for (const flavor of [vue, svelte]) {
      for (const name of ["hero", "cta-band", "catalog-filter"]) {
        expect(flavorView(registry.components[name]!, flavor).kind).toBe("shared");
      }
    }
  });

  it("calls a component with a React file and no version in the flavor absent", () => {
    expect(flavorView(registry.components["badge"]!, vue).kind).toBe("absent");
    expect(flavorView(registry.components["badge"]!, svelte).kind).toBe("absent");
  });

  it("adds an entry of the table of contents for a flavor that the page shows, and none for one it does not", () => {
    const both = [
      { depth: 2, slug: "vue", text: "In Vue" },
      { depth: 2, slug: "svelte", text: "In Svelte" },
    ];
    expect(flavorHeadings(registry.components["callout"]!)).toEqual(both);
    expect(flavorHeadings(registry.components["hero"]!)).toEqual(both);
    expect(flavorHeadings(registry.components["badge"]!)).toEqual([]);
  });

  it("points a source at the folder of its flavor", () => {
    expect(flavorSourcePath(vue, "src/presentation/components/site/tone-badge.vue")).toBe(
      "flavors/vue/src/presentation/components/site/tone-badge.vue",
    );
    expect(flavorSourcePath(svelte, "src/presentation/components/site/tone-badge.svelte")).toBe(
      "flavors/svelte/src/presentation/components/site/tone-badge.svelte",
    );
  });

  it("has no page for a component that is absent from a flavor, and every source of a page exists", () => {
    for (const flavor of FLAVORS) {
      for (const page of PAGES) {
        const view = flavorView(registry.components[page.name]!, flavor);
        expect(view.kind).not.toBe("absent");
        if (view.kind !== "own") continue;
        expect(view.sources.length).toBeGreaterThan(0);
        for (const source of view.sources) {
          expect(() =>
            readFileSync(join(TEMPLATE, flavorSourcePath(flavor, source)), "utf8"),
          ).not.toThrow();
        }
      }
    }
  });

  it("has a table of props in the flavor for every page that shows it as source", () => {
    for (const page of PAGES) {
      const inVue = flavorView(registry.components[page.name]!, vue);
      expect(inVue.kind === "own" ? page.vue !== undefined : true).toBe(true);
      const inSvelte = flavorView(registry.components[page.name]!, svelte);
      expect(inSvelte.kind === "own" ? page.svelte !== undefined : true).toBe(true);
    }
  });

  it("lists every flavor folder of the package, so a flavor cannot ship with no section on the pages", () => {
    const folders = readdirSync(join(TEMPLATE, "flavors")).filter((name) =>
      statSync(join(TEMPLATE, "flavors", name)).isDirectory(),
    );
    expect(FLAVORS.map((flavor) => flavor.name).sort()).toEqual(folders.sort());
  });
});
