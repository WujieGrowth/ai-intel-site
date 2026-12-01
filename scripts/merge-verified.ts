import { readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { acceptVerified, isReviewedArtifactPath, retainAcceptedWindow } from "../src/bridge/verified";
import { evidenceDedupKey } from "../src/collect/canonical";
import { isUpdatedAt } from "../src/contract/dates";
import { PUBLIC_ITEM_KEYS } from "../src/contract/fields";
import { findForbiddenKeys, isPlainObject, unsafeTextIssues } from "../src/contract/inspect";
import { parsePublicItem } from "../src/contract/schema";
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

  const report = {
    ok: true as const,
    scheduled: false as const,
    count: accepted.length,
    ids: accepted.map((item) => item.id),
  };
  if (!args.writePublished) return okRun(report);
  if (accepted.length === 0) {
    return okRun({ ok: true, scheduled: false, unchanged: true, count: 0, added: 0, updated: 0, skipped: 0 });
  }

  const itemsPath = path.join(rootDir, "src/data/published/items.json");
  const historyPath = path.join(rootDir, "src/data/published/history.json");
  const sitePath = path.join(rootDir, "src/data/published/site.json");
  const loaded = loadPublished(itemsPath, historyPath, sitePath);
  if (!loaded.ok) return fail(1, loaded.error);
  const folded = foldAccepted(loaded, accepted);
  if (!folded.changed) {
    return okRun({
      ok: true,
      scheduled: false,
      unchanged: true,
      count: accepted.length,
      added: folded.added,
      updated: folded.updated,
      skipped: folded.skipped,
    });
  }
  if (typeof loaded.site.updatedAt !== "string") return fail(1, "published-items-invalid");
  writeFileSync(itemsPath, folded.itemsText);
  if (folded.historyChanged) writeFileSync(historyPath, folded.historyText);
  loaded.site.updatedAt = args.at;
  writeFileSync(sitePath, `${JSON.stringify(loaded.site, null, 2)}\n`);
  return okRun({ ...report, added: folded.added, updated: folded.updated, skipped: folded.skipped });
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

interface LoadedPublished {
  rawItems: unknown[];
  parsed: PublicItem[];
  rawById: Map<string, unknown>;
  historyIds: string[];
  historyEntries: ReturnType<typeof parseHistoryLedger>["entries"];
  site: Record<string, unknown>;
}

interface FoldedImport {
  changed: boolean;
  itemsText: string;
  historyText: string;
  historyChanged: boolean;
  added: number;
  updated: number;
  skipped: number;
}

const PUBLIC_KEYS = new Set<string>(PUBLIC_ITEM_KEYS);

/**
 * Fold verified rows into the current window.
 * A canonical URL already published is not inserted again. The same origin with
 * changed public text is updated in place. Other rows keep their written fields
 * and updatedAt. This does not fetch scheduled sources.
 */
function foldAccepted(loaded: LoadedPublished, accepted: readonly PublicItem[]): FoldedImport {
  const byKey = new Map<string, PublicItem>();
  for (const item of loaded.parsed) {
    const key = dedupKey(item.sourceUrl);
    if (!byKey.has(key)) byKey.set(key, item);
  }
  const pending = new Map<string, PublicItem>();
  const replacements = new Map<string, PublicItem>();
  let skipped = 0;
  let updated = 0;
  for (const item of accepted) {
    const key = dedupKey(item.sourceUrl);
    const existing = byKey.get(key);
    if (!existing) {
      pending.set(item.id, item);
      byKey.set(key, item);
      continue;
    }
    if (existing.id !== item.id || samePublicContent(existing, item)) {
      skipped += 1;
      continue;
    }
    if (pending.has(existing.id)) {
      pending.set(existing.id, item);
      byKey.set(key, item);
      continue;
    }
    replacements.set(existing.id, item);
    byKey.set(key, item);
    updated += 1;
  }

  const added = pending.size;
  if (added === 0 && updated === 0) {
    return { changed: false, itemsText: "", historyText: "", historyChanged: false, added, updated, skipped };
  }

  if (added === 0) {
    const publishedRaw = loaded.rawItems.map((raw, index) => {
      const next = replacements.get(loaded.parsed[index]?.id ?? "");
      return next ? preserveWritten(raw, next) : raw;
    });
    return {
      changed: true,
      itemsText: `${JSON.stringify(publishedRaw, null, 2)}\n`,
      historyText: "",
      historyChanged: false,
      added,
      updated,
      skipped,
    };
  }

  const base = loaded.parsed.map((item) => replacements.get(item.id) ?? item);
  const windowed = retainAcceptedWindow(base, [...pending.values()], loaded.historyIds);
  const publishedRaw = windowed.published.map((item) => {
    const replaced = replacements.get(item.id);
    if (replaced) return preserveWritten(loaded.rawById.get(item.id), replaced);
    const raw = loaded.rawById.get(item.id);
    if (raw !== undefined) return raw;
    return pending.get(item.id) ?? item;
  });
  const historyEntries = retainHistoryEntries(windowed.historyIds, loaded.historyEntries, [
    ...base,
    ...pending.values(),
  ]);
  const historyText = serializeHistoryLedger(windowed.historyIds, historyEntries);
  const historyChanged = historyText !== serializeHistoryLedger(loaded.historyIds, loaded.historyEntries);
  return {
    changed: true,
    itemsText: `${JSON.stringify(publishedRaw, null, 2)}\n`,
    historyText,
    historyChanged,
    added,
    updated,
    skipped,
  };
}

function loadPublished(
  itemsPath: string,
  historyPath: string,
  sitePath: string,
): { ok: true } & LoadedPublished | { ok: false; error: string } {
  let rawItems: unknown;
  let history: unknown;
  let site: unknown;
  try {
    rawItems = JSON.parse(readFileSync(itemsPath, "utf8"));
    history = JSON.parse(readFileSync(historyPath, "utf8"));
    site = JSON.parse(readFileSync(sitePath, "utf8"));
  } catch {
    return { ok: false, error: "published-items-invalid" };
  }
  if (!Array.isArray(rawItems) || !isPlainObject(site)) return { ok: false, error: "published-items-invalid" };
  const parsed: PublicItem[] = [];
  const rawById = new Map<string, unknown>();
  for (const entry of rawItems) {
    if (findForbiddenKeys(entry).length > 0 || unsafeTextIssues(entry).length > 0) {
      return { ok: false, error: "published-items-invalid" };
    }
    const result = parsePublicItem(projectPublicItem(entry));
    if (!result.ok) return { ok: false, error: "published-items-invalid" };
    if (rawById.has(result.value.id)) return { ok: false, error: "published-items-invalid" };
    parsed.push(result.value);
    rawById.set(result.value.id, entry);
  }
  let ledger;
  try {
    ledger = parseHistoryLedger(history);
  } catch {
    return { ok: false, error: "history-ledger-invalid" };
  }
  return { ok: true, rawItems, parsed, rawById, historyIds: ledger.ids, historyEntries: ledger.entries, site };
}

function projectPublicItem(value: unknown): unknown {
  if (!isPlainObject(value)) return value;
  const projected: Record<string, unknown> = {};
  for (const key of PUBLIC_ITEM_KEYS) projected[key] = value[key];
  return projected;
}

function preserveWritten(previous: unknown, next: PublicItem): Record<string, unknown> {
  const written: Record<string, unknown> = { ...next };
  if (!isPlainObject(previous)) return written;
  for (const [key, value] of Object.entries(previous)) {
    if (PUBLIC_KEYS.has(key)) continue;
    if (findForbiddenKeys({ [key]: value }).length > 0) continue;
    written[key] = value;
  }
  return written;
}

function samePublicContent(left: PublicItem, right: PublicItem): boolean {
  return publicSignature(left) === publicSignature(right);
}

function publicSignature(item: PublicItem): string {
  return JSON.stringify({
    id: item.id,
    title: item.title,
    topics: item.topics,
    priority: item.priority,
    facts: item.facts,
    inferences: item.inferences,
    analysis: item.analysis,
    sourceName: item.sourceName,
    sourceUrl: item.sourceUrl,
    sourcePublishedAt: {
      raw: item.sourcePublishedAt.raw,
      year: item.sourcePublishedAt.year,
      month: item.sourcePublishedAt.month,
      day: item.sourcePublishedAt.day,
      time: item.sourcePublishedAt.time,
      timezone: item.sourcePublishedAt.timezone,
      certainty: item.sourcePublishedAt.certainty,
    },
    coverage: {
      completeness: item.coverage.completeness,
      examinedCount: item.coverage.examinedCount,
      completeCount: item.coverage.completeCount,
      warnings: item.coverage.warnings,
    },
    status: item.status,
    demo: item.demo,
    publication: {
      confirmed: item.publication.confirmed,
      note: item.publication.note,
    },
  });
}

function dedupKey(url: string): string {
  return evidenceDedupKey(url) ?? url;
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
