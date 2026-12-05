// The recipes of "Extending your site": fixtures that are applied to a site made by `sitekit init`.
//
// A recipe is a folder, e2e/recipes/<name>/, that has the layout of the repository the site is in:
//
//   e2e/recipes/<name>/site/src/pages/tool.astro   is copied to <repository>/site/src/pages/tool.astro
//   e2e/recipes/<name>/notes/welcome.md            is copied to <repository>/notes/welcome.md
//
// Two kinds of file are not copied as they are:
//
//   site/sitekit.config.json  is merged into the config of the site: objects are merged key by key, and the items of
//                             an array are added after the ones that are there. It holds only the keys the recipe adds.
//   <anything>.diff           is applied with `git apply`, from the root of the repository. A recipe that changes a file
//                             of the kit ships the change, not a copy of the file, so it fails when the file moves on.
//
// One more file is special, and it is not copied either:
//
//   packages.json             at the root of the recipe, not under site/. It names the packages the recipe needs, with
//                             the version range it was tested with: { "dependencies": { "vue": "^3.5.24" } }. A package
//                             has to be in ALLOWED_PACKAGES, the closed list. Applying the recipe runs `npm install` in the
//                             site for them, from the public registry with no token. A recipe without this file adds no
//                             package to the site.
//
// verify-package.mjs applies the recipes to a throwaway site and builds it, and the Playwright specs drive the result.
// The pages of docs/ show these same files (scripts/build-recipe-docs.mjs), so a page cannot say what the test did not run.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { devNull } from "node:os";
import { dirname, join, resolve } from "node:path";
import semver from "semver";

/** The folder that holds the recipes. */
export const RECIPES_DIR = resolve(import.meta.dirname, "..", "e2e", "recipes");

/** The path, from the recipe, of the file that is merged into the config of the site. */
export const CONFIG_PATH = "site/sitekit.config.json";

/** The path, from the recipe, of the file that declares the packages the recipe adds to the site. */
export const PACKAGES_PATH = "packages.json";

/** The folder of the site in the repository that `init` made. */
export const SITE_FOLDER = "site";

/** The packages a recipe may declare, and no others. Each framework needs its integration and its runtime. */
export const ALLOWED_PACKAGES = ["@astrojs/vue", "vue", "@astrojs/svelte", "svelte"];

/**
 * The recipes that add a framework. Each one changes the line `integrations: [...]` of `astro.config.ts`, and a guide shows
 * its diff against the file of the kit, not against the file another guide left. So two of them cannot share a site, and
 * each one is applied to a site of its own, built and served apart (verify-package.mjs, section 5e). The other recipes share
 * one site and change no `astro.config.ts`. A recipe that declares an `@astrojs/*` integration has to be in this list.
 */
export const OWN_SITE_RECIPES = ["vue-island", "svelte-island"];

/** The names of the recipes that share one site: all of them except the ones that have a site of their own. */
export function sharedSiteRecipes(recipesDir = RECIPES_DIR) {
  return recipeNames(recipesDir).filter((name) => !OWN_SITE_RECIPES.includes(name));
}

/** The folder that holds the combinations of recipes (see COMBINATIONS). */
export const COMBINATIONS_DIR = resolve(import.meta.dirname, "..", "e2e", "combinations");

/**
 * The combinations: sites that have several framework recipes at once, with a page that uses them together. Each name is a folder
 * in `e2e/combinations/` with the layout of a recipe, and lists the recipes it is made of, in the order they are applied.
 *
 * The recipes cannot simply be applied one after the other: each one ships a diff of `astro.config.ts` against the file of the
 * kit (a guide shows that diff, and a reader follows one guide), and the diff of the second one does not apply to the file the
 * first one left, because both change the line `integrations: [...]` and add an import in the same place. So the first recipe is
 * applied as it is, the others without their `astro.config.ts` diff, and the folder of the combination brings one diff that adds
 * the others to the file the first one left, with the page that uses them all.
 */
export const COMBINATIONS = { "svelte-and-vue": ["svelte-island", "vue-island"] };

/** The path, from a recipe, of the diff of the config that a combination replaces. */
export const CONFIG_DIFF_PATH = "site/astro.config.ts.diff";

/** The registry a recipe installs from. */
export const PUBLIC_REGISTRY = "https://registry.npmjs.org/";

