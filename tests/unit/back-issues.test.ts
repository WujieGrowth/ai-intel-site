import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { acceptPublished } from "../../scripts/merge-verified";
import type { PublicItem, SourcePublishedAt } from "../../src/contract/types";
import {
  BACK_ISSUE_PAGE,
  backIssueHref,
  historyEntryFromItem,
  parseHistoryLedger,
  quarantineIds,
  retainHistoryEntries,
  rolledOffEntries,
} from "../../src/data/history-ledger";
import { getPublishedItems } from "../../src/data/public";
import { containsHan, displayTitleOverlay, isOfficialNewsItem } from "../../src/lib/official-display-title";
import { itemTitleForDisplay, releaseNoteSectionTitle } from "../../src/lib/release-note-title";
import { archiveStamp, displayTitle, groupForArchive } from "../../src/pages/archive/_present";

const root = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("过刊 catalog", () => {
  const ledger = parseHistoryLedger(JSON.parse(readFileSync(path.join(root, "src/data/published/history.json"), "utf8")));
  const items = JSON.parse(readFileSync(path.join(root, "src/data/published/items.json"), "utf8")) as Array<{ id: string }>;
  const health = JSON.parse(readFileSync(path.join(root, "src/data/published/health.json"), "utf8"));
  const liveIds = new Set(getPublishedItems().map((item) => item.id));
  const withheld = quarantineIds(health);
  const rolled = rolledOffEntries(ledger.ids, ledger.entries, liveIds, withheld);

  it("lists rolled-off history rows and leaves the live window alone", () => {
    expect(new Set(ledger.ids).size).toBe(ledger.ids.length);
    expect(items.length).toBeLessThanOrEqual(80);
    expect(items.some((item) => item.id === "arxiv-cs-2611-34920v1")).toBe(false);
    expect(items.some((item) => item.id === "arxiv-cs-2611-26601v1")).toBe(false);
    // A family may keep a floor of newest rows in the live window and older rows in 过刊.
    for (const prefix of ["nvidia-tech-blog-", "openai-news-"]) {
      const older = rolled.filter((entry) => entry.id.startsWith(prefix));
      expect(older.length).toBeGreaterThan(0);
      for (const entry of older) expect(items.some((item) => item.id === entry.id)).toBe(false);
    }
    expect(rolled.some((entry) => entry.id === "arxiv-cs-2611-34920v1")).toBe(true);
    for (const entry of rolled) {
      expect(liveIds.has(entry.id)).toBe(false);
      expect(withheld.has(entry.id)).toBe(false);
      expect(entry.sourceUrl.startsWith("https://")).toBe(true);
    }
    for (const id of ledger.ids) {
      if (liveIds.has(id) || withheld.has(id)) continue;
      expect(ledger.entries.some((entry) => entry.id === id)).toBe(true);
    }
    const raw = readFileSync(path.join(root, "src/data/published/history.json"), "utf8");
    expect(raw).not.toContain("MUBENCH_RECORD");
    expect(raw).not.toContain("\"facts\"");
    expect(raw).not.toContain("\"analysis\"");
    expect(raw).not.toContain("生财");
    expect(raw).not.toContain("scys");
  });

  it("keeps a date-only source date free of an invented clock", () => {
    const door = ledger.entries.find((entry) => entry.id === "origin-5f8b02eab42edd81");
    expect(door?.sourcePublishedAt).toMatchObject({
      raw: "October 29, 2026",
      year: 2026,
      month: 10,
      day: 29,
      time: null,
      timezone: null,
      certainty: "date-only",
    });
    const stamp = archiveStamp(door?.sourcePublishedAt ?? dateOnly());
    expect(stamp.timeLabel).toBe("");
    expect(stamp.dayKey).toBe("2026-10-29");
    expect(stamp.timeLabel).not.toMatch(/\d{2}:\d{2}/);
    const [group] = groupForArchive([{ id: door?.id ?? "origin-date", sourcePublishedAt: door?.sourcePublishedAt ?? dateOnly() }]);
    expect(group?.label).not.toMatch(/\d{2}:\d{2}/);
  });

  it("does not replace a recorded date-only row when a later copy has a clock", () => {
    const existing = historyEntryFromItem(item("arxiv-cs-kept", dateOnly()));
    const later = item("arxiv-cs-kept", {
      raw: "2026-11-18T08:00:00Z",
      year: 2026,
      month: 11,
      day: 18,
      time: "08:00",
      timezone: "Z",
      certainty: "complete",
    });
    expect(existing).not.toBeNull();
    const kept = retainHistoryEntries(["arxiv-cs-kept"], existing ? [existing] : [], [later]);
    expect(kept).toHaveLength(1);
    expect(kept[0]?.sourcePublishedAt.time).toBeNull();
    expect(kept[0]?.sourcePublishedAt.certainty).toBe("date-only");
  });

  it("links a live detail internally and an evicted row to the official source", () => {
    const entry = historyEntryFromItem(item("arxiv-cs-link", dateOnly()));
    expect(entry).not.toBeNull();
    if (!entry) return;
    expect(backIssueHref(entry, new Set([entry.id]))).toBe("items/arxiv-cs-link/");
    expect(backIssueHref(entry, new Set())).toBe(entry.sourceUrl);
  });

  it("refuses member text and drops ids outside the public ledger", () => {
    const member = item("origin-member-row", dateOnly(), { title: "生财会员帖标题示例", sourceUrl: "https://example.com/scys/post" });
    expect(historyEntryFromItem(member)).toBeNull();
    const kept = historyEntryFromItem(item("arxiv-cs-public", dateOnly()));
    expect(kept).not.toBeNull();
    const entries = retainHistoryEntries(["arxiv-cs-public"], [], [member, item("arxiv-cs-public", dateOnly())]);
    expect(entries.map((entry) => entry.id)).toEqual(["arxiv-cs-public"]);
  });

  it("keeps a planted date-only catalog row when accepted originals are written", () => {
    const history = JSON.parse(readFileSync(path.join(root, "src/data/published/history.json"), "utf8")) as {
      ids: string[];
      entries: Array<{ id: string; sourcePublishedAt: SourcePublishedAt }>;
    };
    const target = history.entries.find((entry) => entry.id === "arxiv-cs-2611-26601v1");
    expect(target).toBeTruthy();
    if (!target) return;
    target.sourcePublishedAt = dateOnly();
    const dir = stage({
      "inbound/verified/2026-12-01.json": readFileSync(path.join(root, "inbound/verified/2026-12-01.json"), "utf8"),
      "src/data/published/items.json": readFileSync(path.join(root, "src/data/published/items.json"), "utf8"),
      "src/data/published/history.json": `${JSON.stringify(history, null, 2)}\n`,
      "src/data/published/site.json": readFileSync(path.join(root, "src/data/published/site.json"), "utf8"),
    });
    const written = acceptPublished(dir, ["--input", "inbound/verified/2026-12-01.json", "--at", "2026-12-01T12:00:00Z", "--write-published"]);
    expect(written.code).toBe(0);
    expect(written.stderr).toBe("");
    const next = parseHistoryLedger(JSON.parse(readFileSync(path.join(dir, "src/data/published/history.json"), "utf8")));
    const kept = next.entries.find((entry) => entry.id === "arxiv-cs-2611-26601v1");
    expect(kept?.sourcePublishedAt).toMatchObject({ time: null, timezone: null, certainty: "date-only" });
    expect(next.ids).toContain("arxiv-cs-2611-26601v1");
    const published = JSON.parse(readFileSync(path.join(dir, "src/data/published/items.json"), "utf8")) as Array<{ id: string }>;
    expect(published.length).toBeLessThanOrEqual(80);
    expect(published.some((item) => item.id === "arxiv-cs-2611-26601v1")).toBe(false);
  });
});

