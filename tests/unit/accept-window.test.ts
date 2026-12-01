import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { acceptPublished } from "../../scripts/merge-verified";
import { acceptVerified, mergeAccepted, retainAcceptedWindow } from "../../src/bridge/verified";
import { PUBLIC_FEED_CAP } from "../../src/contract/limits";
import { parsePublicItem } from "../../src/contract/schema";
import type { PublicItem } from "../../src/contract/types";

const root = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const ACCEPTED_AT = "2026-12-01T07:57:23Z";
const NOV30 = "inbound/verified/2026-11-30.json";
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("accepted window", () => {
  it("keeps a new original when newer collector rows already fill a small window", () => {
    const collectors = [0, 1, 2].map((index) =>
      item(`arxiv-cs-row-${index}`, `2026-12-02T00:00:0${index}Z`, `https://arxiv.org/abs/2612.0000${index}v1`),
    );
    const accepted = [item("origin-new-public", "2026-11-01T00:00:00Z", "https://x.com/Example/status/100")];
    const windowed = retainAcceptedWindow(collectors, accepted, ["legacy-overflow-id", ...collectors.map((row) => row.id)], 3);

    expect(mergeAccepted(collectors, accepted)).toHaveLength(4);
    expect(windowed.published.map((row) => row.id)).toEqual(["arxiv-cs-row-2", "arxiv-cs-row-1", "origin-new-public"]);
    expect(windowed.published.map((row) => row.id)).not.toContain("arxiv-cs-row-0");
    expect(windowed.historyIds[0]).toBe("legacy-overflow-id");
    expect(windowed.historyIds).toContain("arxiv-cs-row-0");
    expect(windowed.historyIds).toContain("origin-new-public");
    expect(new Set(windowed.historyIds).size).toBe(windowed.historyIds.length);
  });

  it("does not evict when the merged rows still fit", () => {
    const previous = [item("arxiv-cs-one", "2026-12-01T00:00:00Z", "https://arxiv.org/abs/2612.10001v1")];
    const accepted = [item("origin-new-fit", "2026-12-01T01:00:00Z", "https://x.com/Example/status/101")];
    const windowed = retainAcceptedWindow(previous, accepted, ["arxiv-cs-one"]);
    expect(windowed.published.map((row) => row.id)).toEqual(["origin-new-fit", "arxiv-cs-one"]);
    expect(windowed.historyIds).toEqual(["arxiv-cs-one", "origin-new-fit"]);
  });

  it("writes a full window without refusing the new originals", () => {
    const template = publishedTemplate();
    const keptOrigins = [
      clone(template, {
        id: "origin-already-kept-one",
        updatedAt: "2026-11-22T11:21:43Z",
        sourceUrl: "https://arxiv.org/abs/2611.00001v1",
        title: "Pinned origin one",
      }),
      clone(template, {
        id: "origin-already-kept-two",
        updatedAt: "2026-11-22T11:21:44Z",
        sourceUrl: "https://arxiv.org/abs/2611.00002v1",
        title: "Pinned origin two",
      }),
    ];
    const collectors = Array.from({ length: PUBLIC_FEED_CAP - keptOrigins.length }, (_, index) => {
      const updatedAt = new Date(Date.UTC(2026, 11, 2, 0, 0, index)).toISOString().replace(/\.000Z$/, "Z");
      return clone(template, {
        id: `arxiv-cs-window-${String(index).padStart(4, "0")}`,
        updatedAt,
        sourceUrl: `https://arxiv.org/abs/2612.${String(index).padStart(5, "0")}v1`,
        title: `Window row ${String(index).padStart(4, "0")}`,
      });
    });
    const previous = [...keptOrigins, ...collectors];
    const incoming = readAccepted(NOV30, ACCEPTED_AT);
    expect(mergeAccepted(previous, incoming).length).toBe(PUBLIC_FEED_CAP + incoming.length);

    const dir = stage({
      [NOV30]: readFileSync(path.join(root, NOV30), "utf8"),
      "src/data/published/items.json": `${JSON.stringify(previous, null, 2)}\n`,
      "src/data/published/history.json": `${JSON.stringify({
        ids: ["legacy-overflow-id", ...previous.map((row) => row.id)],
      })}\n`,
      "src/data/published/site.json": readFileSync(path.join(root, "src/data/published/site.json"), "utf8"),
    });
    const before = readFileSync(path.join(dir, "src/data/published/items.json"), "utf8");
    const dry = acceptPublished(dir, ["--input", NOV30, "--at", ACCEPTED_AT]);
    expect(dry.code).toBe(0);
    expect(dry.stderr).toBe("");
    expect(JSON.parse(dry.stdout)).toMatchObject({ ok: true, count: incoming.length });
    expect(readFileSync(path.join(dir, "src/data/published/items.json"), "utf8")).toBe(before);

    // The union is past PUBLIC_FEED_CAP. The old write exited 1 with stderr "over-cap".
    const written = acceptPublished(dir, ["--input", NOV30, "--at", ACCEPTED_AT, "--write-published"]);
    expect(written.code).toBe(0);
    expect(written.stderr).toBe("");
    const published = readItems(dir);
    const history = readHistory(dir);
    const publishedIds = published.map((row) => row.id);
    expect(published).toHaveLength(PUBLIC_FEED_CAP);
    for (const row of incoming) expect(publishedIds).toContain(row.id);
    for (const row of keptOrigins) expect(publishedIds).toContain(row.id);
    for (const index of [0, 1, 2, 3]) {
      const evicted = `arxiv-cs-window-${String(index).padStart(4, "0")}`;
      expect(publishedIds).not.toContain(evicted);
      expect(history.ids).toContain(evicted);
    }
    expect(publishedIds).toContain("arxiv-cs-window-0004");
    expect(history.ids[0]).toBe("legacy-overflow-id");
    expect(new Set(history.ids).size).toBe(history.ids.length);
    for (const row of incoming) expect(JSON.stringify(published.find((item) => item.id === row.id))).not.toContain("candidateId");
    expect(JSON.parse(readFileSync(path.join(dir, "src/data/published/site.json"), "utf8")).updatedAt).toBe(ACCEPTED_AT);
  });

  it("accepts inbound/verified/2026-11-30.json into the current full window", () => {
    const dir = stage({
      "inbound/verified/2026-11-22.json": readFileSync(path.join(root, "inbound/verified/2026-11-22.json"), "utf8"),
      [NOV30]: readFileSync(path.join(root, NOV30), "utf8"),
      "src/data/published/items.json": readFileSync(path.join(root, "src/data/published/items.json"), "utf8"),
      "src/data/published/history.json": readFileSync(path.join(root, "src/data/published/history.json"), "utf8"),
      "src/data/published/site.json": readFileSync(path.join(root, "src/data/published/site.json"), "utf8"),
    });
    const previous = readItems(dir);
    const existingHistory = readHistory(dir).ids;
    const incoming = readAccepted(NOV30, ACCEPTED_AT);
    const accepted = ["inbound/verified/2026-11-22.json", NOV30]
      .sort()
      .flatMap((rel) => readAccepted(rel, ACCEPTED_AT));
    const union = mergeAccepted(previous, accepted);
    expect(incoming).toHaveLength(4);

    const result = acceptPublished(dir, ["--all-inbound", "--at", ACCEPTED_AT, "--write-published"]);
    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");
    const published = readItems(dir);
    const history = readHistory(dir);
    const publishedIds = new Set(published.map((row) => row.id));
    expect(published.length).toBeLessThanOrEqual(PUBLIC_FEED_CAP);
    expect(published).toHaveLength(Math.min(union.length, PUBLIC_FEED_CAP));
    for (const row of incoming) {
      expect(publishedIds.has(row.id)).toBe(true);
      expect(JSON.stringify(published.find((item) => item.id === row.id))).not.toContain("candidateId");
    }
    for (const row of previous) {
      if (row.id.startsWith("origin-")) expect(publishedIds.has(row.id)).toBe(true);
    }
    for (const row of previous) {
      if (publishedIds.has(row.id)) continue;
      expect(row.id.startsWith("origin-")).toBe(false);
      expect(history.ids).toContain(row.id);
    }
    for (const id of existingHistory) expect(history.ids).toContain(id);
    for (const row of incoming) expect(history.ids).toContain(row.id);
    expect(new Set(history.ids).size).toBe(history.ids.length);
    const siteAt = JSON.parse(readFileSync(path.join(dir, "src/data/published/site.json"), "utf8")).updatedAt as string;
    const first = JSON.parse(result.stdout) as { unchanged?: boolean };
    const previousSiteAt = JSON.parse(readFileSync(path.join(root, "src/data/published/site.json"), "utf8")).updatedAt as string;
    expect(siteAt).toBe(first.unchanged === true ? previousSiteAt : ACCEPTED_AT);
    for (const row of previous) {
      if (row.id.startsWith("origin-")) continue;
      const after = published.find((item) => item.id === row.id);
      if (!after) continue;
      expect(after.updatedAt).toBe(row.updatedAt);
    }

    const later = "2026-12-01T08:10:00Z";
    const again = acceptPublished(dir, ["--all-inbound", "--at", later, "--write-published"]);
    expect(again.code).toBe(0);
    expect(again.stderr).toBe("");
    expect(JSON.parse(again.stdout)).toMatchObject({ unchanged: true, scheduled: false, added: 0, updated: 0 });
    const second = readItems(dir);
    expect(second).toHaveLength(PUBLIC_FEED_CAP);
    expect(new Set(second.map((row) => row.id))).toEqual(publishedIds);
    expect(JSON.parse(readFileSync(path.join(dir, "src/data/published/site.json"), "utf8")).updatedAt).toBe(siteAt);
    expect(second.map((row) => row.updatedAt)).toEqual(published.map((row) => row.updatedAt));
  });

  it("adds a new origin, skips a canonical duplicate, and does not collect sources", () => {
    const collectedAt = "2026-11-02T00:00:00Z";
    const keptAt = "2026-11-22T11:21:43Z";
    const keptUrl = "https://openai.com/index/synthetic-kept-note";
    const freshUrl = "https://www.anthropic.com/research/synthetic-new-note";
    const collectorUrl = "https://arxiv.org/abs/2611.00077v2";
    const kept = readAcceptedText(verifiedFile([row(keptUrl)]), keptAt)[0];
    if (!kept) throw new Error("missing kept origin");
    const collector = item("arxiv-cs-kept-row", collectedAt, collectorUrl);
    const inbound = "inbound/verified/synthetic-batch.json";
    const dir = stage({
      [inbound]: verifiedFile([row(`${keptUrl}?utm_source=again`), row(freshUrl)]),
      "src/data/published/items.json": `${JSON.stringify([
        { ...collector, displayTitle: "采集行的展示标题" },
        { ...kept, displayTitle: "已写的展示标题" },
      ], null, 2)}\n`,
      "src/data/published/history.json": `${JSON.stringify({ ids: [collector.id, kept.id] })}\n`,
      "src/data/published/site.json": readFileSync(path.join(root, "src/data/published/site.json"), "utf8"),
    });
    const siteBefore = JSON.parse(readFileSync(path.join(dir, "src/data/published/site.json"), "utf8")).updatedAt;
    const calls: string[] = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      calls.push(String(input));
      throw new Error("collect-should-not-fetch");
    }) as typeof fetch;
    let written: ReturnType<typeof acceptPublished>;
    try {
      written = acceptPublished(dir, ["--input", inbound, "--at", ACCEPTED_AT, "--write-published"]);
    } finally {
      globalThis.fetch = originalFetch;
    }
    expect(written.code).toBe(0);
    expect(written.stderr).toBe("");
    expect(calls).toEqual([]);
    expect(existsSync(path.join(dir, "src/data/published/health.json"))).toBe(false);
    expect(existsSync(path.join(dir, "src/data/published/feed-cache.json"))).toBe(false);
    expect(JSON.parse(written.stdout)).toMatchObject({
      ok: true,
      scheduled: false,
      added: 1,
      updated: 0,
      skipped: 1,
    });

    const raw = JSON.parse(readFileSync(path.join(dir, "src/data/published/items.json"), "utf8")) as Array<
      Record<string, unknown>
    >;
    const keptRows = raw.filter((entry) => entry.sourceUrl === kept.sourceUrl);
    expect(keptRows).toHaveLength(1);
    expect(keptRows[0]).toMatchObject({
      id: kept.id,
      updatedAt: keptAt,
      displayTitle: "已写的展示标题",
      title: kept.title,
    });
    const collectorRow = raw.find((entry) => entry.id === collector.id);
    expect(collectorRow).toMatchObject({ updatedAt: collectedAt, displayTitle: "采集行的展示标题" });
    const fresh = raw.filter((entry) => entry.sourceUrl === freshUrl);
    expect(fresh).toHaveLength(1);
    expect(String(fresh[0]?.id)).toMatch(/^origin-/);
    expect(fresh[0]?.updatedAt).toBe(ACCEPTED_AT);
    expect(raw.some((entry) => entry.id !== collector.id && entry.id !== kept.id && entry.sourceUrl === collectorUrl)).toBe(false);
    expect(JSON.parse(readFileSync(path.join(dir, "src/data/published/site.json"), "utf8")).updatedAt).toBe(ACCEPTED_AT);
    expect(siteBefore).not.toBe(ACCEPTED_AT);

    const duplicateOnly = "inbound/verified/synthetic-duplicate.json";
    const dupDir = path.join(dir, duplicateOnly);
    mkdirSync(path.dirname(dupDir), { recursive: true });
    writeFileSync(dupDir, verifiedFile([row("https://arxiv.org/abs/2611.00077")]));
    const skippedPaper = acceptPublished(dir, ["--input", duplicateOnly, "--at", "2026-12-01T09:00:00Z", "--write-published"]);
    expect(skippedPaper.code).toBe(0);
    expect(JSON.parse(skippedPaper.stdout)).toMatchObject({ unchanged: true, scheduled: false, added: 0, updated: 0, skipped: 1 });
    const afterPaper = JSON.parse(readFileSync(path.join(dir, "src/data/published/items.json"), "utf8")) as Array<
      Record<string, unknown>
    >;
    expect(afterPaper.find((entry) => entry.id === collector.id)).toMatchObject({
      updatedAt: collectedAt,
      displayTitle: "采集行的展示标题",
    });
    expect(afterPaper.some((entry) => String(entry.id).startsWith("origin-") && String(entry.sourceUrl).includes("2611.00077"))).toBe(false);
    expect(JSON.parse(readFileSync(path.join(dir, "src/data/published/site.json"), "utf8")).updatedAt).toBe(ACCEPTED_AT);
  });

  it("updates one origin and keeps a display title without bumping other rows", () => {
    const collectedAt = "2026-11-02T00:00:03Z";
    const keptAt = "2026-11-22T11:21:43Z";
    const keptUrl = "https://deepmind.google/blog/synthetic-kept-note";
    const kept = readAcceptedText(verifiedFile([row(keptUrl, "合成公开标题一二")]), keptAt)[0];
    if (!kept) throw new Error("missing kept origin");
    const collector = item("arxiv-cs-other-row", collectedAt, "https://arxiv.org/abs/2611.00088v1");
    const inbound = "inbound/verified/synthetic-update.json";
    const dir = stage({
      [inbound]: verifiedFile([row(keptUrl, "改写后的公开标题")]),
      "src/data/published/items.json": `${JSON.stringify([
        { ...collector, displayTitle: "另一行的展示标题" },
        { ...kept, displayTitle: "保留的展示标题" },
      ], null, 2)}\n`,
      "src/data/published/history.json": `${JSON.stringify({ ids: [collector.id, kept.id] })}\n`,
      "src/data/published/site.json": readFileSync(path.join(root, "src/data/published/site.json"), "utf8"),
    });
    const written = acceptPublished(dir, ["--input", inbound, "--at", ACCEPTED_AT, "--write-published"]);
    expect(written.code).toBe(0);
    expect(written.stderr).toBe("");
    expect(JSON.parse(written.stdout)).toMatchObject({ scheduled: false, added: 0, updated: 1, skipped: 0 });
    const raw = JSON.parse(readFileSync(path.join(dir, "src/data/published/items.json"), "utf8")) as Array<
      Record<string, unknown>
    >;
    expect(raw.map((entry) => entry.id)).toEqual([collector.id, kept.id]);
    expect(raw[0]).toMatchObject({ updatedAt: collectedAt, displayTitle: "另一行的展示标题", title: collector.title });
    expect(raw[1]).toMatchObject({
      id: kept.id,
      title: "改写后的公开标题",
      displayTitle: "保留的展示标题",
      updatedAt: ACCEPTED_AT,
    });
    expect(existsSync(path.join(dir, "src/data/published/health.json"))).toBe(false);
  });
});

