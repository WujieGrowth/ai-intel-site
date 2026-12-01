import { describe, expect, it } from "vitest";
import { LATEST_FEED_LIMIT } from "../../src/contract/limits";
import type { SourcePublishedAt } from "../../src/contract/types";
import { getLatestItems, getPublishedItems } from "../../src/data/public";
import { compareSourceTime, type SourceTimed } from "../../src/data/source-order";
import { groupForArchive } from "../../src/pages/archive/_present";
import { PAGES_BASE_PATH, PAGES_SITE_ORIGIN, renderRssFeed } from "../../src/pages/rss.xml";

describe("source chronology", () => {
  it("ranks a later same-day clock ahead of an earlier arxiv id when ingest time matches", () => {
    const rows = [
      row("arxiv-cs-2611-41711v1", complete("2026-11-30T17:40:12Z", 2026, 11, 30, "17:40", "Z"), "2026-12-01T08:12:19Z"),
      row("huggingface-blog-10d2162787d225eb", complete("2026-11-30T22:15:09Z", 2026, 11, 30, "22:15", "Z"), "2026-12-01T08:12:19Z"),
      row("origin-dfc91019372e0a63", complete("2026-11-27T15:07:01Z", 2026, 11, 27, "15:07", "Z"), "2026-12-01T08:13:11Z"),
    ];
    expect(order(rows)).toEqual([
      "huggingface-blog-10d2162787d225eb",
      "arxiv-cs-2611-41711v1",
      "origin-dfc91019372e0a63",
    ]);
  });

  it("puts complete clocks ahead of a date-only row on that calendar day without inventing a time", () => {
    const dated = dateOnly("2026-11-30");
    const rows = [
      row("same-day", dated, "2026-12-01T08:13:11Z"),
      row("early-clock", complete(null, 2026, 11, 30, "00:10", "+08:00"), "2026-11-01T00:00:00Z"),
      row("late-clock", complete(null, 2026, 11, 30, "23:30", "+08:00"), "2026-11-01T00:00:00Z"),
    ];
    const before = JSON.stringify(dated);
    expect(order(rows)).toEqual(["late-clock", "early-clock", "same-day"]);
    expect(JSON.stringify(dated)).toBe(before);
    expect(dated.time).toBeNull();
    expect(dated.timezone).toBeNull();
  });

  it("keeps a date-only row on its own calendar day when a complete instant falls on the next Shanghai day", () => {
    const dated = dateOnly("2026-11-30");
    const rows = [
      row("utc-calendar-day", dated, "2026-12-01T08:13:11Z"),
      row("shanghai-next-day", complete("2026-11-30T18:00:00Z", 2026, 11, 30, "18:00", "Z"), "2026-11-01T00:00:00Z"),
      row("newer-date", dateOnly("2026-12-02"), "2020-01-01T00:00:00Z"),
    ];
    expect(order(rows)).toEqual(["newer-date", "shanghai-next-day", "utc-calendar-day"]);
    expect(dated).toEqual(dateOnly("2026-11-30"));
  });

  it("ties equal source times by id and does not invent a clock or consult ingest time", () => {
    const rows = [
      row("huggingface-blog-tie", complete("2026-11-30T12:00:44Z", 2026, 11, 30, "12:00", "Z"), "2026-12-01T08:13:11Z"),
      row("arxiv-cs-tie", complete("2026-11-30T12:00:01Z", 2026, 11, 30, "12:00", "Z"), "2020-01-01T00:00:00Z"),
      row("huggingface-date", dateOnly("2026-11-18"), "2026-12-01T08:13:11Z"),
      row("arxiv-cs-date", dateOnly("2026-11-18"), "2020-01-01T00:00:00Z"),
    ];
    expect(order(rows)).toEqual([
      "arxiv-cs-tie",
      "huggingface-blog-tie",
      "arxiv-cs-date",
      "huggingface-date",
    ]);
    expect(rows.find((item) => item.id === "arxiv-cs-date")?.sourcePublishedAt.time).toBeNull();
  });

  it("leaves a time-unknown row without a clock, even when a zone was recorded", () => {
    const unknownClock = timeUnknown("2026-11-18", "Asia/Shanghai");
    const rows = [
      row("time-unknown-z", unknownClock, "2026-12-01T00:00:00Z"),
      row("date-only-a", dateOnly("2026-11-18"), "2020-01-01T00:00:00Z"),
      row("morning-clock", complete(null, 2026, 11, 18, "09:00", "+08:00"), "2020-01-01T00:00:00Z"),
    ];
    expect(order(rows)).toEqual(["morning-clock", "date-only-a", "time-unknown-z"]);
    expect(unknownClock.time).toBeNull();
  });

  it("does not invent a year for a year-missing or unknown source time", () => {
    const missing = {
      raw: "12月31日",
      year: null,
      month: 12,
      day: 31,
      time: null,
      timezone: null,
      certainty: "year-missing",
    } as const;
    const rows = [
      row("missing-dec", missing, "2026-12-01T08:13:11Z"),
      row("old-complete", complete("2020-01-01T00:00:00Z", 2020, 1, 1, "00:00", "Z"), "2020-01-01T00:00:00Z"),
      row("unknown-z", date({ certainty: "unknown" }), "2026-12-01T08:13:11Z"),
      row("unknown-a", date({ certainty: "unknown" }), "2020-01-01T00:00:00Z"),
    ];
    expect(order(rows)).toEqual(["old-complete", "missing-dec", "unknown-a", "unknown-z"]);
    expect(missing.year).toBeNull();
  });

  it("treats the same instant in another zone as a tie", () => {
    const rows = [
      row("zoned", complete(null, 2026, 11, 25, "13:58", "America/New_York"), "2026-12-01T00:00:00Z"),
      row("utc", complete("2026-11-25T18:58:00Z", 2026, 11, 25, "18:58", "Z"), "2020-01-01T00:00:00Z"),
    ];
    expect(order(rows)).toEqual(["utc", "zoned"]);
  });

  it("matches the archive reading order and keeps the latest cover at four items", () => {
    const published = getPublishedItems();
    const archiveIds = groupForArchive(published).flatMap((group) => group.entries.map((entry) => entry.item.id));
    expect(published.map((item) => item.id)).toEqual(archiveIds);
    expect(LATEST_FEED_LIMIT).toBe(4);
    expect(getLatestItems().map((item) => item.id)).toEqual(published.slice(0, LATEST_FEED_LIMIT).map((item) => item.id));
    expect(getLatestItems()).toHaveLength(Math.min(LATEST_FEED_LIMIT, published.length));

    for (const item of published) {
      if (item.sourcePublishedAt.certainty === "date-only") {
        expect(item.sourcePublishedAt.time).toBeNull();
        expect(item.sourcePublishedAt.timezone).toBeNull();
      }
      if (item.sourcePublishedAt.certainty === "year-missing") {
        expect(item.sourcePublishedAt.year).toBeNull();
      }
    }

    const xml = renderRssFeed({
      title: "示界",
      description: "公开来源",
      siteOrigin: PAGES_SITE_ORIGIN,
      basePath: PAGES_BASE_PATH,
      items: published,
    });
    expect(feedIds(xml)).toEqual(published.map((item) => item.id));
    for (const item of published) {
      const block = itemBlock(xml, item.id);
      if (item.sourcePublishedAt.certainty !== "complete") expect(block).not.toContain("<pubDate>");
      expect(block).not.toContain(`<pubDate>${item.updatedAt}</pubDate>`);
    }
  });
});