describe("过刊 page", () => {
  const page = readFileSync(path.join(root, "src/pages/back-issues/index.astro"), "utf8");
  const footer = readFileSync(path.join(root, "src/components/chrome/SiteFooter.astro"), "utf8");
  const header = readFileSync(path.join(root, "src/components/chrome/SiteHeader.astro"), "utf8");
  const archive = readFileSync(path.join(root, "src/pages/archive/index.astro"), "utf8");

  it("stays off the primary nav and is linked like 本刊说明", () => {
    expect(page).toContain('current="back-issues"');
    expect(page).toContain('measure="archive"');
    expect(page).toContain("已退出本窗的公开来源");
    expect(page).toContain("还没有退出本窗的过刊条目。");
    expect(page).not.toContain("set:html");
    expect(page).not.toContain("DemoBanner");
    expect(page).not.toContain("DemoSeal");
    expect(footer).toContain("过刊</a>");
    expect(footer).toContain("withBase(BACK_ISSUE_PAGE)");
    expect(archive).toContain("过刊</a>");
    expect(archive).toContain("withBase(BACK_ISSUE_PAGE)");
    expect(BACK_ISSUE_PAGE).toBe("back-issues/");
    const nav = header.match(/<nav aria-label="目录">[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(nav.match(/<a\b/g)).toHaveLength(3);
    expect(nav).not.toContain("过刊");
    expect(nav).not.toContain("back-issues");
    expect(header).not.toContain("过刊");
  });

  it("shows written Chinese titles for official rows and leaves other rows on the source title", () => {
    expect(page).toContain("itemTitleForDisplay");
    const ledger = parseHistoryLedger(JSON.parse(readFileSync(path.join(root, "src/data/published/history.json"), "utf8")));
    const health = JSON.parse(readFileSync(path.join(root, "src/data/published/health.json"), "utf8"));
    const liveIds = new Set(getPublishedItems().map((item) => item.id));
    const withheld = quarantineIds(health);
    const rolled = rolledOffEntries(ledger.ids, ledger.entries, liveIds, withheld);
    const items = JSON.parse(readFileSync(path.join(root, "src/data/published/items.json"), "utf8")) as Array<{ id: string }>;
    expect(rolled.some((entry) => isOfficialNewsItem(entry))).toBe(true);
    expect(rolled.some((entry) => !isOfficialNewsItem(entry))).toBe(true);
    expect(rolled.some((entry) => isOfficialNewsItem(entry) && containsHan(displayTitleOverlay[entry.id] ?? ""))).toBe(true);
    for (const entry of rolled) {
      const shown = displayTitle(itemTitleForDisplay(entry));
      if (isOfficialNewsItem(entry)) {
        const mapped = displayTitleOverlay[entry.id];
        if (mapped && containsHan(mapped)) {
          expect(shown, entry.id).toBe(mapped);
          expect(containsHan(shown), entry.id).toBe(true);
          expect(shown, entry.id).not.toBe(entry.title);
          expect(shown, entry.id).not.toBe(releaseNoteSectionTitle(entry));
          expect(shown, entry.id).not.toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)+$/);
        } else {
          const fallback = releaseNoteSectionTitle(entry) ?? entry.title;
          expect(shown, entry.id).toBe(displayTitle(mapped ?? fallback));
          expect(containsHan(shown), entry.id).toBe(containsHan(mapped ?? ""));
        }
        expect(containsHan(entry.title), entry.id).toBe(false);
      } else {
        expect(displayTitleOverlay[entry.id], entry.id).toBeUndefined();
        expect(itemTitleForDisplay(entry), entry.id).toBe(entry.title);
      }
      expect(items.some((item) => item.id === entry.id), entry.id).toBe(false);
    }
    for (const id of withheld) {
      expect(rolled.some((entry) => entry.id === id)).toBe(false);
      const entry = ledger.entries.find((row) => row.id === id);
      expect(entry).toBeTruthy();
      if (!entry) continue;
      expect(isOfficialNewsItem(entry)).toBe(true);
      expect(itemTitleForDisplay(entry)).toBe(displayTitleOverlay[id]);
      expect(containsHan(displayTitleOverlay[id] ?? "")).toBe(true);
      expect(items.some((item) => item.id === id)).toBe(false);
    }
    const allow = rolled.find((entry) => entry.id === "claude-platform-notes-5e9f0dc8ea10d633");
    expect(allow?.title).toBe("Claude Platform release notes — November 5, 2026");
    expect(displayTitle(itemTitleForDisplay(allow ?? { title: "", sourceUrl: "" }))).toBe("IP 允许列表");
  });

  it("shows the recorded title without the test-fixture analysis", () => {
    const mu = parseHistoryLedger(JSON.parse(readFileSync(path.join(root, "src/data/published/history.json"), "utf8"))).entries.find(
      (entry) => entry.id === "arxiv-cs-2611-34920v1",
    );
    expect(displayTitle(mu?.title ?? "")).toBe(
      "μ-Bench: Benchmarking Multi-User Task Completion in Shared Interaction Voice Agents",
    );
    expect(JSON.stringify(mu)).not.toContain("论文全文版权");
  });
});

