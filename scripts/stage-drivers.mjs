/** Copy the actual runtime dependency closure of drivers used outside Next's standalone trace. */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const root = path.resolve("node_modules");
const output = path.resolve(process.argv[2] || "/drivers");
const visited = new Set();
function copyPackage(name, requireFrom, optional = false) {
  let directory;
  try {
    directory = path.dirname(requireFrom.resolve(name));
    while (
      !fs.existsSync(path.join(directory, "package.json")) ||
      JSON.parse(fs.readFileSync(path.join(directory, "package.json"), "utf8")).name !== name
    ) {
      const parent = path.dirname(directory);
      if (parent === directory) throw new Error(`Could not locate package ${name}`);
      directory = parent;
    }
  } catch (error) {
    if (optional) return;
    throw error;
  }
  if (visited.has(directory)) return;
  visited.add(directory);
  const relative = path.relative(root, directory);
  if (relative.startsWith("..") || path.isAbsolute(relative))
    throw new Error("Driver escaped node_modules");
  fs.cpSync(directory, path.join(output, relative), { recursive: true });
  const manifest = JSON.parse(fs.readFileSync(path.join(directory, "package.json"), "utf8"));
  const requireChild = createRequire(path.join(directory, "package.json"));
  for (const dependency of Object.keys(manifest.dependencies || {}))
    copyPackage(dependency, requireChild);
  for (const dependency of Object.keys(manifest.optionalDependencies || {}))
    copyPackage(dependency, requireChild, true);
}
fs.mkdirSync(output, { recursive: true });
const requireRoot = createRequire(path.resolve("package.json"));
for (const name of ["pg", "mysql2", "better-sqlite3", "drizzle-orm"])
  copyPackage(name, requireRoot);
