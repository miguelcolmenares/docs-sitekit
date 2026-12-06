#!/usr/bin/env node
// Pack-and-install check. It builds the package, packs the tarball, installs it in a throwaway
// folder, runs `sitekit init` in a throwaway repository, installs and builds the generated site,
// and asserts on the result. A problem only a consumer would see (a file missing from the tarball,
// a wrong path, server code in the browser bundle) fails here, before publish.

import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { basename, join, relative, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { applyFlavorOverReact, flavorNames } from "./flavors.mjs";
import {
  COMBINATIONS,
  OWN_SITE_RECIPES,
  applyCombination,
  applyRecipe,
  declaredPackages,
  independenceProblems,
  installPackages,
  manifestVerdict,
  sharedSiteRecipes,
} from "./recipes.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const WORK = join(ROOT, "e2e", ".build");
const TOOLS = join(WORK, "tools");
const REPO = join(WORK, "repo");
const SITE = join(REPO, "site");

const PACKAGE = "docs-sitekit";
const failures = [];
let passed = 0;

// Run one check and report it. Returns whether it passed, so a step that needs the one before it can skip itself
// without hiding the other flavors: each flavor is its own list of checks.
function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ok    ${name}`);
    return true;
  } catch (error) {
    failures.push(name);
    console.log(`  FAIL  ${name}\n        ${String(error.message).split("\n").join("\n        ")}`);
    return false;
  }
}

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

function run(command, args, options = {}) {
  try {
    return execFileSync(command, args, { encoding: "utf8", stdio: "pipe", ...options });
  } catch (error) {
    const stderr = String(error.stderr ?? "").trim();
    const stdout = String(error.stdout ?? "").trim();
    const wrapped = new Error(
      `${command} ${args.join(" ")} exited with ${error.status}\n${stderr || stdout}`,
    );
    wrapped.status = error.status;
    wrapped.stdout = stdout;
    wrapped.stderr = stderr;
    throw wrapped;
  }
}

/** Run git in a folder with a fixed identity. A date makes the commit as old as that date. */
const gitIn = (cwd, args, date) =>
  run(
    "git",
    [
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.com",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    {
      cwd,
      env: { ...process.env, ...(date ? { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : {}) },
    },
  );

const runLoud = (command, args, options = {}) =>
  execFileSync(command, args, { stdio: "inherit", ...options });

function listFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? listFiles(join(dir, entry.name)) : [join(dir, entry.name)],
  );
}

// Line of the first line of a file that holds `needle`, starting at 1.
function lineOf(path, needle) {
  const index = readFileSync(path, "utf8")
    .split("\n")
    .findIndex((line) => line.includes(needle));
  assert(index !== -1, `${path} has no line with ${needle}`);
  return index + 1;
}

// Run a command and keep both streams, because the findings go to stderr and a failure must not throw.
function capture(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: "utf8", ...options });
  return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

function write(path, content) {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, content);
}

// Credential-shaped text is built at run time, so no literal here looks like a leak.
const FAKE_AWS_KEY = ["AKIA", "IOSFODNN7EXAMPLE"].join("");

console.log("1/6 Build and pack");
rmSync(WORK, { recursive: true, force: true });
mkdirSync(TOOLS, { recursive: true });
runLoud("npm", ["run", "build"], { cwd: ROOT });
const packOutput = JSON.parse(
  run("npm", ["pack", "--json", "--pack-destination", WORK], { cwd: ROOT }),
);
const packed = Array.isArray(packOutput) ? packOutput[0] : Object.values(packOutput)[0];
assert(packed?.filename, "npm pack returned no tarball");
const tarball = join(WORK, packed.filename);
const packedPaths = packed.files.map((file) => file.path);

check("tarball has the CLI, the template, the registry and the workflow", () => {
  for (const required of [
    "dist/cli.js",
    "dist/index.js",
    "template/package.json",
    "template/package-lock.json",
    "template/registry.json",
    "template/design/tokens.json",
    "template/astro.config.ts",
    "template/_github/workflows/docs.yml",
    "template/src/domain/config.ts",
    "template/src/domain/code-blocks.ts",
    "template/src/infrastructure/code-blocks.ts",
    "template/src/domain/social-image.ts",
    "template/src/presentation/code/copy-code.ts",
    "template/src/styles/code.css",
    "template/scripts/build-tokens.mjs",
    "template/src/presentation/components/site/hero.astro",
    "LICENSE",
    "THIRD_PARTY_NOTICES.md",
  ]) {
    assert(packedPaths.includes(required), `missing ${required}`);
  }
});
check("tarball has no example and no layout that only the project site uses", () => {
  const bad = packedPaths.filter((path) =>
    /^template\/src\/(examples|presentation\/layouts\/collections)(\/|$)/.test(path),
  );
  assert(bad.length === 0, `unexpected files: ${bad.slice(0, 5).join(", ")}`);
  assert(packedPaths.includes("template/registry.json"), "the registry is missing");
});
check("tarball carries the Vue flavor: its manifest and lock, its config and its files", () => {
  for (const required of [
    "template/flavors/vue/flavor.json",
    "template/flavors/vue/package.json",
    "template/flavors/vue/package-lock.json",
    "template/flavors/vue/tsconfig.json",
    "template/flavors/vue/astro.config.ts",
    "template/flavors/vue/src/infrastructure/callout-icons.ts",
    "template/flavors/vue/src/presentation/layouts/doc-page.astro",
    "template/flavors/vue/src/presentation/components/site/tone-badge.vue",
    "template/flavors/vue/src/presentation/components/site/tone-badge.ts",
    "template/flavors/vue/src/presentation/components/site/site-footer.vue",
    "template/flavors/vue/src/presentation/components/ui/button.vue",
    "template/flavors/vue/src/presentation/components/ui/breadcrumb-list.vue",
  ]) {
    assert(packedPaths.includes(required), `missing ${required}`);
  }
});
check(
  "tarball carries the Svelte flavor: its files, its config and the name of its packages",
  () => {
    for (const required of [
      "template/flavors/svelte/flavor.json",
      "template/flavors/svelte/astro.config.ts",
      "template/flavors/svelte/src/presentation/components/site/tone-badge.svelte",
      "template/flavors/svelte/src/presentation/components/site/tone-badge.ts",
      "template/flavors/svelte/src/presentation/components/site/command-box.svelte",
      "template/flavors/svelte/src/presentation/components/site/source-to-html-tabs.svelte",
      "template/flavors/svelte/src/presentation/command-box/copy.ts",
      "template/flavors/svelte/src/presentation/source-to-html/tabs.ts",
      ...[
        "icon",
        "section-header",
        "stat-row",
        "page-info",
        "flow-diagram",
        "command-table",
        "reference-table",
      ].flatMap((name) => [
        `template/flavors/svelte/src/presentation/components/site/${name}.svelte`,
        `template/flavors/svelte/src/presentation/components/site/${name}.ts`,
      ]),
      "template/flavors/svelte/src/presentation/components/site/site-footer.svelte",
      "template/flavors/svelte/src/presentation/components/site/card-grid.svelte",
      "template/flavors/svelte/src/presentation/components/ui/button.svelte",
      "template/flavors/svelte/src/presentation/components/ui/breadcrumb-list.svelte",
    ]) {
      assert(packedPaths.includes(required), `missing ${required}`);
    }
  },
);
check("tarball has no node_modules, build output, dev config or tests", () => {
  const bad = packedPaths.filter((path) =>
    /node_modules|template\/dist\/|template\/\.astro\/|template\/sitekit\.config\.json|__tests__|\.env/.test(
      path,
    ),
  );
  assert(bad.length === 0, `unexpected files: ${bad.slice(0, 5).join(", ")}`);
});
check(
  "every package in every lockfile, the flavors' included, comes from the public npm registry",
  () => {
    for (const lockfile of [
      join(ROOT, "package-lock.json"),
      join(ROOT, "template", "package-lock.json"),
      ...flavorNames().map((name) => join(ROOT, "template", "flavors", name, "package-lock.json")),
    ]) {
      const { packages } = JSON.parse(readFileSync(lockfile, "utf8"));
      const elsewhere = Object.entries(packages)
        .filter(
          ([name, entry]) =>
            name !== "" &&
            entry.resolved &&
            !entry.resolved.startsWith("https://registry.npmjs.org/"),
        )
        .map(([name, entry]) => `${name} -> ${entry.resolved}`);
      assert(elsewhere.length === 0, `${lockfile}: ${elsewhere.slice(0, 3).join(", ")}`);
    }
  },
);

console.log("2/6 Install the tarball and run the CLI");
write(join(TOOLS, "package.json"), JSON.stringify({ name: "tools", private: true }));
runLoud("npm", ["install", "--no-audit", "--no-fund", tarball], { cwd: TOOLS });
const CLI = join(TOOLS, "node_modules", ...PACKAGE.split("/"), "dist", "cli.js");
const sitekit = (args, options = {}) => run("node", [CLI, ...args], { cwd: REPO, ...options });

check("the installed CLI answers --version and --help", () => {
  assert(/^\d+\.\d+\.\d+/.test(run("node", [CLI, "--version"]).trim()), "no version printed");
  assert(run("node", [CLI, "--help"]).includes("sitekit init"), "help is missing");
});

// A repository like a real one: its own package.json, a src/ folder, docs, examples, a changelog.
mkdirSync(join(REPO, ".git"), { recursive: true });
run("git", ["init", "-q", "-b", "main"], { cwd: REPO });
run("git", ["remote", "add", "origin", "https://github.com/demo/widget.git"], { cwd: REPO });
write(
  join(REPO, "package.json"),
  JSON.stringify(
    {
      name: "@demo/widget",
      version: "1.2.3",
      description: "A widget that does widget things.",
      license: "MIT",
    },
    null,
    2,
  ),
);
write(join(REPO, "src", "index.ts"), "export const widget = 1;\n");
write(join(REPO, "README.md"), "# Widget\n\nA widget that does widget things.\n");
write(join(REPO, "LICENSE"), "MIT License\n");
write(
  join(REPO, "docs", "getting-started.md"),
  [
    "---",
    "order: 1",
    "tags: [Setup, Guide]",
    "---",
    "",
    "# Getting started",
    "",
    "Install the widget and use it.",
    "",
    "```bash",
    "# install it",
    "npm install @demo/widget",
    "```",
    "",
    "## Next steps",
    "",
    "Read [the guide](./guide.md#advanced), the [license](../LICENSE) or the [missing page](./nope.md).",
    "",
    "Code stays as written: `[guide](./guide.md)`.",
    "",
    "A long token that has no spaces and must wrap instead of widening the page: `averyveryveryveryveryveryveryveryveryveryveryveryveryveryveryveryverylongidentifier_with_underscores_and_more`.",
    "",
    "```ts",
    "export const configuration = { endpoint: 'https://example.com/a/very/long/path/that/keeps/going/and/going/and/going', retries: 3, timeoutMilliseconds: 15000 };",
    "```",
    "",
    "| Option | Type | Default | Description | Since | Notes |",
    "| --- | --- | --- | --- | --- | --- |",
    "| `timeoutMilliseconds` | number | 15000 | How long to wait before giving up on a request to the server | 1.0.0 | Applies to every request |",
    "| `retries` | number | 3 | How many times to try again when a request fails with a network error | 1.1.0 | Uses exponential backoff |",
    "",
  ].join("\n"),
);
write(
  join(REPO, "docs", "guide.md"),
  '---\ntags: [guide, Reference, "A tag of many words that has to wrap inside its button", Averyveryveryveryveryveryveryveryveryveryverylongtagwithnospaces]\n---\n\n# Guide\n\nThe longer guide.\n\n## Advanced\n\nAdvanced use.\n',
);
write(
  join(REPO, "docs", "callouts.md"),
  [
    "---",
    "tags: [Reference, Markdown]",
    "---",
    "",
    "# Callouts",
    "",
    "Notes written in markdown.",
    "",
    "> [!NOTE]",
    "> A note with a [link to the guide](./guide.md) and `inline code`.",
    "",
    "> [!TIP]",
    "> A tip with a list:",
    ">",
    "> - first item",
    "> - second item",
    "",
    "> [!IMPORTANT]",
    "> Something important.",
    "",
    "> [!WARNING]",
    "> A warning with code:",
    ">",
    "> ```ts",
    "> export const longLine = { endpoint: 'https://example.com/a/very/long/path/that/keeps/going/and/going/and/going/until/it/is/wider/than/a/phone', retries: 3 };",
    "> ```",
    "",
    "> [!CAUTION]",
    "> Something that can cause harm.",
    "",
    "- A list item with a callout:",
    "  > [!NOTE]",
    "  > Inside the list.",
    "",
    "> A plain quote, not a callout.",
    "",
    "> [!NOTES]",
    "> An unknown marker stays a quote.",
    "",
    "A marker in code stays as written:",
    "",
    "```markdown",
    "> [!NOTE]",
    "> In a code block.",
    "```",
    "",
    "And in a code span: `> [!TIP]`.",
    "",
  ].join("\n"),
);
write(
  join(REPO, "docs", "tutorials", "code-blocks.md"),
  [
    "# Code blocks",
    "",
    "A title, highlighted lines, diff lines and a copy button.",
    "",
    "```ts",
    "const plain = 1;",
    "",
    'const text = "<b>&amp;</b>";',
    "```",
    "",
    '```ts title="src/config.ts"',
    "export const config = {",
    "  retries: 3,",
    "};",
    "```",
    "",
    "```ts {2,4-5}",
    "const first = 1;",
    "const second = 2;",
    "const third = 3;",
    "const fourth = 4;",
    "const fifth = 5;",
    "```",
    "",
    "```ts",
    "const kept = 1;",
    "const removed = 2; // [!code --]",
    "const added = 3; // [!code ++]",
    "```",
    "",
    "```diff",
    "--- a/src/config.ts",
    "+++ b/src/config.ts",
    "@@ -1,3 +1,3 @@",
    " export const config = {",
    "-  retries: 3,",
    "+  retries: 5,",
    " };",
    "```",
    "",
    '```ts title="src/endpoints.ts" {2}',
    "export const endpoints = {",
    "  documentation: 'https://example.com/a/very/long/path/to/the/documentation/that/keeps/going/and/going/and/going/until/it/is/wider/than/a/phone',",
    "};",
    "```",
    "",
    '```ts title="src/all.ts" {1,2}',
    "const highlighted = 1;",
    "const both = 2; // [!code ++]",
    "```",
    "",
  ].join("\n"),
);
write(join(REPO, "docs", "internal", "plan.md"), "# Plan\n\nNot for the site.\n");
write(
  join(REPO, "docs", "README.md"),
  "---\ntags: Setup\n---\n\n# Widget documentation\n\nStart with the getting started guide.\n",
);
write(
  join(REPO, "docs", "tutorials", "first-steps.md"),
  "# First steps\n\nA tutorial in its own collection.\n",
);
// Variables and snippets: `{{ version }}` comes from package.json, `{{ package }}` from `vars` in the config.
write(
  join(REPO, "snippets", "requirements.md"),
  "{{ package }} {{ version }} needs Node 22 or newer.\n",
);
write(join(REPO, "snippets", "steps.md"), "1. Install the package.\n2. Run the build.\n");
write(
  join(REPO, "docs", "tutorials", "reusable-content.md"),
  [
    "# Using {{ package }} {{ version }}",
    "",
    "<!-- include: requirements.md -->",
    "",
    "## Install {{ package }}",
    "",
    "- Do these steps:",
    "  <!-- include: steps.md -->",
    "",
    "Read [the {{ package }} guide](../guide.md) next. The source writes the version as `{{ version }}`.",
    "",
    "```md",
    "Version {{ version }}",
    "<!-- include: requirements.md -->",
    "```",
    "",
  ].join("\n"),
);
write(join(REPO, "examples", "basic", "README.md"), "# Basic example\n\nThe smallest example.\n");
// A detail page: a card of metadata, links and tags beside the text. The checksum and one tag are long on
// purpose, because they must wrap. One link points at a file that does not exist: it is left out, and `check`
// warns about it. A key the card does not read is added by a check of its own, because it is an error.
write(
  join(REPO, "examples", "detail-card", "README.md"),
  [
    "---",
    "meta:",
    "  - label: Version",
    '    value: "1.2.0"',
    "  - label: License",
    "    value: MIT",
    "  - label: Runtime",
    "    value: Node 22 or newer",
    "  - label: Checksum",
    "    value: 9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
    "  - label: Download",
    "    value: https://example.com/a/very/long/path/that/keeps/going/and/going/and/going/widget-1.2.0.tgz",
    "links:",
    "  - label: Repository",
    "    href: https://github.com/demo/widget",
    "  - label: Guide",
    "    href: ../../docs/guide.md",
    "  - label: License file",
    "    href: ../../LICENSE",
    "  - label: Missing page",
    "    href: ./nope.md",
    "tags: [Plugin, Forms, Averyveryveryveryveryveryveryveryveryveryverylongtagwithnospaces]",
    "---",
    "",
    "# A widget with a side card",
    "",
    "The text of the page, with the card beside it.",
    "",
    "## Section",
    "",
    // Enough text to be much taller than the card, so a sticky card can be told from one that scrolls away.
    ...Array.from({ length: 14 }, (_, index) => [
      `Paragraph ${index + 1}. ${"Text that fills the page. ".repeat(16)}`,
      "",
    ]).flat(),
  ].join("\n"),
);
write(
  join(REPO, "CHANGELOG.md"),
  "# Changelog\n\n## [1.2.3] - 2026-10-28\n\n### Added\n\n- Everything.\n",
);