function stage(files: Record<string, string>): string {
  const dir = mkdtempSync(path.join(tmpdir(), "accept-window-"));
  dirs.push(dir);
  for (const [rel, text] of Object.entries(files)) {
    const target = path.join(dir, rel);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, text);
  }
  return dir;
}

function readItems(dir: string): PublicItem[] {
  const parsed = JSON.parse(readFileSync(path.join(dir, "src/data/published/items.json"), "utf8")) as unknown[];
  return parsed.map((entry) => {
    const result = parsePublicItem(entry);
    if (!result.ok) throw new Error(result.errors.join("\n"));
    return result.value;
  });
}

function readHistory(dir: string): { ids: string[] } {
  const parsed = JSON.parse(readFileSync(path.join(dir, "src/data/published/history.json"), "utf8")) as { ids?: unknown };
  if (!Array.isArray(parsed.ids)) throw new Error("history-ledger-invalid");
  return { ids: parsed.ids.filter((id): id is string => typeof id === "string") };
}

function readAccepted(rel: string, at: string): PublicItem[] {
  return readAcceptedText(readFileSync(path.join(root, rel), "utf8"), at);
}

function readAcceptedText(text: string, at: string): PublicItem[] {
  const decided = acceptVerified(text, at);
  if (!decided.ok) throw new Error(decided.errors.join("\n"));
  if (decided.value.refusals.length > 0) throw new Error(decided.value.refusals.map((row) => row.reasons.join(",")).join("\n"));
  return decided.value.items;
}