function order(rows: SourceTimed[]): string[] {
  return [...rows].sort(compareSourceTime).map((item) => item.id);
}

function row(id: string, sourcePublishedAt: SourcePublishedAt, updatedAt: string): SourceTimed & { updatedAt: string } {
  return { id, sourcePublishedAt, updatedAt };
}

function complete(
  raw: string | null,
  year: number,
  month: number,
  day: number,
  time: string,
  timezone: string,
): SourcePublishedAt {
  return { raw, year, month, day, time, timezone, certainty: "complete" };
}

function dateOnly(raw: string): SourcePublishedAt {
  const [year, month, day] = raw.split("-").map(Number);
  return { raw, year, month, day, time: null, timezone: null, certainty: "date-only" };
}

function timeUnknown(raw: string, timezone: string): SourcePublishedAt {
  const [year, month, day] = raw.split("-").map(Number);
  return { raw, year, month, day, time: null, timezone, certainty: "time-unknown" };
}

function date(patch: Partial<SourcePublishedAt>): SourcePublishedAt {
  return {
    raw: null,
    year: null,
    month: null,
    day: null,
    time: null,
    timezone: null,
    certainty: "unknown",
    ...patch,
  };
}

function feedIds(xml: string): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const match of xml.matchAll(/\/items\/([^/]+)\//g)) {
    const id = match[1];
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

function itemBlock(xml: string, id: string): string {
  const block = xml.split("<item>").find((part) => part.includes(`/items/${id}/`));
  if (!block) throw new Error(`missing item ${id}`);
  return block;
}
