import { checkSourceDate } from "../contract/dates";
import { exactKeys, isPlainObject, stringIssues } from "../contract/inspect";
import type { PublicItem, SourcePublishedAt } from "../contract/types";

/** Public path of the back-issue index. Same shape as `about/`. */
export const BACK_ISSUE_PAGE = "back-issues/";

/** Static page size. The published window cap is unchanged. */
export const BACK_ISSUE_PAGE_SIZE = 20;

const ENTRY_KEYS = ["id", "title", "sourceName", "sourceUrl", "sourcePublishedAt"] as const;
const ID_PATTERN = /^[a-z][a-z0-9-]{2,78}$/;
const MEMBER_MARKER = /生财|scys/i;

/**
 * Title and official link for one id already recorded in the public ledger.
 * Dates are copied at the precision the source gave. No facts or analysis.
 */
export interface HistoryIndexEntry {
  id: string;
  title: string;
  sourceName: string;
  sourceUrl: string;
  sourcePublishedAt: SourcePublishedAt;
}

export interface HistoryLedger {
  ids: string[];
  entries: HistoryIndexEntry[];
}

export function serializeHistoryLedger(ids: readonly string[], entries: readonly HistoryIndexEntry[]): string {
  return `${JSON.stringify({ ids, entries }, null, 2)}\n`;
}

/** Ids stay in ledger order. A missing or non-array `entries` field is an empty catalog. */
export function parseHistoryLedger(value: unknown): HistoryLedger {
  if (!isPlainObject(value) || !Array.isArray(value.ids)) throw new Error("history-ledger-invalid");
  if ("entries" in value && value.entries !== undefined && !Array.isArray(value.entries)) {
    throw new Error("history-ledger-invalid");
  }
  const ids = value.ids.filter((id): id is string => typeof id === "string" && id.length > 0);
  const rawEntries = Array.isArray(value.entries) ? value.entries : [];
  const entries: HistoryIndexEntry[] = [];
  const seen = new Set<string>();
  for (const raw of rawEntries) {
    const parsed = parseHistoryEntry(raw);
    if (!parsed || seen.has(parsed.id)) throw new Error("history-ledger-invalid");
    seen.add(parsed.id);
    entries.push(parsed);
  }
  return { ids, entries };
}

export function parseHistoryEntry(value: unknown): HistoryIndexEntry | null {
  if (!isPlainObject(value)) return null;
  if (exactKeys(value, ENTRY_KEYS, "$").length > 0) return null;
  if (typeof value.id !== "string" || typeof value.title !== "string") return null;
  if (typeof value.sourceName !== "string" || typeof value.sourceUrl !== "string") return null;
  if (checkSourceDate(value.sourcePublishedAt, "$.sourcePublishedAt").length > 0) return null;
  return entryFromFields({
    id: value.id,
    title: value.title,
    sourceName: value.sourceName,
    sourceUrl: value.sourceUrl,
    sourcePublishedAt: value.sourcePublishedAt as SourcePublishedAt,
  });
}

/** A visible published row can fill a missing catalog slot. Member text and demo rows cannot. */
export function historyEntryFromItem(item: PublicItem): HistoryIndexEntry | null {
  if (item.demo !== false || item.status !== "published" || item.publication.confirmed !== true) return null;
  return entryFromFields(item);
}

/**
 * Keep the first recorded title and source date for an id.
 * A later copy must not add a clock, year, or timezone the ledger did not already have.
 * Entries whose ids are outside the public ledger are left out.
 */
export function retainHistoryEntries(
  ids: readonly string[],
  existing: readonly HistoryIndexEntry[],
  items: readonly PublicItem[],
): HistoryIndexEntry[] {
  const allowed = new Set(ids);
  const prior = new Map<string, HistoryIndexEntry>();
  for (const entry of existing) {
    if (!allowed.has(entry.id) || prior.has(entry.id)) continue;
    prior.set(entry.id, entry);
  }
  const fresh = new Map<string, HistoryIndexEntry>();
  for (const item of items) {
    if (!allowed.has(item.id) || prior.has(item.id) || fresh.has(item.id)) continue;
    const entry = historyEntryFromItem(item);
    if (entry) fresh.set(item.id, entry);
  }
  const entries: HistoryIndexEntry[] = [];
  for (const id of ids) {
    const entry = prior.get(id) ?? fresh.get(id);
    if (entry) entries.push(entry);
  }
  return entries;
}

/**
 * Ledger ids that are neither in the live window nor withheld (future quarantine).
 * Ids with no stored title and official link are skipped rather than invented.
 */
export function rolledOffEntries(
  ids: readonly string[],
  entries: readonly HistoryIndexEntry[],
  liveIds: ReadonlySet<string>,
  withheldIds: ReadonlySet<string> = new Set(),
): HistoryIndexEntry[] {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const listed: HistoryIndexEntry[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id) || liveIds.has(id) || withheldIds.has(id)) continue;
    seen.add(id);
    const entry = byId.get(id);
    if (entry) listed.push(entry);
  }
  return listed;
}

/** Internal detail path when that page still exists. Otherwise the official source URL. */
export function backIssueHref(entry: HistoryIndexEntry, liveIds: ReadonlySet<string>): string {
  if (liveIds.has(entry.id)) return `items/${entry.id}/`;
  return entry.sourceUrl;
}

export function quarantineIds(health: unknown): Set<string> {
  if (!isPlainObject(health) || !Array.isArray(health.quarantine)) return new Set();
  const ids = new Set<string>();
  for (const row of health.quarantine) {
    if (isPlainObject(row) && typeof row.id === "string" && row.id.length > 0) ids.add(row.id);
  }
  return ids;
}

function entryFromFields(input: {
  id: string;
  title: string;
  sourceName: string;
  sourceUrl: string;
  sourcePublishedAt: SourcePublishedAt;
}): HistoryIndexEntry | null {
  if (!ID_PATTERN.test(input.id)) return null;
  if (stringIssues(input.title, "$.title", 4, 180).length > 0) return null;
  if (stringIssues(input.sourceName, "$.sourceName", 2, 80).length > 0) return null;
  if (!isOfficialHttps(input.sourceUrl)) return null;
  if (mentionsMember(input.id) || mentionsMember(input.title) || mentionsMember(input.sourceName) || mentionsMember(input.sourceUrl)) {
    return null;
  }
  return {
    id: input.id,
    title: input.title,
    sourceName: input.sourceName,
    sourceUrl: input.sourceUrl,
    sourcePublishedAt: cloneDate(input.sourcePublishedAt),
  };
}

function mentionsMember(value: string): boolean {
  return MEMBER_MARKER.test(value);
}

function isOfficialHttps(value: string): boolean {
  if (!/^https:\/\/[^\s]+$/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.username.length === 0 && url.password.length === 0;
  } catch {
    return false;
  }
}

function cloneDate(date: SourcePublishedAt): SourcePublishedAt {
  return {
    raw: date.raw,
    year: date.year,
    month: date.month,
    day: date.day,
    time: date.time,
    timezone: date.timezone,
    certainty: date.certainty,
  };
}
