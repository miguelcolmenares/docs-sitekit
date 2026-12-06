import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { runCli } from "../../presentation/run-cli";
import { loadSiteConfig } from "../../../template/src/infrastructure";

const ROOT = join(__dirname, "..", "..", "..");
const TEMPLATE = join(ROOT, "template");

const config = loadSiteConfig(TEMPLATE);
const stat = (label: string) => {
  const found = config.stats.find((item) => item.label === label);
  if (!found) throw new Error(`The home page has no stat called "${label}".`);
  return found;
};

/** The commands that `sitekit --help` lists, in the order it lists them. */
function commandsOfHelp(): string[] {
  let out = "";
  runCli(["--help"], {
    out: (text) => (out += text),
    err: () => undefined,
    cwd: ROOT,
    templateRoot: TEMPLATE,
  });
  return [...out.matchAll(/^ {2}sitekit (\w+)/gm)].map((match) => match[1]!);
}

/** The words of a note that lists names: `init, add, list, upgrade and check.` */
const namesOf = (note: string) => note.replace(/\.$/, "").split(/,\s*|\s+and\s+/);

describe("the stats of the home page of this project", () => {
  it("counts the components as the pages of the Components collection, in its groups and in its folder", () => {
    const collection = config.collections.find((entry) => entry.id === "components");
    expect(collection).toBeDefined();
    const inGroups = collection!.groups.flatMap((group) => group.items);
    const inFolder = readdirSync(join(TEMPLATE, collection!.dir)).filter((file) =>
      file.endsWith(".md"),
    );
    expect([...inGroups].sort()).toEqual(inFolder.map((file) => file.replace(/\.md$/, "")).sort());
    expect(stat("Components").value).toBe(String(inGroups.length));
  });

  it("counts the CLI commands as the ones that `sitekit --help` lists, and names the same ones", () => {
    const commands = commandsOfHelp();
    expect(commands.length).toBeGreaterThan(0);
    expect(stat("CLI commands").value).toBe(String(commands.length));
    expect(namesOf(stat("CLI commands").note!).sort()).toEqual([...commands].sort());
  });

  it("lists every command of the help in the switch of the CLI, and no other", () => {
    const source = readFileSync(join(ROOT, "src", "presentation", "run-cli.ts"), "utf8");
    const handled = [...source.matchAll(/^ {6}case "(\w+)":/gm)].map((match) => match[1]!);
    expect([...handled].sort()).toEqual([...commandsOfHelp()].sort());
  });

  it("gives 100 for Lighthouse on mobile, and the measurement is on the performance page", () => {
    expect(stat("Lighthouse on mobile").value).toBe("100");
    const page = readFileSync(join(ROOT, "docs", "performance.md"), "utf8");
    expect(page).toContain("Performance, Accessibility, Best Practices and SEO");
    expect(page).toContain("100, in 15 of 15 runs");
    expect(page).toContain("Lighthouse 12.6.1, mobile preset, simulated throttling");
    expect(page).toContain("15 of 15 runs");
    expect(page).toContain("2026-11-06");
    for (const site of ["docs-sitekit", "jsdoc-to-tsdoc", "recaptcha-next", "css-js-minifier"])
      expect(page).toContain(`\`${site}\``);
    expect(page).toContain("`whatsapp-widget`");
  });

  it("keeps the license and the count within the limits of a stat row", () => {
    expect(stat("License").value).toBe("MIT");
    expect(config.stats).toHaveLength(4);
  });
});