function stage(files: Record<string, string>): string {
  const dir = mkdtempSync(path.join(tmpdir(), "back-issues-"));
  dirs.push(dir);
  for (const [rel, text] of Object.entries(files)) {
    const target = path.join(dir, rel);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, text);
  }
  return dir;
}

function dateOnly(): SourcePublishedAt {
  return {
    raw: "2026-11-18",
    year: 2026,
    month: 11,
    day: 18,
    time: null,
    timezone: null,
    certainty: "date-only",
  };
}

function item(id: string, sourcePublishedAt: SourcePublishedAt, patch: Partial<PublicItem> = {}): PublicItem {
  return {
    id,
    title: `Title for ${id}`,
    topics: ["新闻"],
    priority: "P2",
    facts: ["标题：示例"],
    inferences: ["不能判断买方。"],
    analysis: "只保留标题和链接。",
    sourceName: "Example",
    sourceUrl: "https://arxiv.org/abs/2611.00001v1",
    sourcePublishedAt,
    updatedAt: "2026-12-01T00:00:00Z",
    coverage: { completeness: "partial", examinedCount: 1, completeCount: 1, warnings: ["只核过一条。"] },
    status: "published",
    demo: false,
    publication: { confirmed: true, note: "允许名单" },
    ...patch,
  };
}