function verifiedFile(items: Array<Record<string, unknown>>): string {
  return JSON.stringify({ kind: "verified-public-origins", schemaVersion: 1, items });
}

function row(evidenceUrl: string, title = "合成公开标题一二"): Record<string, unknown> {
  return {
    evidenceUrl,
    title,
    facts: ["这条事实是为测试新写的。"],
    sourceLabel: "合成来源",
    discoveredVia: "scys-private-bridge",
    verified: true,
    endorsement: false,
    sourcePublishedAt: {
      raw: "2026-11-20",
      year: 2026,
      month: 11,
      day: 20,
      time: null,
      timezone: null,
      certainty: "date-only",
    },
  };
}

function publishedTemplate(): PublicItem {
  const parsed = JSON.parse(readFileSync(path.join(root, "src/data/published/items.json"), "utf8")) as unknown[];
  for (const entry of parsed) {
    const result = parsePublicItem(entry);
    if (result.ok && !result.value.id.startsWith("origin-")) return result.value;
  }
  throw new Error("missing published template");
}

function clone(template: PublicItem, patch: Pick<PublicItem, "id" | "updatedAt" | "sourceUrl" | "title">): PublicItem {
  return { ...template, ...patch };
}

function item(id: string, updatedAt: string, sourceUrl: string): PublicItem {
  return {
    id,
    title: `Title for ${id}`,
    topics: ["新闻"],
    priority: "P2",
    facts: ["标题：示例"],
    inferences: ["不能判断买方。"],
    analysis: "只保留标题和链接。",
    sourceName: "Example",
    sourceUrl,
    sourcePublishedAt: {
      raw: null,
      year: null,
      month: null,
      day: null,
      time: null,
      timezone: null,
      certainty: "unknown",
    },
    updatedAt,
    coverage: { completeness: "partial", examinedCount: 1, completeCount: 1, warnings: ["只核过一条。"] },
    status: "published",
    demo: false,
    publication: { confirmed: true, note: "测试条目" },
  };
}