check("init writes the site, the config, the lock and the workflow", () => {
  sitekit(["init"]);
  for (const path of [
    "site/sitekit.config.json",
    "site/.sitekit.json",
    "site/package.json",
    "site/package-lock.json",
    "site/astro.config.ts",
    ".github/workflows/docs.yml",
  ]) {
    assert(existsSync(join(REPO, path)), `missing ${path}`);
  }
});
check(
  "init wrote nothing outside site/ and .github/, and left the repository's own src/ alone",
  () => {
    assert(
      readFileSync(join(REPO, "src", "index.ts"), "utf8") === "export const widget = 1;\n",
      "src/index.ts changed",
    );
    assert(!existsSync(join(REPO, "src", "domain")), "wrote into the repository's src/");
  },
);
check("the config comes from the repository", () => {
  const { site } = JSON.parse(readFileSync(join(SITE, "sitekit.config.json"), "utf8"));
  assert(
    site.name === "widget" && site.base === "/widget/" && site.url === "https://demo.github.io",
    `got ${JSON.stringify(site)}`,
  );
  assert(
    site.installCommand === "npm install @demo/widget",
    `install command: ${site.installCommand}`,
  );
});
check("a new site has the edit link on the branch of the repository, and the dates on", () => {
  const { editLink, lastUpdated } = JSON.parse(
    readFileSync(join(SITE, "sitekit.config.json"), "utf8"),
  );
  assert(
    editLink?.enabled === true && editLink.branch === "main",
    `editLink: ${JSON.stringify(editLink)}`,
  );
  assert(lastUpdated?.enabled === true, `lastUpdated: ${JSON.stringify(lastUpdated)}`);
});
check("init found docs, tutorials (inside docs/) and examples, each as its own collection", () => {
  const { collections } = JSON.parse(readFileSync(join(SITE, "sitekit.config.json"), "utf8"));
  assert(
    JSON.stringify(collections.map((c) => [c.id, c.dir])) ===
      JSON.stringify([
        ["docs", "../docs"],
        ["tutorials", "../docs/tutorials"],
        ["examples", "../examples"],
      ]),
    `got ${JSON.stringify(collections)}`,
  );
});
check(
  "the generated workflow calls the docs-sitekit action at the version that wrote it, and rebuilds on a release",
  () => {
    const { version } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
    const workflow = readFileSync(join(REPO, ".github", "workflows", "docs.yml"), "utf8");
    assert(
      workflow.includes(`miguelcolmenares/docs-sitekit@v${version}`),
      "the action is not pinned to this version",
    );
    assert(
      new RegExp(`version: ${version.replaceAll(".", "\\.")}`).test(workflow),
      "the CLI version is not pinned",
    );
    assert(
      /release:\s*\n\s*types: \[published\]/.test(workflow),
      "a release does not trigger a rebuild",
    );
    assert(!workflow.includes("__SITEKIT_VERSION__"), "the version placeholder was left in");
    assert(/fetch-depth: 0/.test(workflow), "the checkout is shallow, so no page has its own date");
    assert(!workflow.includes("configure-pages"), "it uses configure-pages");
  },
);
/** package.json and the lock file of a site, the two as text and as data, and whether it has an .npmrc. */
const readManifests = (siteFolder) => {
  const packageJson = readFileSync(join(siteFolder, "package.json"), "utf8");
  const lock = readFileSync(join(siteFolder, "package-lock.json"), "utf8");
  return {
    packageJson: JSON.parse(packageJson),
    lock: JSON.parse(lock),
    text: { packageJson, lock, hasNpmrc: existsSync(join(siteFolder, ".npmrc")) },
  };
};
check("the generated site depends on no sitekit package and on no private registry", () => {
  const problems = independenceProblems(readManifests(SITE).text);
  assert(problems.length === 0, problems.join("; "));
});
check(
  "init copies no flavor: a site without one has no flavors folder, no Vue file and no Svelte file",
  () => {
    assert(!existsSync(join(SITE, "flavors")), "the site has a flavors folder");
    const files = listFiles(SITE).filter(
      (file) => !file.includes("node_modules") && /\.(vue|svelte)$/.test(file),
    );
    assert(files.length === 0, `Vue or Svelte files in a site with no flavor: ${files.join(", ")}`);
    assert(
      !/"vue"|@astrojs\/vue|"svelte"|@astrojs\/svelte/.test(
        readFileSync(join(SITE, "package.json"), "utf8"),
      ),
      "Vue or Svelte in the manifest",
    );
  },
);
check("init refuses a folder that already has files", () => {
  let message = "";
  try {
    sitekit(["init"]);
  } catch (error) {
    message = error.stderr;
  }
  assert(/already has files/.test(message), `got: ${message}`);
});

// A repository whose default branch is not main: the deploy workflow and the edit link must name that branch,
// or the workflow never runs on a push and the link opens a file that does not exist on main.
const MASTER_REPO = join(WORK, "master-repo");
write(
  join(MASTER_REPO, "package.json"),
  JSON.stringify({ name: "@demo/widget", version: "1.2.3", description: "A widget." }),
);
run("git", ["init", "-q", "-b", "master"], { cwd: MASTER_REPO });
run("git", ["remote", "add", "origin", "https://github.com/demo/widget.git"], { cwd: MASTER_REPO });
check("init in a repository on master writes master into the workflow and the edit link", () => {
  run("node", [CLI, "init"], { cwd: MASTER_REPO });
  const workflow = readFileSync(join(MASTER_REPO, ".github", "workflows", "docs.yml"), "utf8");
  assert(/^\s+branches: \[master\]$/m.test(workflow), "the workflow does not name master");
  assert(!workflow.includes("__SITEKIT_BRANCH__"), "the branch placeholder was left in");
  const { editLink } = JSON.parse(
    readFileSync(join(MASTER_REPO, "site", "sitekit.config.json"), "utf8"),
  );
  assert(editLink?.branch === "master", `editLink: ${JSON.stringify(editLink)}`);
});

console.log("3/6 Check before the site is built");
check("check fails while the repository visibility is unknown, instead of guessing", () => {
  let message = "";
  try {
    sitekit(["check"]);
  } catch (error) {
    message = error.stderr;
  }
  assert(/Cannot tell whether the repository is private/.test(message), `got: ${message}`);
});
const configPath = join(SITE, "sitekit.config.json");
const config = JSON.parse(readFileSync(configPath, "utf8"));
config.deploy.repositoryVisibility = "public";
config.anonymize.excludePaths = ["docs/internal/**"];
// The generated site writes llms.txt and a Markdown copy of each page, so the check and the e2e spec cover them.
config.llms = { enabled: true, optional: ["examples"], markdownPages: true };
// The home page shows a stat row, so the e2e measures it. One value is long on purpose: it must wrap.
config.stats = [
  { value: "1.2k", label: "Downloads", note: "Last 30 days" },
  { value: "v1.2.3", label: "Version" },
  { value: "22.23.4+", label: "Node", note: "To build the site" },
  { value: "9".repeat(48), label: "A very long value", note: "It wraps inside its card" },
];
// Two brand logos on the home page: one that ships with the kit and one from the site's own brands folder.
config.features = [
  ...(config.features ?? []),
  { icon: "brand:github", eyebrow: "Source", title: "On GitHub", text: "The code is public." },
  { icon: "brand:custom/mark", eyebrow: "Mark", title: "Our own mark", text: "From brands/." },
];
write(
  join(SITE, "brands", "mark.svg"),
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>\n',
);
// The reusable content page uses this variable. `version` is not set: it is read from package.json.
config.vars = { package: "@demo/widget" };
config.collections[0].groups = [
  { name: "Start", tone: "brand", items: ["overview", "getting-started"] },
  { name: "Use", tone: "success", items: ["guide", "callouts"] },
];
writeFileSync(configPath, JSON.stringify(config, null, 2));
check("check fails on a page that no group lists, and says how to fix it", () => {
  const extra = join(REPO, "docs", "extra.md");
  writeFileSync(extra, "# Extra\n\nA page nobody classified.\n");
  let message = "";
  try {
    sitekit(["check"]);
  } catch (error) {
    message = error.stderr;
  }
  rmSync(extra);
  assert(/extra is in no group of "Docs".*Add it to a group/.test(message), `got: ${message}`);
});
check("check fails on a group that names a page that does not exist", () => {
  const original = readFileSync(configPath, "utf8");
  const broken = JSON.parse(original);
  broken.collections[0].groups[1].items.push("tpyo");
  writeFileSync(configPath, JSON.stringify(broken, null, 2));
  let message = "";
  try {
    sitekit(["check"]);
  } catch (error) {
    message = error.stderr;
  }
  writeFileSync(configPath, original);
  assert(/lists "tpyo", which is not a page/.test(message), `got: ${message}`);
});
check("check fails on a missing snippet and names the file and line", () => {
  const broken = join(REPO, "docs", "tutorials", "broken.md");
  writeFileSync(broken, "# Broken\n\nText.\n\n<!-- include: nope.md -->\n");
  let message = "";
  try {
    sitekit(["check"]);
  } catch (error) {
    message = error.stderr;
  }
  rmSync(broken);
  assert(
    /docs\/tutorials\/broken\.md:5: error: Snippet "nope\.md" was not found/.test(message),
    `got: ${message}`,
  );
});
check("check warns about an unknown variable with the file and line, and still passes", () => {
  const warned = join(REPO, "docs", "tutorials", "warned.md");
  writeFileSync(warned, "# Warned\n\nText.\n\nA {{ ghost }} here.\n");
  let output;
  try {
    output = sitekit(["check"]);
  } finally {
    rmSync(warned);
  }
  assert(
    /docs\/tutorials\/warned\.md:5: warning: Unknown variable "ghost"/.test(output),
    `got: ${output}`,
  );
  assert(/Safe to publish/.test(output), "an unknown variable should be a warning");
});
check("check passes clean content", () => {
  assert(/Safe to publish/.test(sitekit(["check"])), "not safe");
});
check("check prints the warnings of the content with file and line, and still passes", () => {
  const output = sitekit(["check"]);
  const missing = lineOf(join(REPO, "docs", "getting-started.md"), "[missing page](./nope.md)");
  const marker = lineOf(join(REPO, "docs", "callouts.md"), "> [!NOTES]");
  assert(
    output.includes(
      `docs/getting-started.md:${missing}: warning: Link "./nope.md" does not match any file`,
    ),
    `no warning for the missing page:\n${output}`,
  );
  assert(
    output.includes(`docs/callouts.md:${marker}: warning: "[!NOTES]" is not a callout marker`),
    `no warning for the unknown marker:\n${output}`,
  );
  const card = lineOf(join(REPO, "examples", "detail-card", "README.md"), "href: ./nope.md");
  assert(
    output.includes(
      `examples/detail-card/README.md:${card}: warning: Card link "Missing page": Link "./nope.md" does not match any file`,
    ),
    `no warning for the missing link of the card:\n${output}`,
  );
  assert(/Content: 0 errors, 3 warnings\./.test(output), `no count:\n${output}`);
});
check(
  "check fails on a key the card does not read, at its line, and passes again once it is fixed",
  () => {
    const file = join(REPO, "examples", "detail-card", "README.md");
    const original = readFileSync(file, "utf8");
    const typo = original.replace("  - label: License\n", "  - lable: License\n");
    assert(typo !== original, "the fixture has no License item to break");
    writeFileSync(file, typo);
    const line = lineOf(file, "lable: License");
    const failed = capture("node", [CLI, "check"], { cwd: REPO });
    const javascript = original.replace(
      "    href: ./nope.md\n",
      '    href: ./nope.md\n  - label: Script\n    href: "javascript:alert(1)"\n',
    );
    writeFileSync(file, javascript);
    const unsafe = capture("node", [CLI, "check"], { cwd: REPO });
    writeFileSync(file, original);
    assert(failed.status === 1, `check exited with ${failed.status}, not 1`);
    assert(
      failed.stderr.includes(
        `examples/detail-card/README.md:${line}: error: Item 2 of "meta" has the key "lable"`,
      ),
      `the key was not reported:\n${failed.stderr}`,
    );
    assert(unsafe.status === 1, "a link with a script scheme did not fail the check");
    assert(
      /examples\/detail-card\/README\.md:\d+: error: The link "Script" uses "javascript:alert\(1\)"/.test(
        unsafe.stderr,
      ),
      `the script link was not reported:\n${unsafe.stderr}`,
    );
    assert(/Safe to publish/.test(sitekit(["check"])), "still failing after the fix");
  },
);
check("check finds a credential in the docs, masked, and passes again once it is removed", () => {
  const file = join(REPO, "docs", "guide.md");
  const original = readFileSync(file, "utf8");
  writeFileSync(file, `${original}\nkey ${FAKE_AWS_KEY}\n`);
  let message = "";
  try {
    sitekit(["check"]);
  } catch (error) {
    message = error.stderr;
  }
  writeFileSync(file, original);
  assert(/docs\/guide\.md: aws-access-key/.test(message), `got: ${message}`);
  assert(!message.includes(FAKE_AWS_KEY), "the secret was printed");
  assert(/Safe to publish/.test(sitekit(["check"])), "still failing after removal");
});

// A git history for the dates: every file was added on 2026-01-10, and only the guide changed after that.
gitIn(REPO, ["add", "-A"]);
gitIn(REPO, ["commit", "-q", "-m", "Add the widget and its docs"], "2026-01-10T12:00:00Z");
writeFileSync(
  join(REPO, "docs", "guide.md"),
  `${readFileSync(join(REPO, "docs", "guide.md"), "utf8")}\n## Later\n\nAdded after the first commit.\n`,
);
gitIn(REPO, ["add", "docs/guide.md"]);
gitIn(REPO, ["commit", "-q", "-m", "Extend the guide"], "2026-03-15T12:00:00Z");
check("check warns about a shallow clone when lastUpdated is on, and still passes", () => {
  const shallow = join(WORK, "repo-shallow");
  gitIn(WORK, ["clone", "-q", "--depth", "1", `file://${REPO}`, shallow]);
  const output = run("node", [CLI, "check", "--root", shallow]);
  assert(/warning: lastUpdated is on, but this is a shallow clone/.test(output), `got: ${output}`);
  assert(/fetch-depth: 0/.test(output), "the warning does not say how to fix it");
  assert(/Safe to publish/.test(output), "a shallow clone must warn, not fail");
});
check("check does not warn about a full clone", () => {
  assert(!/shallow/.test(sitekit(["check"])), "a full clone was called shallow");
});

console.log("4/6 Install and build the generated site");
// A page of the owner's own that shows ReferenceTable, so the e2e measures the component in a real site.
// One name is very long on purpose: it must stay on one line inside the scrolling region.
write(
  join(SITE, "src", "pages", "reference.astro"),
  [
    "---",
    'import { ReferenceTable } from "@/presentation/components/site/reference-table";',
    'import BaseLayout from "@/presentation/layouts/base-layout.astro";',
    "const rows = [",
    '  { name: "search.enabled", type: "boolean", default: "true", allowed: "true, false", text: "Turn search on. Off, the site has no search button, no dialog and no index." },',
    '  { name: "theme.default", type: "string", default: \'"dark"\', allowed: \'"dark", "light", "system"\', text: "The theme a visitor sees first." },',
    '  { name: "site.url", type: "string (URL)", default: "required", text: "The origin of the published site." },',
    '  { name: "deploy.repositoryVisibility", type: "string", allowed: \'"public", "private", "internal"\', text: "The visibility of the repository, for a runner where gh cannot tell." },',
    '  { name: "averyveryveryveryveryverylongkeynamethatmustnotwidenthepage", type: "string", text: "A long name stays on one line inside the scrolling region." },',
    "];",
    "---",
    '<BaseLayout title="Reference">',
    '  <div class="mx-auto max-w-site px-5 py-14">',
    '    <h1 class="mb-6 text-3xl font-semibold text-fg-bright">Reference</h1>',
    '    <ReferenceTable label="Keys of the search group" rows={rows} />',
    "  </div>",
    "</BaseLayout>",
    "",
  ].join("\n"),
);
runLoud("npm", ["ci", "--no-audit", "--no-fund"], { cwd: SITE });
const firstBuild = capture("npm", ["run", "build"], {
  cwd: SITE,
  env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" },
});
process.stdout.write(firstBuild.stdout);
process.stderr.write(firstBuild.stderr);
assert(firstBuild.status === 0, "the build of the generated site failed");
const dist = join(SITE, "dist");
check("a site without site.image names no picture, and keeps the small card", () => {
  const html = readFileSync(join(dist, "docs", "getting-started", "index.html"), "utf8");
  assert(!existsSync(join(dist, "og.png")), "the build drew a card nobody asked for");
  assert(!html.includes("og:image"), "the page names a picture the site does not have");
  assert(
    html.includes('<meta name="twitter:card" content="summary">'),
    "twitter:card is not summary",
  );
});
const read = (path) => readFileSync(join(dist, path), "utf8");

console.log("4b/6 The same site made with each flavor: sitekit init --framework <name>");
// Each flavor gets a copy of the repository above, history and docs included, and its own `init`. Then the files that are the
// owner's own in the site above (its config, its brand logo, its page of ReferenceTable) are copied over, so the browser specs
// see the same content in the React site and in the site of each flavor, and the HTML of the two can be compared page by page.
// A site is its own list of checks: a flavor that fails does not hide another, and a step that needs the one before it skips.
const PACKED_TEMPLATE = join(TOOLS, "node_modules", ...PACKAGE.split("/"), "template");
const sha = (value) => createHash("sha256").update(value).digest("hex");
const siteLock = JSON.parse(readFileSync(join(SITE, ".sitekit.json"), "utf8"));
const IGNORED = /^(node_modules|dist|\.astro)\//;
const ownFiles = listFiles(SITE)
  .map((file) => relative(SITE, file))
  .filter(
    (path) =>
      !IGNORED.test(path) &&
      !(path in siteLock.files) &&
      ![".sitekit.json", ".gitignore"].includes(path),
  );
