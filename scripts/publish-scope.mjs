import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * Whether a push to main must run the full scheduled collect.
 * Schedule and workflow_dispatch do not call this; they always collect.
 * An empty path list fails open so a missing diff cannot skip that collect.
 * @param {readonly string[]} paths
 */
export function pushNeedsFullCollect(paths) {
  const files = [];
  for (const path of paths) {
    const file = path.trim();
    if (file.length > 0) files.push(file);
  }
  if (files.length === 0) return true;
  return files.some((file) => !isImportOnlyPath(file));
}

/**
 * Published-data commits and reviewed inbound files are not a full collect.
 * @param {string} file
 */
export function isImportOnlyPath(file) {
  if (file.startsWith("/") || file.includes("..")) return false;
  return file.startsWith("inbound/verified/") || file.startsWith("src/data/published/");
}

function invokedDirectly() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    const entryUrl = pathToFileURL(realpathSync(entry)).href;
    const moduleUrl = pathToFileURL(realpathSync(fileURLToPath(import.meta.url))).href;
    return entryUrl === moduleUrl;
  } catch {
    return false;
  }
}

if (invokedDirectly()) {
  const needed = pushNeedsFullCollect(readFileSync(0, "utf8").split("\n"));
  process.stdout.write(needed ? "true\n" : "false\n");
}
