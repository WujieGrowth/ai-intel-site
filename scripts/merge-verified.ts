import { readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { acceptVerified, isReviewedArtifactPath, retainAcceptedWindow } from "../src/bridge/verified";
import { parsePublicItem } from "../src/contract/schema";
import { isUpdatedAt } from "../src/contract/dates";
import type { PublicItem } from "../src/contract/types";
import { parseHistoryLedger, retainHistoryEntries, serializeHistoryLedger } from "../src/data/history-ledger";

const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));

export interface AcceptRun {
  code: number;
  stdout: string;
  stderr: string;
}

/** Validate a reviewed artifact and, with --write-published, fold it into the live window. */
export function acceptPublished(rootDir: string, argv: readonly string[]): AcceptRun {
  const args = readArgs(argv);
  if (!args.ok) return fail(2, args.error);
  if (!isUpdatedAt(args.at)) return fail(1, "bad-updatedAt");

  const listed = args.allInbound ? listInbound(rootDir) : { ok: true as const, rels: [repoRelative(rootDir, args.input)] };
  if (!listed.ok) return fail(1, listed.error);
  const rels = listed.rels;
  if (rels.some((rel) => !rel || !isReviewedArtifactPath(rel))) return fail(1, "refused-path");

  const accepted: PublicItem[] = [];
  for (const rel of rels) {
    if (!rel) continue;
    let text = "";
    try {
      text = readFileSync(path.join(rootDir, rel), "utf8");
    } catch {
      return fail(1, "missing-file");
    }
    if (text.length > 64_000) return fail(1, "file-too-large");
    const decided = acceptVerified(text, args.at);
    if (!decided.ok) return fail(1, decided.errors.join("\n"));
    if (decided.value.refusals.length > 0) {
      const reasons = [...new Set(decided.value.refusals.flatMap((row) => row.reasons))];
      return fail(1, reasons.join("\n"));
    }
    accepted.push(...decided.value.items);
  }

  if (!args.writePublished) {
    return okRun({
      ok: true,
      scheduled: false,
      count: accepted.length,
      ids: accepted.map((item) => item.id),
    });
  }

  if (accepted.length === 0) {
    return okRun({ ok: true, scheduled: false, unchanged: true, count: 0 });
  }

  const itemsPath = path.join(rootDir, "src/data/published/items.json");
  const historyPath = path.join(rootDir, "src/data/published/history.json");
  const sitePath = path.join(rootDir, "src/data/published/site.json");
  const previous = JSON.parse(readFileSync(itemsPath, "utf8")) as unknown;
  if (!Array.isArray(previous)) return fail(1, "published-items-invalid");
  const parsedPrevious: PublicItem[] = [];
  for (const entry of previous) {
    const result = parsePublicItem(entry);
    if (!result.ok) return fail(1, "published-items-invalid");
    parsedPrevious.push(result.value);
  }
  let ledger;
  try {
    ledger = parseHistoryLedger(JSON.parse(readFileSync(historyPath, "utf8")));
  } catch {
    return fail(1, "history-ledger-invalid");
  }
  const windowed = retainAcceptedWindow(parsedPrevious, accepted, ledger.ids);
  const entries = retainHistoryEntries(windowed.historyIds, ledger.entries, [...parsedPrevious, ...accepted]);
  const site = JSON.parse(readFileSync(sitePath, "utf8")) as { updatedAt: string };
  site.updatedAt = args.at;
  writeFileSync(itemsPath, `${JSON.stringify(windowed.published, null, 2)}\n`);
  writeFileSync(historyPath, serializeHistoryLedger(windowed.historyIds, entries));
  writeFileSync(sitePath, `${JSON.stringify(site, null, 2)}\n`);
  return okRun({
    ok: true,
    scheduled: false,
    count: accepted.length,
    ids: accepted.map((item) => item.id),
  });
}

function listInbound(rootDir: string): { ok: true; rels: string[] } | { ok: false; error: string } {
  const dir = path.join(rootDir, "inbound/verified");
  try {
    const names = readdirSync(dir);
    return {
      ok: true,
      rels: names.filter((name) => name.endsWith(".json")).map((name) => `inbound/verified/${name}`).sort(),
    };
  } catch {
    return { ok: false, error: "missing-file" };
  }
}

function repoRelative(rootDir: string, input: string): string | null {
  const abs = path.resolve(rootDir, input);
  const relative = path.relative(rootDir, abs);
  if (relative.startsWith("..") || path.isAbsolute(relative)) return null;
  return relative.split(path.sep).join("/");
}

function fail(code: number, error: string): AcceptRun {
  return { code, stdout: "", stderr: `${error}\n` };
}

function okRun(payload: unknown): AcceptRun {
  return { code: 0, stdout: `${JSON.stringify(payload)}\n`, stderr: "" };
}

function invokedDirectly(): boolean {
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

function readArgs(
  argv: readonly string[],
): { ok: true; input: string; allInbound: boolean; at: string; writePublished: boolean } | { ok: false; error: string } {
  let input = "";
  let at = "";
  let writePublished = false;
  let allInbound = false;
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index] ?? "";
    if (token === "--write-published") {
      writePublished = true;
      continue;
    }
    if (token === "--all-inbound") {
      allInbound = true;
      continue;
    }
    if (token === "--input" || token === "--at") {
      const value = argv[index + 1];
      if (!value || value.startsWith("--")) return { ok: false, error: `missing-value:${token}` };
      if (token === "--input") input = value;
      else at = value;
      index += 1;
      continue;
    }
    return { ok: false, error: `unknown-arg:${token}` };
  }
  if (!allInbound && !input) return { ok: false, error: "missing-flag:--input" };
  if (!at) return { ok: false, error: "missing-flag:--at" };
  return { ok: true, input, allInbound, at, writePublished };
}

if (invokedDirectly()) {
  const result = acceptPublished(root, process.argv.slice(2));
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  process.exit(result.code);
}