// What the packages of React are called in a manifest, which no site of a flavor may list.
const REACT_PACKAGES = ["react", "react-dom", "radix-ui", "@astrojs/react", "lucide-react"];
// A tag with its attributes in a fixed form. The two renderers write the same attributes in another order (Astro puts a
// spread first, Vue last), write an empty one as `hidden=""` or as `hidden`, and name one in any case (React writes
// `dateTime`, Vue `datetime`, and a browser reads one). The attributes are sorted, their names are lowercase, and an
// empty value is written as no value.
const normalizeTag = (_tag, name, attributes, close) => {
  const list = [...attributes.matchAll(/([^\s="'<>/]+)(?:="([^"]*)")?/g)]
    .map(([, key, value]) => (value ? `${key.toLowerCase()}="${value}"` : key.toLowerCase()))
    .sort();
  return `<${name}${list.map((item) => ` ${item}`).join("")}${close}>`;
};
// Two things on the `svg` of an icon are left out too, because they are in one renderer and not in the other and change
// nothing a visitor sees: the `lucide-icon` class that `@lucide/svelte` adds to every icon, and the `data-astro-cid-*`
// attribute that Astro hands to a component and the Svelte icon does not always write (no scoped style selects an `svg`).
const normalizeSvg = (tag) =>
  tag.replace(/ data-astro-cid-[a-z0-9]+(?:="[^"]*")?/g, "").replace(/ lucide-icon(?=[ "])/, "");
// The HTML of a page without what changes from one build to the next: the hash of a file, the id of an island, the
// scripts, the comments, the order and case of attributes and the whitespace between tags. What is left is what a
// visitor and a crawler read.
/** The text without its comments, found with `indexOf`: a pattern that removes `<!--...-->` can leave a new `<!--` behind. */
const withoutComments = (html) => {
  let out = "";
  let from = 0;
  for (;;) {
    const open = html.indexOf("<!--", from);
    if (open === -1) return out + html.slice(from);
    out += html.slice(from, open);
    const close = html.indexOf("-->", open + 4);
    if (close === -1) return out;
    from = close + 3;
  }
};
const normalizeHtml = (html) =>
  withoutComments(html.replace(/<script\b[^>]*>[\s\S]*?<\/script\b[^>]*>/gi, "<script/>"))
    .replace(/<svg\b[^>]*>/g, normalizeSvg)
    // React writes `&gt;` in an attribute (the class `[&>svg]:size-3.5`) where Svelte writes `>`, and `&quot;` in text where
    // Svelte writes `"`: the same characters.
    .replace(/&gt;/g, ">")
    .replace(/>([^<]*)</g, (_match, text) => `>${text.replaceAll("&quot;", '"')}<`)
    .replace(/\.[A-Za-z0-9_-]{8}\.(css|js)\b/g, ".H.$1")
    // The island of React and Vue has a `prefix` and the one of Svelte has none.
    .replace(/ prefix="[^"]*"/g, "")
    .replace(/uid="[^"]*"/g, 'uid=""')
    .replace(/ astro-cid-[a-z0-9]+/g, "")
    .replace(/<([a-zA-Z][\w-]*)((?:\s+[^\s="'<>/]+(?:="[^"]*")?)*)\s*(\/?)>/g, normalizeTag)
    .replace(/\s+/g, " ")
    .replace(/> /g, ">")
    .replace(/ </g, "<");
const htmlPages = (folder) =>
  listFiles(folder)
    .map((file) => relative(folder, file))
    .filter((path) => !path.startsWith("_astro/"))
    .sort();
check(
  "the site of the React flavor is the one the specs always ran against: the files it started from are unchanged",
  () => {
    const changed = Object.entries(siteLock.files).filter(
      ([path, hash]) => sha(readFileSync(join(SITE, path), "utf8")) !== hash,
    );
    assert(
      changed.length === 0,
      `the site was edited before its copy: ${changed.map(([p]) => p).join(", ")}`,
    );
  },
);
for (const name of flavorNames(PACKED_TEMPLATE)) {
  const repo = join(WORK, `${name}-repo`);
  const flavorSite = join(repo, "site");
  const label = `flavor ${name}`;
  const kit = (args) => capture("node", [CLI, ...args], { cwd: repo });
  cpSync(REPO, repo, { recursive: true, filter: (source) => source !== SITE });
  const made = check(
    `${label}: init --framework ${name} writes a site with its own files and none of React`,
    () => {
      const result = kit(["init", "--framework", name]);
      assert(result.status === 0, `init exited with ${result.status}\n${result.stderr}`);
      const files = listFiles(flavorSite).map((file) => relative(flavorSite, file));
      assert(!existsSync(join(flavorSite, "flavors")), "the site has a flavors folder");
      assert(!files.includes("flavor.json"), "flavor.json was copied");
      assert(!files.includes("components.json"), "components.json of shadcn was copied");
      const react = files.filter((file) => /\.tsx$/.test(file));
      assert(react.length === 0, `React files in the site: ${react.slice(0, 3).join(", ")}`);
      const lock = JSON.parse(readFileSync(join(flavorSite, ".sitekit.json"), "utf8"));
      assert(lock.flavor === name, `the lock names the flavor ${JSON.stringify(lock.flavor)}`);
      for (const [path, hash] of Object.entries(lock.files)) {
        assert(
          sha(readFileSync(join(flavorSite, path), "utf8")) === hash,
          `${path} differs from its hash`,
        );
      }
      assert(
        !/"flavor"/.test(readFileSync(join(SITE, ".sitekit.json"), "utf8")),
        "the React lock has a flavor",
      );
      for (const path of ownFiles) {
        write(join(flavorSite, path), readFileSync(join(SITE, path)));
      }
    },
  );
  if (made) {
    check(
      `${label}: list shows what a ${name} site can add, and not a component that is React only`,
      () => {
        const result = kit(["list"]);
        assert(result.status === 0, `list exited with ${result.status}\n${result.stderr}`);
        const listed = result.stdout.split("\n").map((line) => line.split(/\s+/)[0]);
        assert(
          listed.includes("tone-badge") && listed.includes("icon"),
          `a ${name} component is missing`,
        );
        assert(
          !listed.includes("badge") && !listed.includes("tooltip"),
          "a React primitive is listed",
        );
      },
    );
    check(
      `${label}: deleting a component of the site and running add restores it from the flavor, and keeps the lock`,
      () => {
        const folder = join(flavorSite, "src", "presentation", "components", "site");
        const files = [`tone-badge.${name}`, "tone-badge.ts"].map((file) => join(folder, file));
        const lockPath = join(flavorSite, ".sitekit.json");
        const original = files.map((file) => readFileSync(file, "utf8"));
        const lockBefore = readFileSync(lockPath, "utf8");
        for (const file of files) rmSync(file);
        const result = kit(["add", "tone-badge"]);
        assert(result.status === 0, `add exited with ${result.status}\n${result.stderr}`);
        files.forEach((file, index) => {
          assert(existsSync(file), `${relative(flavorSite, file)} was not restored`);
          assert(
            readFileSync(file, "utf8") === original[index],
            `${file} is not the flavor's file`,
          );
        });
        assert(readFileSync(lockPath, "utf8") === lockBefore, "add changed the lock");
        assert(
          !existsSync(join(folder, "tone-badge.tsx")),
          `add wrote the React file into a ${name} site`,
        );
      },
    );
    check(`${label}: add refuses a component with no ${name} version and writes nothing`, () => {
      const result = kit(["add", "badge"]);
      assert(result.status === 1, `add exited with ${result.status}`);
      assert(
        new RegExp(`has no ${name} version`).test(result.stderr) &&
          /exists for: react/.test(result.stderr),
        `got: ${result.stderr}`,
      );
      assert(
        !existsSync(join(flavorSite, "src", "presentation", "components", "ui", "badge.tsx")),
        "add wrote badge.tsx",
      );
    });
    check(
      `${label}: upgrade follows the flavor, so it changes nothing and brings back no React file`,
      () => {
        const lockBefore = readFileSync(join(flavorSite, ".sitekit.json"), "utf8");
        const result = kit(["upgrade", "--dry-run"]);
        assert(result.status === 0, `upgrade exited with ${result.status}\n${result.stderr}`);
        assert(
          new RegExp(`\\(${name} flavor\\)`).test(result.stdout),
          `the report does not name the flavor: ${result.stdout}`,
        );
        assert(
          /0 replaced, 0 added, 0 kept, 0 to merge/.test(result.stdout),
          `got: ${result.stdout}`,
        );
        assert(!/\.tsx/.test(result.stdout), "the report lists a React file");
        assert(
          readFileSync(join(flavorSite, ".sitekit.json"), "utf8") === lockBefore,
          "lock changed",
        );
      },
    );
  }
  const manifestChecked =
    made &&
    check(
      `${label}: no React, no sitekit package, no .npmrc and no private registry in the manifest and the lock`,
      () => {
        const manifestText = readFileSync(join(flavorSite, "package.json"), "utf8");
        const lockText = readFileSync(join(flavorSite, "package-lock.json"), "utf8");
        const manifest = JSON.parse(manifestText);
        const declared = { ...manifest.dependencies, ...manifest.devDependencies };
        const lockPackages = JSON.parse(lockText).packages;
        const nameOf = (path) => path.replace(/^.*node_modules\//, "");
        for (const react of REACT_PACKAGES) {
          assert(!(react in declared), `the manifest lists ${react}`);
          assert(
            !Object.keys(lockPackages).some((path) => nameOf(path) === react),
            `the lock holds ${react}`,
          );
        }
        assert(
          !/^@types\/react/m.test(Object.keys(declared).join("\n")),
          "the manifest lists @types/react",
        );
        assert(!(manifestText + lockText).includes("docs-sitekit"), "the site depends on the CLI");
        assert(!existsSync(join(flavorSite, ".npmrc")), "the site has an .npmrc");
        assert(
          !/npm\.pkg\.github\.com/.test(lockText),
          "the lockfile points at a private registry",
        );
        const elsewhere = Object.entries(lockPackages)
          .filter(
            ([path, entry]) =>
              path !== "" &&
              entry.resolved &&
              !entry.resolved.startsWith("https://registry.npmjs.org/"),
          )
          .map(([path, entry]) => `${path} -> ${entry.resolved}`);
        assert(
          elsewhere.length === 0,
          `not from the public registry: ${elsewhere.slice(0, 3).join(", ")}`,
        );
      },
    );
  const installed =
    manifestChecked &&
    check(`${label}: npm ci accepts the lock that init wrote`, () => {
      const result = capture("npm", ["ci", "--no-audit", "--no-fund"], { cwd: flavorSite });
      assert(
        result.status === 0,
        `npm ci exited with ${result.status}\n${result.stderr.slice(-600)}`,
      );
    });
  if (installed) {
    check(`${label}: astro check finds no error`, () => {
      const result = capture("npm", ["run", "check"], { cwd: flavorSite });
      assert(result.status === 0, `astro check exited with ${result.status}\n${result.stdout}`);
      assert(/0 errors/.test(result.stdout), `got: ${result.stdout.slice(-300)}`);
    });
  }
  const built =
    installed &&
    check(`${label}: the site builds`, () => {
      const result = capture("npm", ["run", "build"], {
        cwd: flavorSite,
        env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" },
      });
      assert(
        result.status === 0,
        `the build exited with ${result.status}\n${(result.stdout + result.stderr).slice(-800)}`,
      );
    });
  if (built) {
    const flavorDist = join(flavorSite, "dist");
    check(`${label}: sitekit check passes on the site and on its build`, () => {
      const result = kit(["check", "--dist", "site/dist"]);
      assert(
        result.status === 0,
        `check exited with ${result.status}\n${result.stdout}${result.stderr}`,
      );
      assert(/Safe to publish/.test(result.stdout), `got: ${result.stdout}`);
    });
    check(
      `${label}: the build has the files of the React site, and every page has the same HTML`,
      () => {
        const expected = htmlPages(dist);
        const got = htmlPages(flavorDist);
        assert(
          JSON.stringify(got) === JSON.stringify(expected),
          `different files: ${[...new Set([...expected, ...got])]
            .filter((path) => expected.includes(path) !== got.includes(path))
            .slice(0, 5)
            .join(", ")}`,
        );
        const different = got.filter(
          (path) =>
            /\.html$/.test(path) &&
            normalizeHtml(readFileSync(join(dist, path), "utf8")) !==
              normalizeHtml(readFileSync(join(flavorDist, path), "utf8")),
        );
        assert(
          different.length === 0,
          `${different.length} of ${got.filter((path) => /\.html$/.test(path)).length} pages differ: ${different.slice(0, 5).join(", ")}`,
        );
      },
    );
    check(`${label}: no script that the build holds carries React`, () => {
      const scripts = listFiles(join(flavorDist, "_astro")).filter((file) => /\.js$/.test(file));
      assert(scripts.length > 0, "the build has no script, so this proves nothing");
      const withReact = scripts.filter((file) =>
        /react-dom|ReactCurrentDispatcher|__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED|react\.element/.test(
          readFileSync(file, "utf8"),
        ),
      );
      assert(
        withReact.length === 0,
        `React in: ${withReact.map((file) => relative(flavorDist, file)).join(", ")}`,
      );
    });
    // Last, because it changes the build the checks above compare with the React one. The
    // browser specs that run against every flavor read v1.3.0, as the React site shows it.
    check(`${label}: a rebuild after a release shows the new version in the footer`, () => {
      const manifest = join(repo, "package.json");
      const original = readFileSync(manifest, "utf8");
      writeFileSync(manifest, original.replace('"version": "1.2.3"', '"version": "1.3.0"'));
      const result = capture("npm", ["run", "build"], {
        cwd: flavorSite,
        env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" },
      });
      assert(
        result.status === 0,
        `the build exited with ${result.status}\n${(result.stdout + result.stderr).slice(-800)}`,
      );
      assert(
        />v1\.3\.0</.test(readFileSync(join(flavorDist, "index.html"), "utf8")),
        "the rebuilt footer does not show v1.3.0",
      );
    });
  }
}

check(
  "the build prints the findings of the markdown with file and line, and does not fail on them",
  () => {
    const missing = lineOf(join(REPO, "docs", "getting-started.md"), "[missing page](./nope.md)");
    assert(
      firstBuild.stderr.includes(
        `docs/getting-started.md:${missing}: warning: Link "./nope.md" does not match any file`,
      ),
      `the build did not print the missing link:\n${firstBuild.stderr}`,
    );
    assert(
      /Content: 0 errors, 3 warnings\./.test(firstBuild.stderr),
      "the build did not count them",
    );
  },
);
check("every document, example and the changelog became a page with its own title", () => {
  const expected = {
    "index.html": "widget",
    "docs/getting-started/index.html": "Getting started",
    "docs/guide/index.html": "Guide",
    "docs/callouts/index.html": "Callouts",
    "docs/overview/index.html": "Widget documentation",
    "tutorials/first-steps/index.html": "First steps",
    "tutorials/code-blocks/index.html": "Code blocks",
    "tutorials/index.html": "Tutorials",
    "examples/basic/index.html": "Basic example",
    "examples/detail-card/index.html": "A widget with a side card",
    "changelog/index.html": "Changelog",
  };
  for (const [path, title] of Object.entries(expected)) {
    assert(existsSync(join(dist, path)), `missing ${path}`);
    assert(
      new RegExp(`<title>[^<]*${title}[^<]*</title>`).test(read(path)),
      `${path} has the wrong title`,
    );
  }
});
check(
  "variables and snippets are replaced in the page, its title, the search index, llms.txt and the Markdown copy",
  () => {
    const page = read("tutorials/reusable-content/index.html");
    assert(/<title>[^<]*Using @demo\/widget 1\.2\.3[^<]*<\/title>/.test(page), "wrong title");
    assert(page.includes("@demo/widget 1.2.3 needs Node 22 or newer."), "the snippet is missing");
    assert(
      /<li>Do these steps:\s*<ol>[\s\S]*Install the package\.[\s\S]*<\/ol>\s*<\/li>/.test(page),
      "the snippet did not stay in its list item",
    );
    assert(page.includes("<code>{{ version }}</code>"), "a code span was replaced");
    assert(!/<h[12][^>]*>[^<]*\{\{/.test(page), "a heading kept its variable");
    assert(!page.includes("<!-- include"), "an include comment is in the HTML of the page");
    const index = JSON.parse(read("search-index.json"));
    const entry = index.pages.find(
      (candidate) => candidate.url === "/widget/tutorials/reusable-content/",
    );
    assert(entry, "the page is not in the search index");
    assert(entry.title === "Using @demo/widget 1.2.3", `index title: ${entry.title}`);
    assert(entry.text.includes("needs Node 22 or newer"), "the index does not have the snippet");
    assert(
      read("llms.txt").includes(
        "[Using @demo/widget 1.2.3](https://demo.github.io/widget/tutorials/reusable-content/): @demo/widget 1.2.3 needs Node 22 or newer.",
      ),
      "llms.txt does not have the replaced title and description",
    );
    assert(
      read("tutorials/reusable-content/index.html.md").startsWith("# Using @demo/widget 1.2.3\n"),
      "the Markdown copy has the old title",
    );
  },
);
check(
  "pages are grouped on the index and in the sidebar, and a nested collection is not repeated in its parent",
  () => {
    const index = read("docs/index.html");
    assert(
      />Start</.test(index) && />Use</.test(index),
      "group names are missing from the docs index",
    );
    assert(index.indexOf(">Start<") < index.indexOf(">Use<"), "groups are out of order");
    assert(!index.includes("First steps"), "a tutorial leaked into the docs index");
    assert(!existsSync(join(dist, "docs", "first-steps")), "a tutorial was also built under docs/");
    assert(/>Start</.test(read("docs/guide/index.html")), "the sidebar has no group names");
  },
);
check("the docs index has a filter bar built from the tags, hidden until a script shows it", () => {
  const index = read("docs/index.html");
  const bar = /<div[^>]*\bdata-catalog-filter\b[^>]*\bhidden\b/.test(index);
  assert(bar, "the docs index has no hidden filter bar");
  for (const tag of ["Setup", "Guide", "Reference", "Markdown"]) {
    assert(index.includes(`>${tag}</button>`), `no tag button for ${tag}`);
  }
  assert(
    (index.match(/<a [^>]*data-filter-item/g) ?? []).length === 4,
    "the docs index does not have four filterable cards",
  );
  assert(
    !/<div[^>]*\bdata-catalog-filter\b/.test(read("tutorials/index.html")),
    "a catalog without tags got a filter bar",
  );
});
check("a page has the edit link to its file and the date of the file's own last commit", () => {
  const guide = read("docs/guide/index.html");
  const started = read("docs/getting-started/index.html");
  assert(
    guide.includes('href="https://github.com/demo/widget/edit/main/docs/guide.md"'),
    "the guide has no edit link",
  );
  assert(
    /<time datetime="2026-03-15">15 March 2026<\/time>/i.test(guide),
    "the guide date is wrong",
  );
  assert(
    /<time datetime="2026-01-10">10 January 2026<\/time>/i.test(started),
    "the date is the last commit of the repository",
  );
  assert(
    !/edit\//.test(read("index.html")) && !/<time/i.test(read("404.html")),
    "the home page or 404 has the footer",
  );
});
check("an excluded file is not on the site", () => {
  assert(!existsSync(join(dist, "docs", "plan")), "docs/internal/plan.md was published");
  assert(
    !listFiles(dist).some((file) => readFileSync(file, "utf8").includes("Not for the site")),
    "its text is in the build",
  );
});
check("relative links were rewritten, and code was left alone", () => {
  const html = read("docs/getting-started/index.html");
  assert(
    html.includes('href="/widget/docs/guide/#advanced"'),
    "link to a published page was not rewritten",
  );
  assert(
    html.includes('href="https://github.com/demo/widget/blob/HEAD/LICENSE"'),
    "link to a repository file was not rewritten",
  );
  assert(html.includes("./nope.md"), "a missing target should stay as written");
  assert(html.includes("[guide](./guide.md)"), "link text inside code was changed");
});
check("the stat row is a description list on the home page, one term per stat", () => {
  const home = read("index.html");
  const list = /<dl\b[^>]*>([\s\S]*?)<\/dl>/.exec(home);
  assert(list, "the home page has no <dl>");
  assert((list[1].match(/<dt\b/g) ?? []).length === 4, "the <dl> does not have four terms");
  assert(list[1].includes("Downloads") && list[1].includes("Last 30 days"), "a stat is missing");
});
check(
  "a detail page has its card as a description list, with real links and without the bad ones",
  () => {
    const html = read("examples/detail-card/index.html");
    const card = /<aside aria-label="Details"[^>]*>([\s\S]*?)<\/aside>/.exec(html);
    assert(card, "the page has no card");
    assert((card[1].match(/<dt\b/g) ?? []).length === 5, "the card does not have five terms");
    assert(
      card[1].includes('href="https://github.com/demo/widget"'),
      "the repository link is missing",
    );
    assert(
      card[1].includes('href="/widget/docs/guide/"'),
      "a link to a page was not turned into its route",
    );
    assert(
      card[1].includes('href="https://github.com/demo/widget/blob/HEAD/LICENSE"'),
      "a link to a repository file was not rewritten",
    );
    assert(!/nope|javascript:/.test(card[1]), "a link that must be left out is in the card");
    assert(!/On this page/.test(html), "a detail page still has a table of contents");
    assert(
      !/<aside aria-label="Details"/.test(read("docs/guide/index.html")),
      "a page without a card has one",
    );
  },
);
check("404.html is the not-found page, not a copy of index.html", () => {
  assert(read("404.html") !== read("index.html"), "404.html equals index.html");
  assert(/Page not found/.test(read("404.html")), "404.html is not the not-found page");
});
check("a code block that opens with a # comment did not become a title", () => {
  assert(/<title>Getting started/.test(read("docs/getting-started/index.html")), "wrong title");
});
check("fonts are served from the site, with no request to a font host", () => {
  const css = listFiles(join(dist, "_astro"))
    .filter((file) => file.endsWith(".css"))
    .map((file) => readFileSync(file, "utf8"))
    .join("\n");
  assert(
    !/fonts\.googleapis\.com|fonts\.gstatic\.com/.test(css + read("index.html")),
    "a font host is referenced",
  );
});
check(
  "the two fonts of the first screen are preloaded from the site, and the stylesheet uses the same files",
  () => {
    const html = read("index.html");
    const links = [...html.matchAll(/<link rel="preload"[^>]*as="font"[^>]*>/g)].map(
      (match) => match[0],
    );
    assert(links.length === 2, `expected 2 font preloads, found ${links.length}`);
    const css = listFiles(join(dist, "_astro"))
      .filter((file) => file.endsWith(".css"))
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    const names = [];
    for (const link of links) {
      assert(
        /type="font\/woff2"/.test(link) && /\bcrossorigin\b/.test(link),
        `a preload without type or crossorigin: ${link}`,
      );
      const href = /href="([^"]+)"/.exec(link)?.[1] ?? "";
      assert(
        href.startsWith("/widget/_astro/") && href.endsWith(".woff2"),
        `a preload that is not a file of the site: ${href}`,
      );
      assert(existsSync(join(dist, href.slice("/widget/".length))), `${href} is not in the build`);
      const file = href.split("/").pop();
      assert(css.includes(file), `${file} is preloaded but the stylesheet does not use it`);
      names.push(file.replace(/\.[\w-]+\.woff2$/, ""));
    }
    assert(
      names.join() === "geist-latin-wght-normal,geist-mono-latin-wght-normal",
      `the wrong fonts are preloaded: ${names.join(", ")}`,
    );
  },
);
check("the fallback faces are in the stylesheet, with their overrides", () => {
  const css = listFiles(join(dist, "_astro"))
    .filter((file) => file.endsWith(".css"))
    .map((file) => readFileSync(file, "utf8"))
    .join("\n");
  for (const family of ["Geist Fallback", "Geist Mono Fallback"]) {
    // The minifier drops the quotes around a family name that is plain words.
    assert(
      new RegExp(`font-family:\\s*"?${family}"?[;}]`).test(css),
      `no @font-face for ${family}`,
    );
  }
  for (const property of [
    "size-adjust",
    "ascent-override",
    "descent-override",
    "line-gap-override",
  ]) {
    assert(css.includes(property), `no ${property} in the stylesheet`);
  }
  assert(
    /--sk-font-sans:\s*"Geist Variable",\s*"Geist Fallback"/.test(css),
    "the sans stack does not name the fallback",
  );
});
check("the mobile menu is not an island: no framework is downloaded for it", () => {
  const pages = ["index.html", "docs/getting-started/index.html", "404.html"];
  for (const page of pages) {
    const html = read(page);
    assert(
      html.includes("data-mobile-menu-open") && /<dialog[^>]*data-mobile-menu/.test(html),
      `${page} has no mobile menu`,
    );
    assert(!/component-url="[^"]*MobileMenu/.test(html), `${page} hydrates the mobile menu`);
  }
  const bundles = listFiles(join(dist, "_astro")).filter((file) => file.endsWith(".js"));
  const heavy = bundles.filter((file) => /MobileMenu/.test(file));
  assert(heavy.length === 0, `a MobileMenu bundle is in the build: ${heavy.join(", ")}`);
});
check(
  "the footer shows the version from package.json, and a rebuild after a release shows the new one",
  () => {
    assert(/>v1\.2\.3</.test(read("index.html")), "the footer does not show v1.2.3");
    const manifest = join(REPO, "package.json");
    const original = readFileSync(manifest, "utf8");
    writeFileSync(manifest, original.replace('"version": "1.2.3"', '"version": "1.3.0"'));
    try {
      run("npm", ["run", "build"], {
        cwd: SITE,
        env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" },
      });
    } finally {
      // The config never held the version, so only the repository's package.json changed.
      assert(
        !/"version"/.test(readFileSync(join(SITE, "sitekit.config.json"), "utf8")),
        "the config holds a version",
      );
    }
    assert(/>v1\.3\.0</.test(read("index.html")), "the rebuilt footer does not show v1.3.0");
    assert(
      /href="\/widget\/changelog\/"[^>]*>v1\.3\.0</.test(read("docs/guide/index.html")),
      "the version does not link to the changelog",
    );
  },
);
check("the built site has no credentials and passes check --dist", () => {
  assert(/Safe to publish/.test(sitekit(["check", "--dist", "site/dist"])), "check --dist failed");
});

// The Action builds, then runs exactly this: `check --dir <site> --dist <site>/dist`.
check(
  "a broken image fails the Action's check, at its line, and passes again once it is fixed",
  () => {
    const file = join(REPO, "docs", "guide.md");
    const original = readFileSync(file, "utf8");
    writeFileSync(file, `${original}\n![diagram](./img/missing.png)\n`);
    const line = lineOf(file, "![diagram]");
    const failed = capture("node", [CLI, "check", "--dir", "site", "--dist", "site/dist"], {
      cwd: REPO,
    });
    writeFileSync(file, original);
    assert(failed.status === 1, `check exited with ${failed.status}, not 1`);
    assert(
      failed.stderr.includes(
        `docs/guide.md:${line}: error: Image "./img/missing.png" does not exist`,
      ),
      `the image was not reported:\n${failed.stderr}`,
    );
    assert(/1 problem\(s\)\. Not safe to publish/.test(failed.stdout), "no verdict");
    assert(
      /Safe to publish/.test(sitekit(["check", "--dir", "site", "--dist", "site/dist"])),
      "still failing after the fix",
    );
  },
);
check(
  "check.images in the config lowers the broken image to a warning, and an unknown kind is refused",
  () => {
    const file = join(REPO, "docs", "guide.md");
    const original = readFileSync(file, "utf8");
    const saved = readFileSync(configPath, "utf8");
    writeFileSync(file, `${original}\n![diagram](./img/missing.png)\n`);
    try {
      writeFileSync(
        configPath,
        JSON.stringify({ ...JSON.parse(saved), check: { images: "warning" } }),
      );
      const lowered = capture("node", [CLI, "check"], { cwd: REPO });
      assert(lowered.status === 0, `check exited with ${lowered.status}:\n${lowered.stderr}`);
      assert(
        /docs\/guide\.md:\d+: warning: Image "\.\/img\/missing\.png"/.test(lowered.stdout),
        "not a warning",
      );

      writeFileSync(
        configPath,
        JSON.stringify({ ...JSON.parse(saved), check: { imagez: "error" } }),
      );
      const unknown = capture("node", [CLI, "check"], { cwd: REPO });
      assert(unknown.status === 1, "an unknown kind did not fail");
      assert(/"imagez" is not a kind of finding/.test(unknown.stderr), `got: ${unknown.stderr}`);
    } finally {
      writeFileSync(configPath, saved);
      writeFileSync(file, original);
    }
  },
);

console.log("5/6 Components");
check("list shows the registry", () => {
  assert(sitekit(["list"]).includes("command-box"), "command-box is not listed");
});
check("add keeps a component you edited, and add --force restores it", () => {
  const file = join(SITE, "src", "presentation", "components", "site", "callout.tsx");
  writeFileSync(file, "// edited by the user\n");
  const kept = sitekit(["add", "callout"]);
  assert(
    readFileSync(file, "utf8") === "// edited by the user\n" && /kept/.test(kept),
    "the edited file was overwritten",
  );
  sitekit(["add", "callout", "--force"]);
  assert(
    readFileSync(file, "utf8").includes("export function Callout"),
    "force did not restore it",
  );
});
check("add rejects an unknown component with a way forward", () => {
  let message = "";
  try {
    sitekit(["add", "nope"]);
  } catch (error) {
    message = error.stderr;
  }
  assert(/Unknown component "nope".*sitekit list/.test(message), `got: ${message}`);
});

check(
  "the generated site has no example and no layout of a collection, and add restores none",
  () => {
    for (const path of ["src/examples", "src/presentation/layouts/collections"]) {
      assert(!existsSync(join(SITE, path)), `the site has ${path}`);
    }
    sitekit(["add", "stat-row", "--force"]);
    assert(!existsSync(join(SITE, "src", "examples")), "add wrote the examples");
    const page = read("docs/getting-started/index.html");
    assert(!/data-example|data-preview-theme/.test(page), "a page of the site has a preview");
    const styles = listFiles(join(dist, "_astro"))
      .filter((file) => file.endsWith(".css"))
      .map((file) => readFileSync(file, "utf8"))
      .join("");
    assert(!styles.includes("data-preview-theme"), "the site carries the preview themes");
  },
);

console.log("5c/6 The documentation site of this project, for the pages of the components");
// The pages of the components are part of the documentation of this project and not of a generated site, so they are
// built from the template folder itself, with its own configuration. The browser tests serve this build as well.
const OWN = join(WORK, "own-site");
runLoud("npm", ["run", "build", "--", "--outDir", OWN], {
  cwd: join(ROOT, "template"),
  env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" },
});
check("the site of the project has a page for each component that has an example", () => {
  const registry = JSON.parse(readFileSync(join(ROOT, "template", "registry.json"), "utf8"));
  const names = Object.entries(registry.components)
    .filter(([, entry]) => entry.example)
    .map(([name]) => name);
  assert(names.length > 0, "no entry points at an example");
  for (const name of names) {
    const file = join(OWN, "components", name, "index.html");
    assert(existsSync(file), `no page for ${name}`);
    const html = readFileSync(file, "utf8");
    assert(html.includes("data-example-stage"), `${name} has no preview`);
    assert(html.includes("code-block"), `${name} has no code block`);
    assert(html.includes(`npx docs-sitekit add ${name}`), `${name} has no add command`);
  }
});
// The kit's own site renders only React and shows the other flavors as source (decided in #141 and kept for Svelte in
// #151), so nothing of Vue or Svelte may be in its manifest, its config, its build or the scripts of its pages.
for (const { name, label, packages, integration, runtime } of [
  {
    name: "vue",
    label: "Vue",
    packages: /"vue"|@astrojs\/vue|@lucide\/vue/,
    integration: /@astrojs\/vue|vue\(\)/,
    runtime: /createVNode|@vue\/|__VUE_/,
  },
  {
    name: "svelte",
    label: "Svelte",
    packages: /"svelte"|@astrojs\/svelte|@lucide\/svelte/,
    integration: /@astrojs\/svelte|svelte\(\)/,
    runtime: /svelte\/internal|\$\$_?(?:props|slots)|__svelte|@sveltejs\//,
  },
]) {
  check(
    `the site of the project is React only: no ${label} in its manifest, its config or its build, and its pages show the ${label} source`,
    () => {
      const template = join(ROOT, "template");
      const manifest = readFileSync(join(template, "package.json"), "utf8");
      assert(!packages.test(manifest), `the manifest of the template names ${label}`);
      assert(
        !integration.test(readFileSync(join(template, "astro.config.ts"), "utf8")),
        `the Astro config of the template has the ${label} integration`,
      );
      const built = listFiles(join(OWN, "_astro")).filter((file) =>
        new RegExp(name, "i").test(basename(file)),
      );
      assert(built.length === 0, `${label} files in the build: ${built.join(", ")}`);
      const own = listFiles(OWN);
      const sources = own.filter((file) => file.endsWith(`.${name}`));
      assert(sources.length === 0, `${label} files in the build: ${sources.join(", ")}`);
      const withRuntime = own
        .filter((file) => file.endsWith(".js"))
        .filter((file) => runtime.test(readFileSync(file, "utf8")));
      assert(
        withRuntime.length === 0,
        `a script carries the ${label} runtime: ${withRuntime.join(", ")}`,
      );
      const page = readFileSync(join(OWN, "components", "tone-badge", "index.html"), "utf8");
      assert(
        page.includes(`id="${name}"`) && page.includes("<details"),
        `the page shows no ${label} section`,
      );
      assert(
        !new RegExp(`<script[^>]+src="[^"]*${name}`, "i").test(page),
        `the page loads a script named after ${label}`,
      );
    },
  );
}
check("the site of the project makes no request to another host from a component page", () => {
  const html = readFileSync(join(OWN, "components", "stat-row", "index.html"), "utf8");
  const hosts = [...html.matchAll(/(?:src|href)="(https?:\/\/[^"]+)"/g)].map((match) => match[1]);
  // The site of the project sets its own analytics (template/sitekit.config.json), so its noscript frame is the one
  // request to another host that is allowed, and only the frame of the container that the config names.
  const { analytics } = JSON.parse(
    readFileSync(join(ROOT, "template", "sitekit.config.json"), "utf8"),
  );
  const allowed =
    analytics?.provider === "gtm"
      ? [`https://www.googletagmanager.com/ns.html?id=${analytics.id}`]
      : [];
  const foreign = hosts.filter(
    (url) =>
      !allowed.includes(url) &&
      !/^https:\/\/(github\.com\/(miguelcolmenares|demo)|miguelcolmenares\.com)\//.test(url),
  );
  assert(foreign.length === 0, `links to: ${foreign.join(", ")}`);
  assert(!/<script[^>]+src="https?:/.test(html), "a script is loaded from another host");
});

console.log("5d/6 A generated site with a nav and footer links, for the base on links");
// The default site has no `nav` and no `footer.links`, and the other specs read its default menu. A second build of the
// same site, with both keys set, is served on the port after the one of the project site. The config is put back.
const NAV_SITE = join(WORK, "nav-site");
const savedConfig = readFileSync(configPath, "utf8");
const withLinks = JSON.parse(savedConfig);
withLinks.nav = [
  { label: "Guide", href: "/docs/getting-started/" },
  { label: "Written with the base", href: "/widget/tutorials/" },
  { label: "Blog", href: "https://blog.widget.example" },
  { label: "Contact", href: "mailto:team@widget.example" },
  { label: "Top", href: "#main" },
];
// The tutorials collection starts without the docs menu in this build (`collections[].menu`), and the others keep it.
// e2e/specs/docs-menu-default.spec.ts drives both from the cold visit, the saved "shown" and the saved "hidden".
assert(withLinks.collections[1]?.id === "tutorials", "the second collection is not tutorials");
withLinks.collections[1].menu = "hidden";
// A picture of the owner's own, as an address: the page names this address.
withLinks.site.image = "https://cdn.widget.example/card.png";
withLinks.footer = {
  links: [
    { label: "Status", href: "/changelog/" },
    { label: "Footer with the base", href: "/widget/examples/" },
    { label: "Status page", href: "https://status.widget.example" },
    { label: "Footer contact", href: "mailto:status@widget.example" },
    // Two icons: a lucide name, and a logo of the site's own brands folder (brands/mark.svg, see above).
    { label: "Changelog feed", href: "/changelog/", icon: "rss" },
    { label: "Our mark", href: "https://mark.widget.example", icon: "brand:custom/mark" },
    // A link to another site that opens in a new tab: the flag, as the repository link has it.
    { label: "Marketplace", href: "https://marketplace.widget.example/widget", external: true },
  ],
};
writeFileSync(configPath, JSON.stringify(withLinks, null, 2));
try {
  runLoud("npm", ["run", "build", "--", "--outDir", NAV_SITE], {
    cwd: SITE,
    env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" },
  });
} finally {
  writeFileSync(configPath, savedConfig);
}
check(
  "a collection with menu hidden gives its pages the default in the head script, and the others shown",
  () => {
    const menuOf = (route) => {
      const html = readFileSync(join(NAV_SITE, route, "index.html"), "utf8");
      return /const menu = "(shown|hidden)";/.exec(html)?.[1];
    };
    assert(
      menuOf("tutorials/first-steps") === "hidden",
      `tutorials: ${menuOf("tutorials/first-steps")}`,
    );
    assert(menuOf("docs/guide") === "shown", `docs: ${menuOf("docs/guide")}`);
    assert(menuOf("changelog") === "shown", `changelog: ${menuOf("changelog")}`);
    // The index of a collection has no sidebar, so it has no script for one.
    const index = readFileSync(join(NAV_SITE, "tutorials", "index.html"), "utf8");
    assert(!/const menu = /.test(index), "the index of a collection carries the menu script");
  },
);
check("a site with site.image links that picture, with a large card", () => {
  const html = readFileSync(join(NAV_SITE, "index.html"), "utf8");
  assert(
    html.includes('<meta property="og:image" content="https://cdn.widget.example/card.png">'),
    "og:image is not the configured address",
  );
  assert(!html.includes("og:image:width"), "a width was given for a picture of unknown size");
  assert(html.includes('<meta name="twitter:card" content="summary_large_image">'), "twitter:card");
});
check("a path of nav and footer.links gets the base, and the other links are not changed", () => {
  const html = readFileSync(join(NAV_SITE, "index.html"), "utf8");
  for (const href of [
    "/widget/docs/getting-started/",
    "/widget/tutorials/",
    "/widget/changelog/",
    "/widget/examples/",
    "https://blog.widget.example",
    "mailto:team@widget.example",
  ]) {
    assert(html.includes(`href="${href}"`), `no link to ${href}`);
  }
  assert(!html.includes('href="/docs/getting-started/"'), "a nav path was left without the base");
  assert(html.includes('class="lucide lucide-rss size-4"'), "the footer link draws no lucide icon");
  assert(!html.includes("/widget/widget/"), "a path that had the base got it twice");
});

console.log("5d/6 Analytics: one provider in the head, or none at all");
// The default site has no `analytics` key, so it has no script, no request and no cookie from a provider. Two more builds
// of the same site set one provider each, and the config is put back after each one.
const GTM_SITE = join(WORK, "analytics-gtm");
const GA4_SITE = join(WORK, "analytics-ga4");
for (const [analytics, outDir] of [
  [{ provider: "gtm", id: "GTM-ABC1234" }, GTM_SITE],
  [{ provider: "ga4", id: "G-ABC1234" }, GA4_SITE],
]) {
  const withAnalytics = JSON.parse(savedConfig);
  withAnalytics.analytics = analytics;
  writeFileSync(configPath, JSON.stringify(withAnalytics, null, 2));
  try {
    runLoud("npm", ["run", "build", "--", "--outDir", outDir], {
      cwd: SITE,
      env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" },
    });
  } finally {
    writeFileSync(configPath, savedConfig);
  }
}
check("a site without the analytics key has no provider in any page, and no cookie", () => {
  const pages = listFiles(dist).filter((file) => file.endsWith(".html"));
  assert(pages.length > 0, "no page was built");
  for (const page of pages) {
    const html = readFileSync(page, "utf8");
    assert(
      !/googletagmanager|gtag\(|\bGTM-|\bG-[A-Z0-9]|<noscript><iframe/.test(html),
      `a provider is in ${page}`,
    );
  }
});
check(
  "gtm writes the head script with the container, and the noscript frame right after body",
  () => {
    const html = readFileSync(join(GTM_SITE, "index.html"), "utf8");
    assert(html.includes('"GTM-ABC1234"'), "the container ID is not in the head script");
    assert(html.includes("https://www.googletagmanager.com/gtm.js?id="), "no gtm.js loader");
    assert(
      html.includes(
        '<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-ABC1234"',
      ),
      "no noscript frame for the container",
    );
    assert(/<body>\s*<noscript>/.test(html), "the noscript frame is not the first thing in body");
    assert(!html.includes("gtag/js"), "gtm writes the gtag.js snippet of GA4 as well");
  },
);
check("ga4 writes the gtag.js snippet with the measurement ID, and no Tag Manager", () => {
  const html = readFileSync(join(GA4_SITE, "index.html"), "utf8");
  assert(
    html.includes("https://www.googletagmanager.com/gtag/js?id=G-ABC1234"),
    "no gtag.js loader with the measurement ID",
  );
  assert(html.includes('"G-ABC1234"'), "the measurement ID is not in the config call");
  assert(!html.includes("gtm.js?id="), "ga4 writes the Tag Manager loader as well");
  assert(
    html.includes("window.gtag = function"),
    "gtag is not global, so the site cannot send events",
  );
  assert(!html.includes("<noscript><iframe"), "ga4 writes the Tag Manager noscript frame");
});
check("check fails on an id of the other provider, and names the key", () => {
  const broken = JSON.parse(savedConfig);
  broken.analytics = { provider: "ga4", id: "GTM-ABC1234" };
  writeFileSync(configPath, JSON.stringify(broken, null, 2));
  let message = "";
  try {
    sitekit(["check"]);
  } catch (error) {
    message = String(error.stderr ?? error.message);
  } finally {
    writeFileSync(configPath, savedConfig);
  }
  assert(/analytics\.id/.test(message) && /"G-"/.test(message), `got: ${message}`);
});

console.log("5d/6 A packed consumer with a long name and five navigation collections");
const HEADER_SITE = join(WORK, "header-site");
const headerConfig = JSON.parse(savedConfig);
headerConfig.site.name = "Practical Atlas Library";
headerConfig.nav = [
  { label: "Guides", href: "/docs/" },
  { label: "Examples", href: "/tutorials/" },
  { label: "Patterns", href: "/examples/" },
  { label: "Reference", href: "/reference/" },
  { label: "Changes", href: "/changes/" },
];
for (const id of ["reference", "changes"]) {
  write(
    join(REPO, `header-${id}/overview.md`),
    `---\ntitle: ${id}\ndescription: Navigation sizing fixture.\n---\n\nGeneric fixture content.\n`,
  );
  headerConfig.collections.push({ id, label: id, dir: `../header-${id}` });
}
writeFileSync(configPath, JSON.stringify(headerConfig, null, 2));
try {
  runLoud("npm", ["run", "build", "--", "--outDir", HEADER_SITE], {
    cwd: SITE,
    env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" },
  });
} finally {
  writeFileSync(configPath, savedConfig);
}
check("the packed header fixture preserves its complete names and navigation", () => {
  const html = readFileSync(join(HEADER_SITE, "index.html"), "utf8");
  assert(html.includes(headerConfig.site.name), "the header fixture lost its full name");
  for (const link of headerConfig.nav)
    assert(html.includes(`href="/widget${link.href}"`), "a header destination is missing");
});

console.log("5e/6 Recipes: extend a site made by init (docs/extend-*.md)");
// Each recipe of "Extending your site" is a folder in e2e/recipes/, applied here to a site made by `init` and then built,
// checked and driven by e2e/specs/recipes.spec.ts. The commands a page names are run below with the real CLI.
const RECIPE_REPO = join(WORK, "recipes-repo");
const RECIPE_SITE = join(RECIPE_REPO, "site");
const recipeKit = (args, options = {}) =>
  run("node", [CLI, ...args], { cwd: RECIPE_REPO, ...options });
const recipeKitLoose = (args) => capture("node", [CLI, ...args], { cwd: RECIPE_REPO });
const recipeConfigPath = join(RECIPE_SITE, "sitekit.config.json");

/** A repository with a project in it and no site yet: the same one for every site the recipes are applied to. */
function writeRecipeProject(repository, name) {
  mkdirSync(repository, { recursive: true });
  run("git", ["init", "-q", "-b", "main"], { cwd: repository });
  run("git", ["remote", "add", "origin", `https://github.com/demo/${name}.git`], {
    cwd: repository,
  });
  write(
    join(repository, "package.json"),
    JSON.stringify({
      name,
      version: "1.0.0",
      description: "A project that extends its documentation site.",
      license: "MIT",
    }),
  );
  write(
    join(repository, "README.md"),
    `# ${name[0].toUpperCase()}${name.slice(1)}\n\nA project that extends its documentation site.\n`,
  );
  write(join(repository, "LICENSE"), "MIT License\n");
  write(
    join(repository, "CHANGELOG.md"),
    "# Changelog\n\n## [1.0.0] - 2026-10-28\n\n### Added\n\n- Everything.\n",
  );
  write(
    join(repository, "docs", "getting-started.md"),
    "# Getting started\n\nInstall the package and use it.\n",
  );
  write(
    join(repository, "examples", "basic", "README.md"),
    "# Basic example\n\nThe smallest example.\n",
  );
}

writeRecipeProject(RECIPE_REPO, "recipes");
recipeKit(["init"]);
const recipeConfig = JSON.parse(readFileSync(recipeConfigPath, "utf8"));
recipeConfig.deploy.repositoryVisibility = "public";
writeFileSync(recipeConfigPath, `${JSON.stringify(recipeConfig, null, 2)}\n`);
const manifestBefore = readManifests(RECIPE_SITE);
const commitRecipes = (message) => {
  gitIn(RECIPE_REPO, ["add", "-A"]);
  gitIn(RECIPE_REPO, ["commit", "-q", "-m", message], "2026-10-28T12:00:00Z");
};
commitRecipes("A site made by init");

const STAT_ROW = join(RECIPE_SITE, "src", "presentation", "components", "site", "stat-row.tsx");
check(
  "component: add restores a component that was deleted, and keeps it once you changed it",
  () => {
    rmSync(STAT_ROW);
    assert(/stat-row\.tsx/.test(recipeKit(["add", "stat-row"])), "add did not write stat-row.tsx");
    assert(
      readFileSync(STAT_ROW, "utf8").includes("text-fg-bright"),
      "the restored file is not the kit's",
    );
    applyRecipe("component", RECIPE_REPO);
    const edited = readFileSync(STAT_ROW, "utf8");
    assert(edited.includes("wrap-anywhere text-brand"), "the change was not applied");
    const kept = recipeKit(["add", "stat-row"]);
    assert(/you changed it, kept; use --force to replace/.test(kept), `got: ${kept}`);
    assert(readFileSync(STAT_ROW, "utf8") === edited, "add overwrote the change");
  },
);
check(
  "component: sitekit upgrade keeps the edited file and says why, and writes nothing else",
  () => {
    commitRecipes("Change StatRow");
    const output = recipeKit(["upgrade"]);
    assert(
      output.includes(
        "= site/src/presentation/components/site/stat-row.tsx (you changed it, the kit did not, kept)",
      ),
      `got: ${output}`,
    );
    assert(/0 replaced, 0 added, 1 kept, 0 to merge/.test(output), `got: ${output}`);
    assert(
      readFileSync(STAT_ROW, "utf8").includes("wrap-anywhere text-brand"),
      "upgrade lost the change",
    );
    assert(
      run("git", ["status", "--porcelain"], { cwd: RECIPE_REPO }).trim() === "",
      "upgrade wrote",
    );
  },
);

for (const name of [
  "tool-page",
  "collection",
  "brand-and-layout",
  "safe-build",
  "tokens",
  "demo-previews",
]) {
  applyRecipe(name, RECIPE_REPO);
}
check(
  "recipes: they add no package to the site, except the ones they declare from the closed list",
  () => {
    const declared = Object.assign(
      {},
      ...sharedSiteRecipes().map((name) => declaredPackages(name)),
    );
    const verdict = manifestVerdict(manifestBefore, readManifests(RECIPE_SITE), declared);
    assert(verdict.ok, verdict.problems.join("\n"));
  },
);
check(
  "recipes: the site with every recipe applied depends on no sitekit package and on no private registry",
  () => {
    const problems = independenceProblems(readManifests(RECIPE_SITE).text);
    assert(problems.length === 0, problems.join("; "));
  },
);
check(
  "recipes: a recipe that declares a package of the closed list gets it from the public registry, and one outside it is refused",
  () => {
    // A throwaway site that has only the manifests of the one `init` made, and two recipes of its own.
    const PACKAGES_REPO = join(WORK, "packages-recipe");
    const TEST_RECIPES = join(PACKAGES_REPO, "recipes");
    const TEST_SITE = join(PACKAGES_REPO, "site");
    mkdirSync(TEST_SITE, { recursive: true });
    for (const file of ["package.json", "package-lock.json"]) {
      write(join(TEST_SITE, file), readFileSync(join(SITE, file), "utf8"));
    }
    const declare = (recipe, dependencies) =>
      write(join(TEST_RECIPES, recipe, "packages.json"), JSON.stringify({ dependencies }));
    declare("with-vue", { vue: "^3.5.24" });
    declare("with-left-pad", { "left-pad": "^1.3.0" });
    const before = readManifests(TEST_SITE);
    // The lock file is enough here: `npm ci` installs the packages for the build of the real recipes.
    const install = (folder, packages) => installPackages(folder, packages, { lockOnly: true });

    let message = "";
    try {
      applyRecipe("with-left-pad", PACKAGES_REPO, { recipesDir: TEST_RECIPES, install });
    } catch (error) {
      message = error.message;
    }
    assert(/"left-pad" is not in the closed list/.test(message), `got: ${message}`);
    assert(
      manifestVerdict(before, readManifests(TEST_SITE)).ok,
      "a refused recipe changed the manifests",
    );

    applyRecipe("with-vue", PACKAGES_REPO, { recipesDir: TEST_RECIPES, install });
    const after = readManifests(TEST_SITE);
    const verdict = manifestVerdict(before, after, declaredPackages("with-vue", TEST_RECIPES));
    assert(verdict.ok, verdict.problems.join("\n"));
    assert(after.packageJson.dependencies.vue, "vue is not in dependencies");
    assert(
      !manifestVerdict(before, after).ok,
      "the verdict accepted a package that the recipe did not declare",
    );
    const problems = independenceProblems(after.text);
    assert(problems.length === 0, problems.join("; "));
  },
);
check("recipes: the merged config is the one of the site, with the keys the recipes add", () => {
  const merged = JSON.parse(readFileSync(recipeConfigPath, "utf8"));
  assert(
    merged.collections.map((c) => c.id).join() === "docs,examples,notes",
    `collections: ${merged.collections.map((c) => c.id)}`,
  );
  assert(merged.stats?.length === 3, `stats: ${JSON.stringify(merged.stats)}`);
  assert(merged.features?.at(-1)?.icon === "brand:custom/compass", "the custom logo is missing");
  assert(merged.anonymize?.denyPatterns?.length === 1, "the deny pattern is missing");
});

check(
  "tokens: the CSS is out of date until npm run build:tokens, then it follows tokens.json",
  () => {
    const stale = capture("npm", ["run", "build:tokens", "--", "--check"], { cwd: RECIPE_SITE });
    assert(stale.status === 1, `--check exited with ${stale.status}, not 1`);
    assert(/tokens\.css is out of date/.test(stale.stderr), `got: ${stale.stderr}`);
    run("npm", ["run", "build:tokens"], { cwd: RECIPE_SITE });
    const css = readFileSync(join(RECIPE_SITE, "src", "styles", "tokens.css"), "utf8");
    assert(
      css.includes("--sk-accent: #2dd4bf;") && css.includes("--sk-accent: #0b5f59;"),
      "no accent",
    );
    run("npm", ["run", "build:tokens", "--", "--check"], { cwd: RECIPE_SITE });
  },
);
check(
  "tokens: the contrast script passes for the new accent and names the pair of a bad one",
  () => {
    const good = run("node", ["scripts/check-contrast.mjs"], { cwd: RECIPE_SITE });
    assert(/^102 pairs reach the contrast they need\./.test(good), `got: ${good}`);
    const file = join(RECIPE_SITE, "design", "tokens.json");
    const original = readFileSync(file, "utf8");
    try {
      writeFileSync(
        file,
        original.replace('"accent-strong": "#0f766e"', '"accent-strong": "#6d28d9"'),
      );
      const bad = capture("node", ["scripts/check-contrast.mjs"], { cwd: RECIPE_SITE });
      assert(bad.status === 1, `exited with ${bad.status}, not 1`);
      assert(
        /dark: accent-strong #6d28d9 on surface-3 #1c1c21 is 2\.39:1/.test(bad.stderr),
        bad.stderr,
      );
    } finally {
      writeFileSync(file, original);
    }
  },
);

check("collection: a page that no group lists fails check, and says how to fix it", () => {
  const draft = join(RECIPE_REPO, "notes", "draft.md");
  writeFileSync(draft, "# Draft\n\nNot in a group yet.\n");
  const failed = recipeKitLoose(["check"]);
  rmSync(draft);
  assert(failed.status === 1, `check exited with ${failed.status}, not 1`);
  assert(
    /draft is in no group of "Notes"\. Add it to a group, or remove the groups to sort by name\./.test(
      failed.stderr,
    ),
    failed.stderr,
  );
});
check(
  "safe build: a pattern of the config makes check fail on a leak, masked, until it is allowed",
  () => {
    const page = join(RECIPE_REPO, "docs", "ticket.md");
    writeFileSync(page, "# Ticket\n\nThe fix is tracked in ACME-1042.\n");
    const configText = readFileSync(recipeConfigPath, "utf8");
    try {
      const failed = recipeKitLoose(["check"]);
      assert(failed.status === 1, `check exited with ${failed.status}, not 1`);
      assert(/docs\/ticket\.md: deny-pattern-1 \(high\) "ACM…"/.test(failed.stderr), failed.stderr);
      assert(!failed.stderr.includes("ACME-1042"), "the match was printed");
      const allowed = JSON.parse(configText);
      allowed.anonymize.allow = ["ACME-1042"];
      writeFileSync(recipeConfigPath, JSON.stringify(allowed, null, 2));
      assert(/Safe to publish/.test(recipeKit(["check"])), "allow did not accept the text");
    } finally {
      writeFileSync(recipeConfigPath, configText);
      rmSync(page);
    }
  },
);
check("recipes: check passes on the site with every recipe applied", () => {
  assert(/Safe to publish/.test(recipeKit(["check"])), "not safe");
});

runLoud("npm", ["ci", "--no-audit", "--no-fund"], { cwd: RECIPE_SITE });
runLoud("npm", ["run", "build"], {
  cwd: RECIPE_SITE,
  env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" },
});
check(
  "recipes: the site builds, passes check --dist, and carries every page of the recipes",
  () => {
    const built = (path) => join(RECIPE_SITE, "dist", path, "index.html");
    for (const path of ["configurator", "notes", "notes/welcome", "examples/basic", "docs"]) {
      assert(existsSync(built(path)), `missing ${path}`);
    }
    assert(
      /Safe to publish/.test(recipeKit(["check", "--dist", "site/dist"])),
      "check --dist failed",
    );
    assert(
      existsSync(join(RECIPE_SITE, "dist/demo-assets/counter/index.html")),
      "missing packed consumer preview",
    );
    assert(
      existsSync(join(RECIPE_SITE, "dist/demo-assets/counter/counter.js")),
      "missing packed consumer script",
    );
    assert(
      !existsSync(join(RECIPE_SITE, "dist/demo-assets/counter/source.php")),
      "server source was published as an executable URL",
    );
    const previewPage = readFileSync(built("docs/prebuilt-counter"), "utf8");
    assert(
      previewPage.includes("/recipes/demo-assets/counter/index.html"),
      "preview lost the site base",
    );
    assert(previewPage.includes('sandbox="allow-scripts"'), "preview sandbox changed");
  },
);
console.log("5e/6 Recipes that add a framework: each one on a site of its own");
// A recipe that adds a framework changes `integrations` in astro.config.ts, so it is not applied to the site above (see
// OWN_SITE_RECIPES in recipes.mjs). Each one gets a repository of its own, which a Playwright server serves
// (e2e/playwright.config.ts) and the group `recipe <name>` of e2e/specs/recipes.spec.ts drives.
// For each one: the repository it is built in, what its page has in the HTML, the sign of the framework's runtime in a file of
// the build (the home page must load no such file). Each one also runs the upgrade checks of #133 and #145.
const OWN_SITES = {
  "vue-island": {
    repository: "vue-site",
    framework: "Vue",
    extension: ".vue",
    integration: "vue()",
    count: /data-vue-count[^>]*>Count: 3</,
    island: /component-url="[^"]*vue-counter\.[^"]*\.js"/,
    isRuntime: (file) => /vue|runtime-core/i.test(file),
  },
  "svelte-island": {
    repository: "svelte-site",
    framework: "Svelte",
    extension: ".svelte",
    integration: "svelte()",
    count: /data-svelte-count[^>]*>Count: 3</,
    island: /component-url="[^"]*svelte-counter\.[^"]*\.js"/,
    // The runtime chunk is called `client.<hash>.js`, like the one of React, so its text tells it apart.
    isRuntime: (file, text) => text.includes("svelte.dev/e/hydration_mismatch"),
  },
};
/**
 * The upgrade checks of #133 and #145 on a site that added frameworks: `name` labels the checks, `declared` is { package: range }
 * of what the recipes added, `integrations` the calls in `astro.config.ts` (`vue()`), and `before` the manifests of the site as
 * `init` made it. `kit` runs the CLI in the repository.
 */
function upgradeChecks(name, { repository, siteFolder, kit, before, declared, integrations }) {
  // The site has edited three files of the kit: package.json, package-lock.json and astro.config.ts. An upgrade must keep them
  // when the kit did not change them, and leave them as they are, with the kit's version next to them, when it did (#133).
  const KIT_FILES_EDITED = ["package.json", "package-lock.json", "astro.config.ts"];
  const repositoryText = () =>
    Object.fromEntries(
      listFiles(repository)
        .filter((file) => !/[\\/](\.git|node_modules|dist|\.astro)[\\/]/.test(file))
        .map((file) => [file.slice(repository.length + 1), readFileSync(file, "utf8")]),
    );
  const beforeUpgrade = repositoryText();
  check(
    `${name}: sitekit upgrade --dry-run keeps the three files, has nothing to merge and writes nothing`,
    () => {
      const out = kit(["upgrade", "--dry-run"]);
      assert(/3 kept, 0 to merge/.test(out), `got: ${out}`);
      assert(!out.includes(".sitekit-new"), `got: ${out}`);
      assert(
        JSON.stringify(repositoryText()) === JSON.stringify(beforeUpgrade),
        "a dry run changed the repository",
      );
    },
  );
  check(
    `${name}: an upgrade from an earlier kit leaves the three files to merge, and the site keeps its packages and its integration`,
    () => {
      // A lock that records the three files as an earlier kit wrote them: the kit has changed them since, and so has the site.
      const lockFile = join(siteFolder, ".sitekit.json");
      const lock = JSON.parse(readFileSync(lockFile, "utf8"));
      for (const path of KIT_FILES_EDITED) {
        lock.files[path] = createHash("sha256").update(`an earlier ${path}`).digest("hex");
      }
      writeFileSync(lockFile, `${JSON.stringify(lock, null, 2)}\n`);
      const out = kit(["upgrade", "--apply"]);
      assert(/0 kept, 3 to merge/.test(out), `got: ${out}`);
      assert(
        /run `npm install` in site\//.test(out),
        "the report does not say that npm install comes next",
      );
      const after = repositoryText();
      for (const path of KIT_FILES_EDITED) {
        assert(after[`site/${path}`] === beforeUpgrade[`site/${path}`], `${path} was changed`);
        assert(`site/${path}.sitekit-new` in after, `no ${path}.sitekit-new`);
        // The kit's version has none of the packages the site added (the lock names them as node_modules/<name>).
        const theirs = after[`site/${path}.sitekit-new`];
        for (const added of Object.keys(declared)) {
          assert(
            !theirs.includes(`"${added}"`) && !theirs.includes(`node_modules/${added}"`),
            `${path}.sitekit-new has ${added}, so it is not the kit's`,
          );
        }
      }
      for (const [path, text] of Object.entries(beforeUpgrade)) {
        if (!path.endsWith(".sitekit.json")) assert(after[path] === text, `${path} was changed`);
      }
      const verdict = manifestVerdict(before, readManifests(siteFolder), declared);
      assert(verdict.ok, verdict.problems.join("\n"));
      for (const integration of integrations) {
        assert(
          after["site/astro.config.ts"].includes(integration),
          `${integration} is gone from astro.config.ts`,
        );
      }
    },
  );
}

check(
  "framework recipes: each one has a site here, and every site here is a recipe that has one",
  () => {
    assert(
      JSON.stringify(Object.keys(OWN_SITES).sort()) ===
        JSON.stringify([...OWN_SITE_RECIPES].sort()),
      `OWN_SITES has ${Object.keys(OWN_SITES)}, OWN_SITE_RECIPES has ${OWN_SITE_RECIPES}`,
    );
  },
);
for (const [name, own] of Object.entries(OWN_SITES)) {
  const repositoryName = own.repository;
  const repository = join(WORK, `${repositoryName}-repo`);
  const siteFolder = join(repository, "site");
  const ownKit = (args) => run("node", [CLI, ...args], { cwd: repository });
  writeRecipeProject(repository, repositoryName);
  ownKit(["init"]);
  const ownConfigPath = join(siteFolder, "sitekit.config.json");
  const ownConfig = JSON.parse(readFileSync(ownConfigPath, "utf8"));
  ownConfig.deploy.repositoryVisibility = "public";
  writeFileSync(ownConfigPath, `${JSON.stringify(ownConfig, null, 2)}\n`);
  const ownBefore = readManifests(siteFolder);
  gitIn(repository, ["add", "-A"]);
  gitIn(repository, ["commit", "-q", "-m", "A site made by init"], "2026-10-28T12:00:00Z");

  applyRecipe(name, repository);
  check(`${name}: the packages it declares are the only change to the manifests`, () => {
    const declared = declaredPackages(name);
    assert(Object.keys(declared).length > 0, "the recipe declares no package");
    const verdict = manifestVerdict(ownBefore, readManifests(siteFolder), declared);
    assert(verdict.ok, verdict.problems.join("\n"));
  });
  check(`${name}: the site depends on no sitekit package and on no private registry`, () => {
    const problems = independenceProblems(readManifests(siteFolder).text);
    assert(problems.length === 0, problems.join("; "));
  });
  upgradeChecks(name, {
    repository,
    siteFolder,
    kit: ownKit,
    before: ownBefore,
    declared: declaredPackages(name),
    integrations: [own.integration],
  });
  check(`${name}: sitekit check passes`, () => {
    assert(/Safe to publish/.test(ownKit(["check"])), "not safe");
  });

  runLoud("npm", ["ci", "--no-audit", "--no-fund"], { cwd: siteFolder });
  check(
    `${name}: npm run check (astro check) accepts the ${own.extension} import and finds no error`,
    () => {
      const result = capture("npm", ["run", "check"], {
        cwd: siteFolder,
        env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" },
      });
      assert(result.status === 0, `exited with ${result.status}\n${result.stdout}${result.stderr}`);
      assert(/- 0 errors/.test(result.stdout), `got: ${result.stdout}`);
    },
  );
  runLoud("npm", ["run", "build"], {
    cwd: siteFolder,
    env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" },
  });
  check(`${name}: the site builds, and the page has the island rendered on the server`, () => {
    const page = join(siteFolder, "dist", name, "index.html");
    assert(existsSync(page), `missing ${name}/index.html`);
    const html = readFileSync(page, "utf8");
    assert(own.count.test(html), "the island is not in the HTML");
    assert(html.includes("named slot of the island"), "the slot is not in the HTML");
    assert(own.island.test(html), `no ${own.framework} island on the page`);
    assert(/component-export="CommandBox"/.test(html), "no React island on the page");
  });
  check(`${name}: a page with no ${own.framework} island carries no ${own.framework} file`, () => {
    const dist = join(siteFolder, "dist");
    const text = (file) => readFileSync(join(dist, file), "utf8");
    const home = text("index.html");
    const files = [...home.matchAll(/_astro\/[^"'\s)]+\.js/g)].map((match) => match[0]);
    assert(files.length > 0, "the home page has no script to look at");
    assert(
      files.every((file) => !own.isRuntime(file, text(file))),
      `the home page loads a ${own.framework} file: ${files}`,
    );
    // The same test finds the runtime in the build, so the empty list above means something.
    const built = listFiles(join(dist, "_astro"))
      .filter((file) => file.endsWith(".js"))
      .map((file) => file.slice(dist.length + 1));
    assert(
      built.some((file) => own.isRuntime(file, text(file))),
      `no file of the build is recognised as the ${own.framework} runtime`,
    );
  });
  check(`${name}: check --dist passes on the build`, () => {
    assert(/Safe to publish/.test(ownKit(["check", "--dist", "site/dist"])), "check --dist failed");
  });
}

console.log("5e/6 One site with React, Vue and Svelte: the combination of the two recipes");
// The two recipes of the sites above, applied to one site (`applyCombination`, see COMBINATIONS in recipes.mjs): the guides keep
// a diff of `astro.config.ts` against the file of the kit, so the second one is replaced by the diff in e2e/combinations/. The
// page `three-frameworks` has one island of each framework. e2e/specs/recipes.spec.ts (group `three frameworks`) drives the site.
const COMBINATION = "svelte-and-vue";
const THREE_RECIPES = COMBINATIONS[COMBINATION] ?? [];
const threeName = "three-site";
const threeRepository = join(WORK, `${threeName}-repo`);
const threeFolder = join(threeRepository, "site");
const threeKit = (args) => run("node", [CLI, ...args], { cwd: threeRepository });
// The sign of each runtime in a file of the build: a chunk is called `client.<hash>.js` for React and for Svelte, so the name tells nothing.
const RUNTIME_SIGNS = {
  React: "__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE",
  Vue: "__VUE_SSR_SETTERS__",
  Svelte: "svelte.dev/e/hydration_mismatch",
};
check(
  "the combinations: there is one, and each recipe of it is a recipe that has a site here",
  () => {
    assert(JSON.stringify(Object.keys(COMBINATIONS)) === JSON.stringify([COMBINATION]), "changed");
    assert(THREE_RECIPES.length > 1, `${COMBINATION} has ${THREE_RECIPES}`);
    for (const recipe of THREE_RECIPES) assert(recipe in OWN_SITES, `${recipe} has no site here`);
  },
);
writeRecipeProject(threeRepository, threeName);
threeKit(["init"]);
const threeConfigPath = join(threeFolder, "sitekit.config.json");
const threeConfig = JSON.parse(readFileSync(threeConfigPath, "utf8"));
threeConfig.deploy.repositoryVisibility = "public";
writeFileSync(threeConfigPath, `${JSON.stringify(threeConfig, null, 2)}\n`);
const threeBefore = readManifests(threeFolder);
gitIn(threeRepository, ["add", "-A"]);
gitIn(threeRepository, ["commit", "-q", "-m", "A site made by init"], "2026-10-28T12:00:00Z");

applyCombination(COMBINATION, threeRepository);
const threeDeclared = Object.assign({}, ...THREE_RECIPES.map((recipe) => declaredPackages(recipe)));
check(`${COMBINATION}: the packages of both recipes are the only change to the manifests`, () => {
  assert(Object.keys(threeDeclared).length === 4, `declared: ${Object.keys(threeDeclared)}`);
  const verdict = manifestVerdict(threeBefore, readManifests(threeFolder), threeDeclared);
  assert(verdict.ok, verdict.problems.join("\n"));
});
check(`${COMBINATION}: the site depends on no sitekit package and on no private registry`, () => {
  const problems = independenceProblems(readManifests(threeFolder).text);
  assert(problems.length === 0, problems.join("; "));
});
check(`${COMBINATION}: astro.config.ts has the three integrations once each`, () => {
  const config = readFileSync(join(threeFolder, "astro.config.ts"), "utf8");
  assert(
    config.includes("integrations: [react(), svelte(), vue(), sitemap(), reportFindings()],"),
    "the line of integrations is not the one of the three",
  );
  assert((config.match(/integrations:/g) ?? []).length === 1, "more than one line of integrations");
});
upgradeChecks(COMBINATION, {
  repository: threeRepository,
  siteFolder: threeFolder,
  kit: threeKit,
  before: threeBefore,
  declared: threeDeclared,
  integrations: THREE_RECIPES.map((recipe) => OWN_SITES[recipe].integration),
});
check(`${COMBINATION}: sitekit check passes`, () => {
  assert(/Safe to publish/.test(threeKit(["check"])), "not safe");
});
runLoud("npm", ["ci", "--no-audit", "--no-fund"], { cwd: threeFolder });
check(`${COMBINATION}: npm run check (astro check) finds no error`, () => {
  const result = capture("npm", ["run", "check"], {
    cwd: threeFolder,
    env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" },
  });
  assert(result.status === 0, `exited with ${result.status}\n${result.stdout}${result.stderr}`);
  assert(/- 0 errors/.test(result.stdout), `got: ${result.stdout}`);
});
runLoud("npm", ["run", "build"], {
  cwd: threeFolder,
  env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" },
});
const threeDist = join(threeFolder, "dist");
const threePage = (route) => readFileSync(join(threeDist, route, "index.html"), "utf8");
const threeScript = (file) => readFileSync(join(threeDist, file), "utf8");
check(`${COMBINATION}: the page has an island of each framework, rendered on the server`, () => {
  const html = threePage("three-frameworks");
  for (const recipe of THREE_RECIPES) {
    const own = OWN_SITES[recipe];
    assert(own.count.test(html), `the ${own.framework} island is not in the HTML`);
    assert(own.island.test(html), `no ${own.framework} island on the page`);
  }
  assert(/component-export="CommandBox"/.test(html), "no React island on the page");
});
check(
  `${COMBINATION}: a page with no island references no file of any of the three runtimes`,
  () => {
    const html = threePage("docs/getting-started");
    assert(!html.includes("<astro-island "), "the page has an island");
    const files = [...html.matchAll(/_astro\/[^"'\s)]+\.js/g)].map((match) => match[0]);
    for (const file of files) {
      for (const [framework, sign] of Object.entries(RUNTIME_SIGNS)) {
        assert(!threeScript(file).includes(sign), `the page loads a ${framework} file: ${file}`);
      }
    }
  },
);
check(`${COMBINATION}: each of the three runtimes is in the build, in a file of its own`, () => {
  const built = listFiles(join(threeDist, "_astro")).filter((file) => file.endsWith(".js"));
  for (const [framework, sign] of Object.entries(RUNTIME_SIGNS)) {
    const holders = built.filter((file) => readFileSync(file, "utf8").includes(sign));
    assert(holders.length > 0, `no file of the build is recognised as the ${framework} runtime`);
    for (const [other, otherSign] of Object.entries(RUNTIME_SIGNS)) {
      if (other === framework) continue;
      assert(
        holders.every((file) => !readFileSync(file, "utf8").includes(otherSign)),
        `a file has the runtimes of ${framework} and ${other}`,
      );
    }
  }
});
check(`${COMBINATION}: check --dist passes on the build`, () => {
  assert(/Safe to publish/.test(threeKit(["check", "--dist", "site/dist"])), "check --dist failed");
});

console.log("5h/6 The Vue flavor: the components of the site in Vue, in a site made by init");
// This site has React and the flavor, so a page can show a component of each and a spec can compare them. The flavor is
// applied over the site that `init` made: its components over the site's, its packages added, then `npm install` writes
// the lockfile. The site a person gets, with no React in it, is the one of section 4b. The page of the first fixture shows the Vue badge and the React badge side by
// side, and e2e/specs/flavor-vue.spec.ts compares them. The page of the second shows each interactive island in Vue and
// in React, and e2e/specs/flavor-vue-islands.spec.ts drives both. The site is `flavor-vue`, served under /flavor-vue/.
const FLAVOR_REPO = join(WORK, "flavor-vue-repo");
const FLAVOR_SITE = join(FLAVOR_REPO, "site");
const flavorKit = (args) => run("node", [CLI, ...args], { cwd: FLAVOR_REPO });
mkdirSync(FLAVOR_REPO, { recursive: true });
run("git", ["init", "-q", "-b", "main"], { cwd: FLAVOR_REPO });
run("git", ["remote", "add", "origin", "https://github.com/demo/flavor-vue.git"], {
  cwd: FLAVOR_REPO,
});
write(
  join(FLAVOR_REPO, "package.json"),
  JSON.stringify({
    name: "flavor-vue",
    version: "1.0.0",
    description: "A project with a documentation site that has Vue components.",
    license: "MIT",
  }),
);
write(join(FLAVOR_REPO, "README.md"), "# Flavor Vue\n\nA project with Vue components.\n");
write(join(FLAVOR_REPO, "LICENSE"), "MIT License\n");
write(
  join(FLAVOR_REPO, "docs", "getting-started.md"),
  "# Getting started\n\nInstall the package and use it.\n",
);
flavorKit(["init"]);
const flavorConfigPath = join(FLAVOR_SITE, "sitekit.config.json");
const flavorConfig = JSON.parse(readFileSync(flavorConfigPath, "utf8"));
flavorConfig.deploy.repositoryVisibility = "public";
// The hero draws a badge only when the config has one, and the hero passes `className` to the badge.
flavorConfig.hero.badge = "Vue components";
writeFileSync(flavorConfigPath, `${JSON.stringify(flavorConfig, null, 2)}\n`);
const flavorApplied = applyFlavorOverReact(
  "vue",
  FLAVOR_SITE,
  join(TOOLS, "node_modules", ...PACKAGE.split("/"), "template"),
);
applyRecipe("vue-tone-badge", FLAVOR_REPO, { recipesDir: join(ROOT, "e2e", "flavors") });
applyRecipe("vue-islands", FLAVOR_REPO, { recipesDir: join(ROOT, "e2e", "flavors") });
applyRecipe("vue-batch-a", FLAVOR_REPO, { recipesDir: join(ROOT, "e2e", "flavors") });
applyRecipe("vue-batch-b", FLAVOR_REPO, { recipesDir: join(ROOT, "e2e", "flavors") });
runLoud("npm", ["install", "--no-audit", "--no-fund"], { cwd: FLAVOR_SITE });
check(
  "flavor: the files of the packed flavor are in the site, and `init` left no flavors folder",
  () => {
    for (const path of flavorApplied.written) {
      assert(existsSync(join(FLAVOR_SITE, path)), `missing ${path}`);
    }
    assert(!existsSync(join(FLAVOR_SITE, "flavors")), "the site has a flavors folder");
    assert(!existsSync(join(FLAVOR_SITE, "flavor.json")), "flavor.json was copied");
  },
);
check(
  "flavor: the site depends on no sitekit package and on no private registry, Vue included",
  () => {
    const manifest = readFileSync(join(FLAVOR_SITE, "package.json"), "utf8");
    const lock = readFileSync(join(FLAVOR_SITE, "package-lock.json"), "utf8");
    assert(/"vue": "\^3\./.test(manifest) && /"@astrojs\/vue": "\^7\./.test(manifest), "no Vue");
    assert(/"@lucide\/vue": "\^1\./.test(manifest), "no icons for Vue");
    assert(!(manifest + lock).includes("docs-sitekit"), "the site depends on the CLI");
    assert(!existsSync(join(FLAVOR_SITE, ".npmrc")), "the site has an .npmrc");
    assert(!/npm\.pkg\.github\.com/.test(lock), "the lockfile points at a private registry");
    const elsewhere = Object.entries(JSON.parse(lock).packages)
      .filter(
        ([name, entry]) =>
          name !== "" &&
          entry.resolved &&
          !entry.resolved.startsWith("https://registry.npmjs.org/"),
      )
      .map(([name, entry]) => `${name} -> ${entry.resolved}`);
    assert(
      elsewhere.length === 0,
      `not from the public registry: ${elsewhere.slice(0, 3).join(", ")}`,
    );
  },
);
check("flavor: astro check accepts the `.vue` file and checks its props", () => {
  const result = capture("npm", ["run", "check"], { cwd: FLAVOR_SITE });
  assert(result.status === 0, `astro check exited with ${result.status}\n${result.stdout}`);
  assert(/0 errors/.test(result.stdout), `got: ${result.stdout.slice(-300)}`);
});
runLoud("npm", ["run", "build"], {
  cwd: FLAVOR_SITE,
  env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" },
});
check("flavor: the site builds, passes check --dist, and has a page of each fixture", () => {
  const page = join(FLAVOR_SITE, "dist", "flavor-tone-badge", "index.html");
  assert(existsSync(page), "no page for the fixture");
  const html = readFileSync(page, "utf8");
  assert(/data-flavor-list="vue"/.test(html) && /data-flavor-list="react"/.test(html), "lists");
  const islands = join(FLAVOR_SITE, "dist", "flavor-islands", "index.html");
  assert(existsSync(islands), "no page for the islands");
  const islandsHtml = readFileSync(islands, "utf8");
  assert(
    /data-flavor-list="vue-box"/.test(islandsHtml) &&
      /data-flavor-list="react-box"/.test(islandsHtml),
    "boxes",
  );
  const batch = join(FLAVOR_SITE, "dist", "flavor-batch-a", "index.html");
  assert(existsSync(batch), "no page for the fixture of batch A");
  const batchHtml = readFileSync(batch, "utf8");
  for (const name of [
    "icon",
    "section-header",
    "stat-row",
    "page-info",
    "flow-diagram",
    "command-table",
    "reference-table",
  ]) {
    assert(
      new RegExp(`<section data-case="${name}">`).test(batchHtml),
      `batch A has no section for ${name}`,
    );
  }
  const batchB = join(FLAVOR_SITE, "dist", "flavor-batch-b", "index.html");
  assert(existsSync(batchB), "no page for the fixture of batch B");
  const batchBHtml = readFileSync(batchB, "utf8");
  for (const name of [
    "feature-grid",
    "item-card",
    "callout",
    "breadcrumbs",
    "breadcrumb",
    "button",
    "side-card",
    "site-footer",
  ]) {
    assert(
      new RegExp(`<section data-case="${name}">`).test(batchBHtml),
      `batch B has no section for ${name}`,
    );
  }
  assert(
    /Safe to publish/.test(flavorKit(["check", "--dist", "site/dist"])),
    "check --dist failed",
  );
});
// The scripts that a page loads: the ones it names, and the ones those import. `@astrojs/vue` writes its client chunk
// into dist whether or not a page uses it, so a file that holds Vue is not a failure unless a page reaches it.
const FLAVOR_DIST = join(FLAVOR_SITE, "dist");
const FLAVOR_BASE = "/flavor-vue/";
const flavorHasVue = (file) =>
  /createSSRApp|createApp\(|__VUE|@vue\/|vue\.runtime/.test(readFileSync(file, "utf8"));
const flavorScriptsFrom = (addresses) => {
  const queue = addresses.map((address) => join(FLAVOR_DIST, address.replace(FLAVOR_BASE, "")));
  const seen = new Set();
  while (queue.length > 0) {
    const file = queue.pop();
    if (seen.has(file) || !existsSync(file)) continue;
    seen.add(file);
    for (const next of readFileSync(file, "utf8").matchAll(/["'](\.\/[^"']+\.js)["']/g)) {
      queue.push(join(file, "..", next[1]));
    }
  }
  return [...seen];
};
const flavorLoadedBy = (page) => {
  const html = readFileSync(join(FLAVOR_DIST, page), "utf8");
  const addresses = [
    ...html.matchAll(/(?:src|renderer-url|component-url|href)="([^"]+\.js)"/g),
  ].map((match) => match[1]);
  return { html, scripts: flavorScriptsFrom(addresses) };
};
check(
  "flavor: the badge is HTML from the server, a page with no island loads no Vue, and none loads an icon set",
  () => {
    for (const page of [
      "flavor-tone-badge/index.html",
      "flavor-batch-a/index.html",
      "flavor-batch-b/index.html",
      "docs/getting-started/index.html",
    ]) {
      const { html, scripts } = flavorLoadedBy(page);
      assert(scripts.length > 0, `${page} loads no script, so this check proves nothing`);
      assert(
        !/<astro-island[^>]*component-url="[^"]*tone-badge/.test(html),
        "the badge is an island",
      );
      const withVue = scripts.filter(flavorHasVue);
      assert(withVue.length === 0, `${page} loads Vue: ${withVue.join(", ")}`);
      // `Icon` holds the whole lucide set and runs on the server only: no script that a page loads carries an icon of it.
      const withIcons = scripts.filter((file) =>
        /ShieldCheck|shield-check|lucide-layers/.test(readFileSync(file, "utf8")),
      );
      assert(withIcons.length === 0, `${page} loads an icon set: ${withIcons.join(", ")}`);
    }
  },
);
check(
  "flavor: the islands hydrate with Vue, only on the pages that have one, and their weight is reported",
  () => {
    const islands = (html, name) =>
      [...html.matchAll(/<astro-island[^>]*>/g)]
        .map((match) => match[0])
        .filter((tag) => tag.includes(`component-export="${name}"`));
    const attribute = (tag, name) => new RegExp(` ${name}="([^"]+)"`).exec(tag)?.[1];
    const page = flavorLoadedBy("flavor-islands/index.html");
    const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
    for (const name of ["CommandBox", "SourceToHtmlTabs"]) {
      const [vue, react] = [true, false].map((wanted) =>
        islands(page.html, name).find((tag) => {
          const scripts = flavorScriptsFrom([
            attribute(tag, "component-url"),
            attribute(tag, "renderer-url"),
          ]);
          return scripts.some(flavorHasVue) === wanted;
        }),
      );
      assert(vue && react, `${name}: no island for each flavor`);
      // What the island costs a visitor who has nothing cached: its chunk, its renderer and what those import, gzipped.
      const weigh = (tag) =>
        flavorScriptsFrom([attribute(tag, "component-url"), attribute(tag, "renderer-url")])
          .map((file) => gzipSync(readFileSync(file)).length)
          .reduce((total, size) => total + size, 0);
      console.log(
        `  ${name}, gzip with its runtime: Vue ${kb(weigh(vue))}, React ${kb(weigh(react))}`,
      );
    }
    // The hero of the home page has a CommandBox, so the home page is the second page that loads Vue.
    const home = flavorLoadedBy("index.html");
    assert(islands(home.html, "CommandBox").length > 0, "the home page has no CommandBox island");
    assert(
      home.scripts.filter(flavorHasVue).length > 0,
      "the home page loads no Vue for its island",
    );
  },
);

console.log("5i/6 The Svelte flavor: the components of the site in Svelte, in a site made by init");
// This site has React and the flavor, so a page can show a component of each and a spec can compare them. The flavor is
// applied over the site that `init` made: its components over the site's, its packages added, then `npm install` writes
// the lockfile. The site a person gets, with no React, is the one of section 4b. The page of the first fixture shows the Svelte badge and the React badge side by
// side, and e2e/specs/flavor-svelte.spec.ts compares them. The page of the second shows each interactive island in Svelte
// and in React, and e2e/specs/flavor-svelte-islands.spec.ts drives both. The page of the third shows each component of
// Batch A in Svelte and in React, and flavor-svelte.spec.ts compares those too, and so does the page of the fourth for
// Batch B and the two primitives. The site is `flavor-svelte`, served under /flavor-svelte/.
const SVELTE_REPO = join(WORK, "flavor-svelte-repo");
const SVELTE_SITE = join(SVELTE_REPO, "site");
const svelteKit = (args) => run("node", [CLI, ...args], { cwd: SVELTE_REPO });
mkdirSync(SVELTE_REPO, { recursive: true });
run("git", ["init", "-q", "-b", "main"], { cwd: SVELTE_REPO });
run("git", ["remote", "add", "origin", "https://github.com/demo/flavor-svelte.git"], {
  cwd: SVELTE_REPO,
});
write(
  join(SVELTE_REPO, "package.json"),
  JSON.stringify({
    name: "flavor-svelte",
    version: "1.0.0",
    description: "A project with a documentation site that has Svelte components.",
    license: "MIT",
  }),
);
write(join(SVELTE_REPO, "README.md"), "# Flavor Svelte\n\nA project with Svelte components.\n");
write(join(SVELTE_REPO, "LICENSE"), "MIT License\n");
write(
  join(SVELTE_REPO, "docs", "getting-started.md"),
  "# Getting started\n\nInstall the package and use it.\n",
);
svelteKit(["init"]);
const svelteConfigPath = join(SVELTE_SITE, "sitekit.config.json");
const svelteConfig = JSON.parse(readFileSync(svelteConfigPath, "utf8"));
svelteConfig.deploy.repositoryVisibility = "public";
// The hero draws a badge only when the config has one, and the hero passes `className` to the badge.
svelteConfig.hero.badge = "Svelte components";
writeFileSync(svelteConfigPath, `${JSON.stringify(svelteConfig, null, 2)}\n`);
const svelteApplied = applyFlavorOverReact(
  "svelte",
  SVELTE_SITE,
  join(TOOLS, "node_modules", ...PACKAGE.split("/"), "template"),
);
applyRecipe("svelte-tone-badge", SVELTE_REPO, { recipesDir: join(ROOT, "e2e", "flavors") });
applyRecipe("svelte-islands", SVELTE_REPO, { recipesDir: join(ROOT, "e2e", "flavors") });
applyRecipe("svelte-batch-a", SVELTE_REPO, { recipesDir: join(ROOT, "e2e", "flavors") });
applyRecipe("svelte-batch-b", SVELTE_REPO, { recipesDir: join(ROOT, "e2e", "flavors") });
runLoud("npm", ["install", "--no-audit", "--no-fund"], { cwd: SVELTE_SITE });
check(
  "svelte flavor: the files of the packed flavor are in the site, and `init` left no flavors folder",
  () => {
    for (const path of svelteApplied.written) {
      assert(existsSync(join(SVELTE_SITE, path)), `missing ${path}`);
    }
    assert(!existsSync(join(SVELTE_SITE, "flavors")), "the site has a flavors folder");
    assert(!existsSync(join(SVELTE_SITE, "flavor.json")), "flavor.json was copied");
  },
);
check(
  "svelte flavor: the site depends on no sitekit package and on no private registry, Svelte included",
  () => {
    const manifest = readFileSync(join(SVELTE_SITE, "package.json"), "utf8");
    const lock = readFileSync(join(SVELTE_SITE, "package-lock.json"), "utf8");
    assert(
      /"svelte": "\^5\./.test(manifest) && /"@astrojs\/svelte": "\^9\./.test(manifest),
      "no Svelte",
    );
    assert(/"@lucide\/svelte": "\^1\./.test(manifest), "no icons for Svelte");
    assert(!/"vue"|@astrojs\/vue/.test(manifest), "the Svelte site has Vue");
    assert(!(manifest + lock).includes("docs-sitekit"), "the site depends on the CLI");
    assert(!existsSync(join(SVELTE_SITE, ".npmrc")), "the site has an .npmrc");
    assert(!/npm\.pkg\.github\.com/.test(lock), "the lockfile points at a private registry");
    const elsewhere = Object.entries(JSON.parse(lock).packages)
      .filter(
        ([name, entry]) =>
          name !== "" &&
          entry.resolved &&
          !entry.resolved.startsWith("https://registry.npmjs.org/"),
      )
      .map(([name, entry]) => `${name} -> ${entry.resolved}`);
    assert(
      elsewhere.length === 0,
      `not from the public registry: ${elsewhere.slice(0, 3).join(", ")}`,
    );
  },
);
// `astro check` resolves the import of a `.svelte` file through the shim of `@astrojs/svelte`, and does not type the props
// (found in #143), so this proves that the import resolves and that nothing else in the site broke. It is not a type check.
check("svelte flavor: astro check accepts the `.svelte` file and its barrel, with 0 errors", () => {
  const result = capture("npm", ["run", "check"], { cwd: SVELTE_SITE });
  assert(result.status === 0, `astro check exited with ${result.status}\n${result.stdout}`);
  assert(/0 errors/.test(result.stdout), `got: ${result.stdout.slice(-300)}`);
});
runLoud("npm", ["run", "build"], {
  cwd: SVELTE_SITE,
  env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" },
});
check("svelte flavor: the site builds, passes check --dist, and has a page of each fixture", () => {
  const page = join(SVELTE_SITE, "dist", "flavor-tone-badge", "index.html");
  assert(existsSync(page), "no page for the fixture");
  const html = readFileSync(page, "utf8");
  assert(/data-flavor-list="svelte"/.test(html) && /data-flavor-list="react"/.test(html), "lists");
  const islands = join(SVELTE_SITE, "dist", "flavor-islands", "index.html");
  assert(existsSync(islands), "no page for the islands");
  const islandsHtml = readFileSync(islands, "utf8");
  assert(
    /data-flavor-list="svelte-box"/.test(islandsHtml) &&
      /data-flavor-list="react-box"/.test(islandsHtml),
    "boxes",
  );
  const batch = join(SVELTE_SITE, "dist", "flavor-batch-a", "index.html");
  assert(existsSync(batch), "no page for the fixture of batch A");
  const batchHtml = readFileSync(batch, "utf8");
  for (const name of [
    "icon",
    "section-header",
    "stat-row",
    "page-info",
    "flow-diagram",
    "command-table",
    "reference-table",
  ]) {
    assert(
      new RegExp(`<section data-case="${name}">`).test(batchHtml),
      `batch A has no section for ${name}`,
    );
  }
  const batchB = join(SVELTE_SITE, "dist", "flavor-batch-b", "index.html");
  assert(existsSync(batchB), "no page for the fixture of batch B");
  const batchBHtml = readFileSync(batchB, "utf8");
  for (const name of [
    "feature-grid",
    "item-card",
    "callout",
    "breadcrumbs",
    "breadcrumb",
    "button",
    "side-card",
    "site-footer",
  ]) {
    assert(
      new RegExp(`<section data-case="${name}">`).test(batchBHtml),
      `batch B has no section for ${name}`,
    );
  }
  assert(
    /Safe to publish/.test(svelteKit(["check", "--dist", "site/dist"])),
    "check --dist failed",
  );
});
// The scripts that a page loads: the ones it names, and the ones those import. A chunk that holds Svelte is not a failure
// unless a page reaches it, as with the Vue flavor. The runtime of Svelte names itself: it sets `globalThis.__svelte` and
// its errors link to svelte.dev/e/.
const SVELTE_DIST = join(SVELTE_SITE, "dist");
const SVELTE_BASE = "/flavor-svelte/";
const svelteHasSvelte = (file) => /__svelte|svelte\.dev\/e\//.test(readFileSync(file, "utf8"));
const svelteScriptsFrom = (addresses) => {
  const queue = addresses.map((address) => join(SVELTE_DIST, address.replace(SVELTE_BASE, "")));
  const seen = new Set();
  while (queue.length > 0) {
    const file = queue.pop();
    if (seen.has(file) || !existsSync(file)) continue;
    seen.add(file);
    for (const next of readFileSync(file, "utf8").matchAll(/["'](\.\/[^"']+\.js)["']/g)) {
      queue.push(join(file, "..", next[1]));
    }
  }
  return [...seen];
};
const svelteLoadedBy = (page) => {
  const html = readFileSync(join(SVELTE_DIST, page), "utf8");
  const addresses = [
    ...html.matchAll(/(?:src|renderer-url|component-url|href)="([^"]+\.js)"/g),
  ].map((match) => match[1]);
  return { html, scripts: svelteScriptsFrom(addresses) };
};
check(
  "svelte flavor: the badge is HTML from the server, a page with no island loads no Svelte, and none loads an icon set",
  () => {
    for (const page of [
      "flavor-tone-badge/index.html",
      "flavor-batch-a/index.html",
      "flavor-batch-b/index.html",
      "docs/getting-started/index.html",
    ]) {
      const { html, scripts } = svelteLoadedBy(page);
      assert(scripts.length > 0, `${page} loads no script, so this check proves nothing`);
      assert(
        !/<astro-island[^>]*component-url="[^"]*tone-badge/.test(html),
        "the badge is an island",
      );
      const withSvelte = scripts.filter(svelteHasSvelte);
      assert(withSvelte.length === 0, `${page} loads Svelte: ${withSvelte.join(", ")}`);
      // `Icon` holds the whole lucide set and runs on the server only: no script that a page loads carries an icon of it.
      const withIcons = scripts.filter((file) =>
        /ShieldCheck|shield-check|lucide-layers/.test(readFileSync(file, "utf8")),
      );
      assert(withIcons.length === 0, `${page} loads an icon set: ${withIcons.join(", ")}`);
    }
  },
);
check(
  "svelte flavor: the islands hydrate with Svelte, only on the pages that have one, and no page loads the icon set",
  () => {
    const islands = (html, name) =>
      [...html.matchAll(/<astro-island[^>]*>/g)]
        .map((match) => match[0])
        .filter((tag) => tag.includes(`component-export="${name}"`));
    const attribute = (tag, name) => new RegExp(` ${name}="([^"]+)"`).exec(tag)?.[1];
    const page = svelteLoadedBy("flavor-islands/index.html");
    const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
    // What an island costs a visitor who has nothing cached: its chunk, its renderer and what those import, gzipped.
    const scriptsOf = (tag) =>
      svelteScriptsFrom([attribute(tag, "component-url"), attribute(tag, "renderer-url")]);
    const weigh = (tag) =>
      scriptsOf(tag)
        .map((file) => gzipSync(readFileSync(file)).length)
        .reduce((total, size) => total + size, 0);
    for (const name of ["CommandBox", "SourceToHtmlTabs"]) {
      const [svelte, react] = [true, false].map((wanted) =>
        islands(page.html, name).find((tag) => scriptsOf(tag).some(svelteHasSvelte) === wanted),
      );
      assert(svelte && react, `${name}: no island for each flavor`);
      console.log(
        `  ${name}, gzip with its runtime: Svelte ${kb(weigh(svelte))}, React ${kb(weigh(react))}`,
      );
    }
    // The hero of the home page has a CommandBox, so the home page is the second page that loads Svelte.
    const home = svelteLoadedBy("index.html");
    assert(islands(home.html, "CommandBox").length > 0, "the home page has no CommandBox island");
    assert(
      home.scripts.filter(svelteHasSvelte).length > 0,
      "the home page loads no Svelte for its island",
    );
    // An island imports `Check` and `Copy` by name, so no script that a page loads carries another icon of the set.
    for (const { scripts } of [page, home]) {
      const withIcons = scripts.filter((file) =>
        /ShieldCheck|shield-check|lucide-layers/.test(readFileSync(file, "utf8")),
      );
      assert(withIcons.length === 0, `a page loads an icon set: ${withIcons.join(", ")}`);
    }
  },
);

console.log("5b/6 Upgrade a site made by the published 0.1.0");
// The real 0.1.0 from the registry makes a site, and this build upgrades it. Nothing here is a copy:
// a site made by an older release has to come out building and passing `check`.
const OLD_TOOLS = join(WORK, "tools-0.1.0");
const OLD_REPO = join(WORK, "repo-0.1.0");
const OLD_SITE = join(OLD_REPO, "site");
mkdirSync(OLD_TOOLS, { recursive: true });
write(join(OLD_TOOLS, "package.json"), JSON.stringify({ name: "tools-old", private: true }));
runLoud("npm", ["install", "--no-audit", "--no-fund", `${PACKAGE}@0.1.0`], { cwd: OLD_TOOLS });
const OLD_CLI = join(OLD_TOOLS, "node_modules", PACKAGE, "dist", "cli.js");
const oldKit = (args) => run("node", [OLD_CLI, ...args], { cwd: OLD_REPO });
const upgrade = (args = []) => run("node", [CLI, "upgrade", ...args], { cwd: OLD_REPO });
const gitOld = (...args) =>
  run(
    "git",
    [
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.com",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { cwd: OLD_REPO },
  );
/** Every file of the old repository with its text, outside .git and node_modules. */
const snapshotOld = () =>
  Object.fromEntries(
    listFiles(OLD_REPO)
      .filter((file) => !/[\\/](\.git|node_modules|dist|\.astro)[\\/]/.test(file))
      .map((file) => [file.slice(OLD_REPO.length + 1), readFileSync(file, "utf8")]),
  );
const siteFile = (path) => join(OLD_SITE, path);

mkdirSync(OLD_REPO, { recursive: true });
run("git", ["init", "-q", "-b", "main"], { cwd: OLD_REPO });
run("git", ["remote", "add", "origin", "https://github.com/demo/widget.git"], { cwd: OLD_REPO });
write(
  join(OLD_REPO, "package.json"),
  JSON.stringify({
    name: "@demo/widget",
    version: "1.2.3",
    description: "A widget.",
    license: "MIT",
  }),
);
write(join(OLD_REPO, "README.md"), "# Widget\n\nA widget that does widget things.\n");
write(join(OLD_REPO, "LICENSE"), "MIT License\n");
write(join(OLD_REPO, "docs", "getting-started.md"), "# Getting started\n\nInstall the widget.\n");
write(join(OLD_REPO, "CHANGELOG.md"), "# Changelog\n\n## [1.2.3] - 2026-10-28\n\n- Everything.\n");
oldKit(["init"]);

// The owner's edits: one file the kit has not changed since 0.1.0, and one it has.
const KEPT = "src/domain/glob.ts";
const CONFLICT = "src/styles/prose.css";
const REPLACED = "src/domain/describe.ts";
const CURRENT_TEMPLATE = join(ROOT, "template");
const templateText = (path) => readFileSync(join(CURRENT_TEMPLATE, path), "utf8");
const oldConfig = JSON.parse(readFileSync(siteFile("sitekit.config.json"), "utf8"));
oldConfig.deploy.repositoryVisibility = "public";
writeFileSync(siteFile("sitekit.config.json"), JSON.stringify(oldConfig, null, 2));
const keptText = `${readFileSync(siteFile(KEPT), "utf8")}// my own change\n`;
const conflictText = `${readFileSync(siteFile(CONFLICT), "utf8")}\n/* my own styles */\n`;
writeFileSync(siteFile(KEPT), keptText);
writeFileSync(siteFile(CONFLICT), conflictText);

check("the site made by 0.1.0 has a lock at 0.1.0 and none of the newer options", () => {
  const lock = JSON.parse(readFileSync(siteFile(".sitekit.json"), "utf8"));
  assert(lock.sitekit === "0.1.0", `the lock says ${lock.sitekit}`);
  assert(!("search" in oldConfig) && !("theme" in oldConfig), "the old config has the new keys");
});
check("with uncommitted changes the upgrade is a dry run by default, and writes nothing", () => {
  const before = snapshotOld();
  const output = upgrade();
  assert(/uncommitted changes/.test(output) && /dry run/i.test(output), `got: ${output}`);
  assert(
    JSON.stringify(snapshotOld()) === JSON.stringify(before),
    "the dry run by default changed files",
  );
});
gitOld("add", "-A");
gitOld("commit", "-q", "-m", "A site made by 0.1.0");
check("--dry-run reports the four cases and writes nothing", () => {
  const before = snapshotOld();
  const output = upgrade(["--dry-run"]);
  assert(JSON.stringify(snapshotOld()) === JSON.stringify(before), "--dry-run changed files");
  assert(output.includes(`site/${REPLACED} (would be replaced)`), `got: ${output}`);
  assert(output.includes(`site/${KEPT} (you changed it, the kit did not, kept)`), `got: ${output}`);
  assert(output.includes(`! site/${CONFLICT}`), `got: ${output}`);
  assert(/\+ site\/src\/domain\/llms\.ts \(would be added\)/.test(output), `got: ${output}`);
});
check("the upgrade replaces, keeps, adds and leaves the conflict for the owner to merge", () => {
  const before = snapshotOld();
  const output = upgrade();
  assert(/Upgrading site\/ from 0\.1\.0 to /.test(output), `got: ${output}`);
  assert(readFileSync(siteFile(REPLACED), "utf8") === templateText(REPLACED), "not replaced");
  assert(readFileSync(siteFile(KEPT), "utf8") === keptText, "the owner's file was changed");
  assert(readFileSync(siteFile(CONFLICT), "utf8") === conflictText, "the owner's file was lost");
  assert(
    readFileSync(siteFile(`${CONFLICT}.sitekit-new`), "utf8") === templateText(CONFLICT),
    "the new version is not next to the owner's file",
  );
  assert(existsSync(siteFile("src/domain/llms.ts")), "a new file was not added");
  // A site made by 0.1.0 has PascalCase and camelCase names. The upgrade moves each file to its kebab-case name. The listing
  // is read from the folder, because on a file system that ignores case `existsSync` would find the old name too.
  const headerNames = readdirSync(siteFile("src/presentation/components/site"));
  assert(
    headerNames.includes("site-header.astro"),
    "the upgrade did not give site-header.astro its new name",
  );
  assert(
    !headerNames.includes("SiteHeader.astro"),
    "the upgrade left SiteHeader.astro under its old name",
  );
  const after = snapshotOld();
  const touched = Object.keys({ ...before, ...after }).filter(
    (path) => before[path] !== after[path],
  );
  const outside = touched.filter((path) => !path.startsWith("site/"));
  assert(outside.length === 0, `changed outside the site: ${outside.join(", ")}`);
  assert(
    before["docs/getting-started.md"] === after["docs/getting-started.md"] &&
      before["CHANGELOG.md"] === after["CHANGELOG.md"],
    "content changed",
  );
});
check("the lock moved to this version, and the options keep the site as it was", () => {
  const { version } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  const lock = JSON.parse(readFileSync(siteFile(".sitekit.json"), "utf8"));
  assert(lock.sitekit === version, `the lock says ${lock.sitekit}`);
  const config = JSON.parse(readFileSync(siteFile("sitekit.config.json"), "utf8"));
  assert(config.search?.enabled === false && config.llms?.enabled === false, "options not set off");
  assert(
    config.editLink?.enabled === false && config.lastUpdated?.enabled === false,
    "the edit link or the dates were turned on for a site that did not have them",
  );
  assert(config.theme?.default === "dark", "the theme is not dark");
});
check("a second upgrade has nothing left to replace or add", () => {
  const output = upgrade(["--apply"]);
  assert(/0 replaced, 0 added/.test(output), `got: ${output}`);
  assert(output.includes(`! site/${CONFLICT}`), "the conflict is gone before it was merged");
});
runLoud("npm", ["ci", "--no-audit", "--no-fund"], { cwd: OLD_SITE });
runLoud("npm", ["run", "build"], {
  cwd: OLD_SITE,
  env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" },
});
check("the upgraded site builds, is still without search and llms.txt, and passes check", () => {
  assert(existsSync(join(OLD_SITE, "dist", "index.html")), "no index.html");
  assert(
    !existsSync(join(OLD_SITE, "dist", "search-index.json")),
    "the site gained a search index",
  );
  assert(!existsSync(join(OLD_SITE, "dist", "llms.txt")), "the site gained llms.txt");
  const oldPage = readFileSync(
    join(OLD_SITE, "dist", "docs", "getting-started", "index.html"),
    "utf8",
  );
  assert(!/<time|Edit this page/.test(oldPage), "the site gained the edit link or the dates");
  assert(
    /Safe to publish/.test(run("node", [CLI, "check", "--dist", "site/dist"], { cwd: OLD_REPO })),
    "check --dist failed",
  );
  assert(/Safe to publish/.test(run("node", [CLI, "check"], { cwd: OLD_REPO })), "check failed");
});

console.log("5f/6 Managed paths through the installed packed CLI");
const MANAGED_HEADER = "src/presentation/components/site/site-header.astro";
const MANAGED_HELPER = "src/presentation/components/site/navigation-fit.ts";
const safetyHash = (value) => createHash("sha256").update(value).digest("hex");
// Do not follow links while recording the owned fixture, including dangling ones.
function safetySnapshot(directory) {
  return Object.fromEntries(
    readdirSync(directory).flatMap((name) => {
      const path = join(directory, name);
      const entry = lstatSync(path);
      if (entry.isSymbolicLink()) return [[name, `link:${readlinkSync(path)}`]];
      if (entry.isDirectory())
        return [
          [name, "directory"],
          ...Object.entries(safetySnapshot(path)).map(([relative, value]) => [
            `${name}/${relative}`,
            value,
          ]),
        ];
      return [[name, `file:${readFileSync(path).toString("base64")}`]];
    }),
  );
}
for (const kind of [
  "stock-symlink-upgrade",
  "stock-symlink-add",
  "stock-symlink-force",
  "dangling-header",
  "parent-link-upgrade",
  "parent-link-force",
  "hardlink-header",
  "lock-link",
  "conflict-companion",
]) {
  check(`the packed CLI refuses ${kind} without outside or partial site writes`, () => {
    const fixture = join(WORK, `managed-path-${kind}`);
    const site = join(fixture, "site");
    try {
      write(join(fixture, "package.json"), JSON.stringify({ name: "path-safety-fixture" }));
      run("node", [CLI, "init", "--dir", "site", "--name", "Path safety"], { cwd: fixture });
      const header = join(site, MANAGED_HEADER);
      // Deliberately synthetic prior managed bytes, not a claimed historical release snapshot.
      const old = `${readFileSync(header, "utf8")}\n<!-- previous managed safety fixture -->\n`;
      writeFileSync(header, old);
      const lockPath = join(site, ".sitekit.json");
      const lock = JSON.parse(readFileSync(lockPath, "utf8"));
      lock.sitekit = "0.4.0";
      lock.files[MANAGED_HEADER] = safetyHash(old);
      writeFileSync(lockPath, JSON.stringify(lock));
      const outside = join(fixture, "outside.astro");
      writeFileSync(outside, old);
      if (kind.startsWith("parent-link")) {
        const parent = join(site, "src/presentation/components/site");
        const relocated = join(fixture, "outside-components");
        renameSync(parent, relocated);
        symlinkSync(relocated, parent);
      } else if (kind === "lock-link") {
        const externalLock = join(fixture, "outside-lock.json");
        renameSync(lockPath, externalLock);
        symlinkSync(externalLock, lockPath);
      } else if (kind === "conflict-companion") {
        writeFileSync(join(site, MANAGED_HELPER), "// custom helper fixture\n");
        symlinkSync(outside, `${header}.sitekit-new`);
      } else {
        rmSync(header);
        if (kind === "hardlink-header") linkSync(outside, header);
        else
          symlinkSync(
            kind === "dangling-header" ? join(fixture, "missing.astro") : outside,
            header,
          );
      }
      const before = safetySnapshot(fixture);
      const add = kind.endsWith("add") || kind.endsWith("force");
      const args = add
        ? ["add", "site-header", "--dir", "site", ...(kind.endsWith("force") ? ["--force"] : [])]
        : ["upgrade", "--dir", "site", "--apply"];
      const result = capture("node", [CLI, ...args], { cwd: fixture });
      assert(result.status === 1, `expected a managed-path rejection, got ${result.status}`);
      assert(
        /Unsafe managed path.*manual migration/.test(result.stderr),
        "no actionable path rejection",
      );
      assert(
        JSON.stringify(safetySnapshot(fixture)) === JSON.stringify(before),
        "the CLI changed an outside file or partially changed the site",
      );
    } finally {
      rmSync(fixture, { recursive: true, force: true });
    }
  });
}

console.log("6/6 Done");
console.log(`\n${passed} passed, ${failures.length} failed`);
process.exit(failures.length === 0 ? 0 : 1);
