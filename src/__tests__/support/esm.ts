import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/**
 * Call a function of an ES module from the scripts folder and return what it gives back as JSON.
 * Jest here runs as CommonJS and the scripts are ES modules that read `import.meta`, so they run in a node process of their own.
 * The arguments go on stdin, not on the command line: Linux refuses one argument over 128 KiB (`E2BIG`), and a lockfile is bigger.
 */
export function callModule<T>(file: string, name: string, ...args: unknown[]): T {
  const script = [
    'const { readFileSync } = await import("node:fs");',
    `const module = await import(${JSON.stringify(pathToFileURL(file).href)});`,
    `const result = await module[${JSON.stringify(name)}](...JSON.parse(readFileSync(0, "utf8")));`,
    "process.stdout.write(JSON.stringify(result ?? null));",
  ].join("\n");
  const output = execFileSync("node", ["--input-type=module", "-e", script], {
    encoding: "utf8",
    input: JSON.stringify(args),
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["pipe", "pipe", "pipe"],
  });
  return JSON.parse(output) as T;
}