/** Every file under a folder, as paths relative to it, in a stable order. */
function listFiles(folder, prefix = "") {
  return readdirSync(join(folder, prefix), { withFileTypes: true })
    .flatMap((entry) => {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      return entry.isDirectory() ? listFiles(folder, path) : [path];
    })
    .filter((path) => !path.endsWith(".DS_Store"))
    .sort();
}

/** The names of the recipes, sorted. */
export function recipeNames(recipesDir = RECIPES_DIR) {
  return readdirSync(recipesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

/** What kind of file a path of a recipe is: `config` (merged), `packages` (installed), `diff` (applied) or `file` (copied). */
export function kindOf(path) {
  if (path === CONFIG_PATH) return "config";
  if (path === PACKAGES_PATH) return "packages";
  return path.endsWith(".diff") ? "diff" : "file";
}

/** The files of a recipe: the path in the repository, the kind and the absolute path of the fixture. */
export function recipeFiles(name, recipesDir = RECIPES_DIR) {
  const folder = join(recipesDir, name);
  if (!existsSync(folder)) {
    throw new Error(
      `There is no recipe "${name}". The recipes are: ${recipeNames(recipesDir).join(", ")}.`,
    );
  }
  return listFiles(folder).map((path) => ({
    path,
    kind: kindOf(path),
    source: join(folder, path),
  }));
}

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

/** Merge `patch` into `base` without changing either: objects key by key, arrays one after the other, anything else replaced. */
export function mergeConfig(base, patch) {
  if (Array.isArray(base) && Array.isArray(patch)) return [...base, ...patch];
  if (isObject(base) && isObject(patch)) {
    const merged = { ...base };
    for (const [key, value] of Object.entries(patch)) {
      merged[key] = key in base ? mergeConfig(base[key], value) : value;
    }
    return merged;
  }
  return patch;
}

/**
 * What is wrong with the packages a recipe declares, as sentences. An empty list means the declaration is good: an object
 * with only "dependencies", every package in the closed list, and for each one a version range that is not open ("*").
 * It reads nothing and runs nothing, so the rules are tested without a network.
 */
export function declarationProblems(declaration, allowed = ALLOWED_PACKAGES) {
  if (!isObject(declaration)) {
    return [`${PACKAGES_PATH} must be an object with a "dependencies" key.`];
  }
  const problems = Object.keys(declaration)
    .filter((key) => key !== "dependencies")
    .map((key) => `${PACKAGES_PATH} has the key "${key}", and only "dependencies" is read.`);
  const { dependencies } = declaration;
  if (!isObject(dependencies) || Object.keys(dependencies).length === 0) {
    return [
      ...problems,
      `"dependencies" must name at least one package, each with the version range it was tested with.`,
    ];
  }
  for (const [name, range] of Object.entries(dependencies)) {
    if (!allowed.includes(name)) {
      problems.push(
        `"${name}" is not in the closed list of packages a recipe may declare (${allowed.join(", ")}).`,
      );
    }
    const open =
      typeof range !== "string" || range.trim() === "" || semver.validRange(range) === null;
    if (open || semver.validRange(range) === "*") {
      problems.push(
        `"${name}" needs a version range it was tested with, such as "^1.2.3", not ${JSON.stringify(range)}.`,
      );
    }
  }
  return problems;
}

/**
 * The packages a recipe declares, as { name: range }, or {} when it has no packages.json. It throws, naming the recipe and
 * every problem (a package outside the closed list among them), so nothing is applied from a recipe that is not allowed.
 */
export function declaredPackages(name, recipesDir = RECIPES_DIR) {
  const file = recipeFiles(name, recipesDir).find(({ kind }) => kind === "packages");
  if (!file) return {};
  let declaration;
  try {
    declaration = JSON.parse(readFileSync(file.source, "utf8"));
  } catch (error) {
    throw new Error(`Recipe "${name}": ${PACKAGES_PATH} is not valid JSON. ${error.message}`, {
      cause: error,
    });
  }
  const problems = declarationProblems(declaration);
  if (problems.length > 0) throw new Error(`Recipe "${name}": ${problems.join(" ")}`);
  return { ...declaration.dependencies };
}

/** Every difference between two JSON values, as paths such as `scripts.build`. Key order does not count. */
function differences(before, after, path = "") {
  if (isObject(before) && isObject(after)) {
    return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap((key) =>
      differences(before[key], after[key], path ? `${path}.${key}` : key),
    );
  }
  return JSON.stringify(before) === JSON.stringify(after) ? [] : [path];
}

/** The name of the package that a key of the lock file holds: `node_modules/a/node_modules/@b/c` is `@b/c`. */
const lockedName = (key) => key.split("node_modules/").pop();

/**
 * The verdict on a site's manifests before and after a recipe, as { ok, problems }. Each side is
 * `{ packageJson, lock }`, the two files already parsed, and `declared` is { name: range } from the recipe.
 *
 * Allowed: the declared packages added to "dependencies", at a version that satisfies the declared range, and the lock
 * file growing with them. Not allowed: any other change to package.json (a removed or changed dependency, a script, a
 * field), a package added that was not declared, a package that left the lock file or a direct dependency that moved in
 * it, and an added package that does not come from the public registry. The lock file is compared by its packages, not by
 * its bytes: npm may raise a transitive package to satisfy a peer, and may move one to another folder.
 */
export function manifestVerdict(before, after, declared = {}) {
  const problems = [];
  const { packageJson: was, lock: lockBefore } = before;
  const { packageJson: now, lock: lockAfter } = after;

  for (const path of differences(
    { ...was, dependencies: undefined },
    { ...now, dependencies: undefined },
  )) {
    problems.push(`package.json: "${path}" changed.`);
  }

  const dependenciesBefore = was.dependencies ?? {};
  const dependenciesAfter = now.dependencies ?? {};
  for (const [name, range] of Object.entries(dependenciesBefore)) {
    if (!(name in dependenciesAfter)) problems.push(`package.json: "${name}" was removed.`);
    else if (dependenciesAfter[name] !== range) {
      problems.push(`package.json: "${name}" changed from ${range} to ${dependenciesAfter[name]}.`);
    }
  }
  for (const name of Object.keys(dependenciesAfter)) {
    if (!(name in dependenciesBefore) && !(name in declared)) {
      problems.push(`package.json: "${name}" was added, and the recipe does not declare it.`);
    }
  }

  const packagesBefore = lockBefore?.packages ?? {};
  const packagesAfter = lockAfter?.packages ?? {};
  const entries = (packages) => Object.entries(packages).filter(([key]) => key !== "");
  const namesAfter = new Set(entries(packagesAfter).map(([key]) => lockedName(key)));
  const namesBefore = new Set(entries(packagesBefore).map(([key]) => lockedName(key)));
  for (const name of [...namesBefore].filter((name) => !namesAfter.has(name))) {
    problems.push(`package-lock.json: "${name}" is no longer in the lock.`);
  }
  for (const name of Object.keys({ ...was.dependencies, ...was.devDependencies })) {
    const key = `node_modules/${name}`;
    const lockedBefore = packagesBefore[key]?.version;
    const lockedAfter = packagesAfter[key]?.version;
    if (lockedBefore !== lockedAfter) {
      problems.push(`package-lock.json: "${name}" moved from ${lockedBefore} to ${lockedAfter}.`);
    }
  }
  const sourcesBefore = new Set(entries(packagesBefore).map(([key]) => key));
  for (const [key, entry] of entries(packagesAfter)) {
    if (sourcesBefore.has(key) || typeof entry.resolved !== "string") continue;
    if (!entry.resolved.startsWith(PUBLIC_REGISTRY)) {
      problems.push(`package-lock.json: "${lockedName(key)}" comes from ${entry.resolved}.`);
    }
  }

  for (const [name, range] of Object.entries(declared)) {
    if (!(name in dependenciesAfter)) {
      problems.push(`package.json: "${name}" is declared and is not in "dependencies".`);
      continue;
    }
    const version = packagesAfter[`node_modules/${name}`]?.version;
    if (!version) problems.push(`package-lock.json: "${name}" is declared and is not in the lock.`);
    else if (!semver.satisfies(version, range)) {
      problems.push(
        `package-lock.json: "${name}" is at ${version}, which does not satisfy the declared range ${range}.`,
      );
    }
  }
  return { ok: problems.length === 0, problems };
}

/**
 * What stops a generated site from building with public packages and no secret, as sentences (empty when it is clean).
 * `packageJson` and `lock` are the text of the two files, and `hasNpmrc` says whether the site has an `.npmrc`.
 */
export function independenceProblems({ packageJson, lock, hasNpmrc }) {
  const problems = [];
  const manifest = packageJson + lock;
  if (manifest.includes("docs-sitekit")) problems.push("the site depends on the CLI");
  if (hasNpmrc) problems.push("the site has an .npmrc");
  if (/npm\.pkg\.github\.com/.test(manifest)) {
    problems.push("the lockfile points at a private registry");
  }
  return problems;
}

/**
 * Run `npm install` in a site for the packages a recipe declares, from the public registry and with no token: the
 * registry is named on the command line, and the user's npm config (where a token would be) is not read.
 * `lockOnly` updates package.json and the lock file and installs nothing, for a caller that runs `npm ci` next.
 */
export function installPackages(siteFolder, packages, { lockOnly = false } = {}) {
  const specs = Object.entries(packages).map(([name, range]) => `${name}@${range}`);
  const args = ["install", "--no-audit", "--no-fund", "--registry", PUBLIC_REGISTRY];
  if (lockOnly) args.push("--package-lock-only");
  const env = { ...process.env, npm_config_userconfig: devNull };
  delete env.NODE_AUTH_TOKEN;
  delete env.NPM_TOKEN;
  try {
    execFileSync("npm", [...args, ...specs], { cwd: siteFolder, stdio: "pipe", env });
  } catch (error) {
    throw new Error(
      `npm install ${specs.join(" ")} failed in ${siteFolder}. ${String(error.stderr ?? error.message).trim()}`,
      { cause: error },
    );
  }
}

/**
 * Apply a recipe to a repository that has a site made by `init`. Returns the paths it wrote, relative to the repository.
 * A diff that does not apply throws with what `git apply` said. The packages the recipe declares are checked first, so a
 * package outside the closed list stops it before any file is written, and are installed last.
 * Options: `skipDiffs`, the paths (from the recipe) of diffs that are not applied, because the caller applies its own, and
 * a path that is not a diff of the recipe throws. For tests: `recipesDir`, the folder of the recipes, and `install`, called
 * with the folder of the site and the declared packages instead of `installPackages`.
 */
export function applyRecipe(
  name,
  repository,
  { recipesDir = RECIPES_DIR, install = installPackages, skipDiffs = [] } = {},
) {
  const files = recipeFiles(name, recipesDir);
  const diffs = files.filter(({ kind }) => kind === "diff").map(({ path }) => path);
  for (const path of skipDiffs) {
    if (!diffs.includes(path)) {
      throw new Error(
        `Recipe "${name}": there is no diff "${path}" to skip. Its diffs are: ${diffs.join(", ") || "none"}.`,
      );
    }
  }
  const packages = declaredPackages(name, recipesDir);
  const written = [];
  for (const { path, kind, source } of files) {
    if (kind === "packages") continue;
    if (kind === "diff" && skipDiffs.includes(path)) continue;
    if (kind === "diff") {
      try {
        execFileSync("git", ["apply", "--whitespace=nowarn", source], {
          cwd: repository,
          stdio: "pipe",
        });
      } catch (error) {
        throw new Error(
          `Recipe "${name}": ${path} does not apply to the site. ${String(error.stderr ?? error.message).trim()}`,
          { cause: error },
        );
      }
      written.push(path.replace(/\.diff$/, ""));
      continue;
    }
    const target = join(repository, path);
    mkdirSync(dirname(target), { recursive: true });
    if (kind === "config") {
      const current = JSON.parse(readFileSync(target, "utf8"));
      const patch = JSON.parse(readFileSync(source, "utf8"));
      writeFileSync(target, `${JSON.stringify(mergeConfig(current, patch), null, 2)}\n`);
    } else {
      writeFileSync(target, readFileSync(source));
    }
    written.push(path);
  }
  if (Object.keys(packages).length > 0) install(join(repository, SITE_FOLDER), packages);
  return written;
}

/**
 * Apply a combination (see COMBINATIONS) to a repository that has a site made by `init`: the first recipe as it is, each of the
 * others without its diff of `astro.config.ts`, then the folder of the combination. Returns the paths written, in that order.
 * The options are the ones of `applyRecipe`, without `skipDiffs` and `recipesDir`, which a combination decides itself.
 */
export function applyCombination(name, repository, { install = installPackages } = {}) {
  const recipes = COMBINATIONS[name];
  if (!recipes) {
    throw new Error(
      `There is no combination "${name}". The combinations are: ${Object.keys(COMBINATIONS).join(", ")}.`,
    );
  }
  const written = recipes.flatMap((recipe, index) =>
    applyRecipe(recipe, repository, {
      install,
      skipDiffs: index === 0 ? [] : [CONFIG_DIFF_PATH],
    }),
  );
  return [...written, ...applyRecipe(name, repository, { recipesDir: COMBINATIONS_DIR, install })];
}
