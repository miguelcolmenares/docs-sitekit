// Write the package-lock.json of a flavor: `node scripts/flavor-lock.mjs vue`.
//
// A site made with a flavor has its own package.json and package-lock.json (template/flavors/<name>/), because
// `npm ci` needs a lock that matches the manifest, and the manifest of a Vue site has no React in it. The lock is
// made in a temporary folder, from the public registry only, so it holds no path of this machine and no private
// registry:
//
//   1. the manifest of the flavor is copied there, and so is a lock to start from: the one the flavor already has, so a
//      run with nothing changed writes the same file, or with --from-template the lock of the template, so every
//      package the two share is the version the template was tested with, and only what the flavor adds is new;
//   2. `npm install --package-lock-only` resolves the manifest against that lock (it writes no node_modules and runs no
//      script), which also drops what the manifest no longer lists;
//   3. the result is written back to the flavor, and `npm ci --dry-run` proves the lock matches the manifest.
//
// Run it again after a change to template/flavors/<name>/package.json, and commit the lock with the manifest.
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TEMPLATE_DIR, readFlavor } from "./flavors.mjs";

const REGISTRY = "https://registry.npmjs.org/";

/** The folder of a flavor and its two files, read from the template folder. */
function flavorPaths(name, template) {
  readFlavor(name, template);
  const folder = join(template, "flavors", name);
  return {
    folder,
    manifest: join(folder, "package.json"),
    lock: join(folder, "package-lock.json"),
  };
}

/**
 * Write the lock of a flavor. Returns the path of the lock. `fromTemplate` starts from the lock of the template and not
 * from the flavor's own.
 */
export function writeFlavorLock(name, { template = TEMPLATE_DIR, fromTemplate = false } = {}) {
  const paths = flavorPaths(name, template);
  const work = mkdtempSync(join(tmpdir(), `sitekit-lock-${name}-`));
  try {
    copyFileSync(paths.manifest, join(work, "package.json"));
    const seed =
      !fromTemplate && existsSync(paths.lock) ? paths.lock : join(template, "package-lock.json");
    copyFileSync(seed, join(work, "package-lock.json"));
    const env = { ...process.env, npm_config_registry: REGISTRY };
    const flags = ["--ignore-scripts", "--no-audit", "--no-fund"];
    const install = spawnSync("npm", ["install", "--package-lock-only", ...flags], {
      cwd: work,
      env,
      encoding: "utf8",
    });
    if (install.status !== 0)
      throw new Error(`npm install failed:\n${install.stdout}${install.stderr}`);
    const proof = spawnSync("npm", ["ci", "--dry-run", ...flags], {
      cwd: work,
      env,
      encoding: "utf8",
    });
    if (proof.status !== 0)
      throw new Error(`npm ci does not accept the lock:\n${proof.stdout}${proof.stderr}`);
    writeFileSync(paths.lock, readFileSync(join(work, "package-lock.json")));
    return paths.lock;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

if (import.meta.filename === process.argv[1]) {
  const [name, ...flags] = process.argv.slice(2);
  if (!name) {
    console.error("Usage: node scripts/flavor-lock.mjs <flavor> [--from-template]");
    process.exit(2);
  }
  console.log(
    `wrote ${writeFlavorLock(name, { fromTemplate: flags.includes("--from-template") })}`,
  );
}
