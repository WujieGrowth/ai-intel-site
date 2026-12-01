import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { retainAcceptedWindow } from "../../src/bridge/verified";
import { splitFutureItems } from "../../src/collect/future";
import { capPublished, retainHistoryIds } from "../../src/collect/run";
import { OFFICIAL_SOURCE_FLOOR, PUBLIC_FEED_CAP } from "../../src/contract/limits";
import type { PublicItem, SourcePublishedAt } from "../../src/contract/types";
import { officialSourceFamily } from "../../src/lib/official-display-title";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const NOW = Date.parse("2026-11-22T12:00:00Z");

const FAMILIES = [
  { id: "openai-news", url: (slug: string) => `https://openai.com/index/${slug}` },
  { id: "nvidia-tech", url: (slug: string) => `https://developer.nvidia.com/blog/${slug}` },
  { id: "nist-it", url: (slug: string) => `https://www.nist.gov/news-events/${slug}` },
  { id: "claude-platform", url: (slug: string) => `https://platform.claude.com/docs/en/release-notes/overview#${slug}` },
  { id: "claude-code", url: (slug: string) => `https://code.claude.com/docs/en/changelog#${slug}` },
  { id: "deepmind-blog", url: (slug: string) => `https://deepmind.google/blog/${slug}/` },
  { id: "mistral-news", url: (slug: string) => `https://mistral.ai/news/${slug}` },
  { id: "github-changelog", url: (slug: string) => `https://github.blog/changelog/${slug}/` },
  { id: "hf-official", url: (slug: string) => `https://huggingface.co/blog/huggingface/${slug}` },
] as const;

describe("official source family", () => {
  it("groups official hosts and leaves non-official rows out", () => {
    expect(officialSourceFamily({ sourceUrl: "https://openai.com/index/a" })).toBe("openai.com");
    expect(officialSourceFamily({ sourceUrl: "https://www.openai.com/research/a" })).toBe("openai.com");
    expect(officialSourceFamily({ sourceUrl: "https://openai.com/customer-stories/a" })).toBeNull();
    expect(officialSourceFamily({ sourceUrl: "https://openai.com/business/learn/demo" })).toBeNull();
    expect(officialSourceFamily({ sourceUrl: "https://developer.nvidia.com/blog/inference" })).toBe("developer.nvidia.com");
    expect(officialSourceFamily({ sourceUrl: "https://developer.nvidia.com/games/shading" })).toBeNull();
    expect(officialSourceFamily({ sourceUrl: "https://www.nist.gov/news/a" })).toBe("nist.gov");
    expect(officialSourceFamily({ sourceUrl: "https://nist.gov/news/a" })).toBe("nist.gov");
    expect(officialSourceFamily({ sourceUrl: "https://platform.claude.com/docs/en/release-notes/overview#a" })).toBe(
      "platform.claude.com",
    );
    expect(officialSourceFamily({ sourceUrl: "https://code.claude.com/docs/en/changelog#a" })).toBe("code.claude.com");
    expect(officialSourceFamily({ sourceUrl: "https://deepmind.google/blog/a/" })).toBe("deepmind.google");
    expect(officialSourceFamily({ sourceUrl: "https://mistral.ai/news/a" })).toBe("mistral.ai");
    expect(officialSourceFamily({ sourceUrl: "https://github.blog/changelog/a" })).toBe("github.blog");
    expect(officialSourceFamily({ sourceUrl: "https://github.blog/news/a" })).toBeNull();
    expect(officialSourceFamily({ sourceUrl: "https://huggingface.co/blog/huggingface/state" })).toBe(
      "huggingface.co/blog/huggingface",
    );
    expect(officialSourceFamily({ sourceUrl: "https://huggingface.co/blog/HuggingFace/State" })).toBe(
      "huggingface.co/blog/huggingface",
    );
    expect(officialSourceFamily({ sourceUrl: "https://huggingface.co/blog/nvidia/autofa" })).toBeNull();
    expect(officialSourceFamily({ sourceUrl: "https://huggingface.co/blog/official-slug" })).toBeNull();
    expect(officialSourceFamily({ sourceUrl: "https://arxiv.org/abs/2611.10001v1" })).toBeNull();
    expect(officialSourceFamily({ sourceUrl: "https://huggingface.co/papers/2611.10001" })).toBeNull();
    expect(officialSourceFamily({ sourceUrl: "http://openai.com/index/a" })).toBeNull();
  });
});

describe("published window floor", () => {
  it("keeps the cap at 80 and the floor at 2", () => {
    expect(PUBLIC_FEED_CAP).toBe(80);
    expect(OFFICIAL_SOURCE_FLOOR).toBe(2);
  });

  it("does not let an official family fall to 0, and still lets a busy family exceed 2", () => {
    const openai = [30, 29, 28].map((day) =>
      official("openai-news", day, "https://openai.com/index/", "2026-01-01T00:00:00Z"),
    );
    const nvidia = [10, 9, 8].map((day) =>
      official("nvidia-tech", day, "https://developer.nvidia.com/blog/", "2026-01-01T00:00:00Z"),
    );
    const tight = capPublished([...openai, ...nvidia, ...fillers(10, "2026-12-01T00:00:00Z")], 2);
    expect(tight).toHaveLength(2);
    expect(ids(tight).sort()).toEqual(["nvidia-tech-10", "openai-news-30"]);

    const busy = [6, 5, 4, 3, 2, 1].map((day, index) =>
      official("openai-news", day, "https://openai.com/index/", stamp(2026, 11, 1, index)),
    );
    const roomy = capPublished([...busy, ...fillers(4, "2026-01-01T00:00:00Z")], 8);
    expect(roomy).toHaveLength(8);
    expect(roomy.filter((item) => item.id.startsWith("openai-news-"))).toHaveLength(6);
  });

  it("keeps two newest rows for every official family inside a full window", () => {
    const officials = FAMILIES.flatMap((family) =>
      Array.from({ length: 10 }, (_, index) => {
        const day = index + 1;
        return entry({
          id: `${family.id}-${String(day).padStart(2, "0")}`,
          sourceUrl: family.url(`post-${day}`),
          sourceName: day % 2 === 0 ? "公报" : "Official feed",
          updatedAt: "2026-01-01T00:00:00Z",
          sourcePublishedAt: dateOnly(`2026-10-${String(day).padStart(2, "0")}`),
        });
      }),
    );
    const arxiv = Array.from({ length: PUBLIC_FEED_CAP }, (_, index) =>
      entry({
        id: `arxiv-cs-${String(index).padStart(4, "0")}`,
        sourceUrl: `https://arxiv.org/abs/2610.${String(index).padStart(5, "0")}v1`,
        updatedAt: stamp(2026, 10, 1, index),
      }),
    );
    const origins = [0, 1, 2].map((index) =>
      entry({
        id: `origin-kept-${index}`,
        sourceUrl: `https://x.com/Example/status/${100 + index}`,
        updatedAt: "2020-01-01T00:00:00Z",
      }),
    );
    const published = capPublished([...officials, ...arxiv, ...origins], PUBLIC_FEED_CAP);
    expect(published).toHaveLength(PUBLIC_FEED_CAP);
    expect(PUBLIC_FEED_CAP).toBe(80);
    for (const origin of origins) expect(ids(published)).toContain(origin.id);
    for (const family of FAMILIES) {
      const kept = published.filter((item) => item.id.startsWith(`${family.id}-`)).map((item) => item.id);
      expect(kept.sort()).toEqual([`${family.id}-09`, `${family.id}-10`]);
    }
    const sample = published.find((item) => item.id === "openai-news-10");
    expect(sample?.sourcePublishedAt.time).toBeNull();
    expect(sample?.sourcePublishedAt.timezone).toBeNull();
  });

  it("treats host and path as one family, ignoring sourceName spelling", () => {
    const rows = [
      entry({
        id: "openai-news-research",
        sourceUrl: "https://openai.com/research/next-note",
        sourceName: "OpenAI News",
        updatedAt: "2026-01-01T00:00:04Z",
        sourcePublishedAt: dateOnly("2026-11-19"),
      }),
      entry({
        id: "openai-news-index",
        sourceUrl: "https://openai.com/index/newest-note",
        sourceName: "OpenAI",
        updatedAt: "2026-01-01T00:00:01Z",
        sourcePublishedAt: dateOnly("2026-11-20"),
      }),
      entry({
        id: "openai-news-older-index",
        sourceUrl: "https://www.openai.com/index/older-note",
        sourceName: "开放人工智能",
        updatedAt: "2026-01-01T00:00:02Z",
        sourcePublishedAt: dateOnly("2026-11-18"),
      }),
      entry({
        id: "openai-news-older-research",
        sourceUrl: "https://openai.com/research/oldest-note",
        sourceName: "openai.com",
        updatedAt: "2026-01-01T00:00:03Z",
        sourcePublishedAt: dateOnly("2026-11-17"),
      }),
      ...fillers(6, "2026-12-01T00:00:00Z"),
    ];
    const published = capPublished(rows, 3);
    expect(published).toHaveLength(3);
    expect(ids(published).filter((id) => id.startsWith("openai-news-")).sort()).toEqual([
      "openai-news-index",
      "openai-news-research",
    ]);
  });

  it("keeps Claude platform and Claude Code as separate families", () => {
    const platform = [3, 2, 1].map((day) =>
      official("claude-platform", day, "https://platform.claude.com/docs/en/release-notes/overview#", "2026-01-01T00:00:00Z"),
    );
    const code = [3, 2, 1].map((day) =>
      official("claude-code", day, "https://code.claude.com/docs/en/changelog#", "2026-01-01T00:00:00Z"),
    );
    const published = capPublished([...platform, ...code, ...fillers(8, "2026-12-01T00:00:00Z")], 4);
    expect(published).toHaveLength(4);
    expect(ids(published).filter((id) => id.startsWith("claude-platform-")).sort()).toEqual([
      "claude-platform-2",
      "claude-platform-3",
    ]);
    expect(ids(published).filter((id) => id.startsWith("claude-code-")).sort()).toEqual([
      "claude-code-2",
      "claude-code-3",
    ]);
  });

  it("shares one NIST floor across www and the bare host", () => {
    const rows = [
      entry({
        id: "nist-it-www-new",
        sourceUrl: "https://www.nist.gov/news-events/www-new",
        sourceName: "NIST",
        updatedAt: "2026-01-01T00:00:01Z",
        sourcePublishedAt: dateOnly("2026-11-20"),
      }),
      entry({
        id: "nist-it-bare-new",
        sourceUrl: "https://nist.gov/news-events/bare-new",
        sourceName: "美国标准局",
        updatedAt: "2026-01-01T00:00:02Z",
        sourcePublishedAt: dateOnly("2026-11-18"),
      }),
      entry({
        id: "nist-it-www-old",
        sourceUrl: "https://www.nist.gov/news-events/www-old",
        sourceName: "NIST News",
        updatedAt: "2026-01-01T00:00:03Z",
        sourcePublishedAt: dateOnly("2026-11-12"),
      }),
      entry({
        id: "nist-it-bare-old",
        sourceUrl: "https://nist.gov/news-events/bare-old",
        sourceName: "nist.gov",
        updatedAt: "2026-01-01T00:00:04Z",
        sourcePublishedAt: dateOnly("2026-11-11"),
      }),
      ...fillers(4, "2026-12-01T00:00:00Z"),
    ];
    const published = capPublished(rows, 3);
    expect(published).toHaveLength(3);
    expect(ids(published).filter((id) => id.startsWith("nist-it-")).sort()).toEqual([
      "nist-it-bare-new",
      "nist-it-www-new",
    ]);
  });

  it("does not reserve arXiv, community posts, Daily Papers, or other non-official rows", () => {
    const skipped = [
      entry({
        id: "huggingface-blog-community",
        sourceUrl: "https://huggingface.co/blog/someorg/a-community-post",
        sourceName: "Hugging Face 社区",
        updatedAt: "2026-01-01T00:00:00Z",
        sourcePublishedAt: dateOnly("2026-11-21"),
      }),
      entry({
        id: "huggingface-daily-papers-one",
        sourceUrl: "https://arxiv.org/abs/2611.20002v1",
        sourceName: "HF 每日论文",
        updatedAt: "2026-01-01T00:00:00Z",
        sourcePublishedAt: dateOnly("2026-11-21"),
      }),
      entry({
        id: "huggingface-blog-short",
        sourceUrl: "https://huggingface.co/blog/official-slug",
        sourceName: "Hugging Face",
        updatedAt: "2026-01-01T00:00:00Z",
        sourcePublishedAt: dateOnly("2026-11-21"),
      }),
      entry({
        id: "openai-news-customer",
        sourceUrl: "https://openai.com/customer-stories/example",
        sourceName: "OpenAI",
        updatedAt: "2026-01-01T00:00:00Z",
        sourcePublishedAt: dateOnly("2026-11-21"),
      }),
      entry({
        id: "github-changelog-offpath",
        sourceUrl: "https://github.blog/news/not-the-changelog",
        sourceName: "GitHub",
        updatedAt: "2026-01-01T00:00:00Z",
        sourcePublishedAt: dateOnly("2026-11-21"),
      }),
    ];
    const published = capPublished([...skipped, ...fillers(5, "2026-12-01T00:00:00Z")], 3);
    expect(published).toHaveLength(3);
    expect(ids(published).every((id) => id.startsWith("arxiv-cs-"))).toBe(true);

    const admitted = capPublished(
      [
        entry({
          id: "huggingface-blog-community",
          sourceUrl: "https://huggingface.co/blog/someorg/a-community-post",
          updatedAt: "2026-12-02T00:00:00Z",
          sourcePublishedAt: dateOnly("2026-11-01"),
        }),
        ...fillers(4, "2026-11-01T00:00:00Z"),
      ],
      2,
    );
    expect(ids(admitted)).toContain("huggingface-blog-community");
  });

  it("returns unused floor seats to the general pool", () => {
    const only = entry({
      id: "mistral-news-only",
      sourceUrl: "https://mistral.ai/news/only-model",
      updatedAt: "2026-01-01T00:00:00Z",
      sourcePublishedAt: dateOnly("2026-11-02"),
    });
    const rows = [only, ...fillers(10, "2026-12-01T00:00:00Z")];
    const published = capPublished(rows, 6);
    expect(published).toHaveLength(6);
    expect(ids(published)).toContain("mistral-news-only");

    const short = capPublished(
      [
        entry({
          id: "deepmind-blog-one",
          sourceUrl: "https://deepmind.google/blog/one/",
          updatedAt: "2026-11-02T00:00:00Z",
          sourcePublishedAt: dateOnly("2026-11-02"),
        }),
        ...fillers(2, "2026-11-03T00:00:00Z"),
      ],
      PUBLIC_FEED_CAP,
    );
    expect(short).toHaveLength(3);
  });

  it("keeps a pinned origin when the floor and the cap are both tight", () => {
    const origin = entry({
      id: "origin-kept-public",
      sourceUrl: "https://x.com/Example/status/100",
      updatedAt: "2020-06-01T00:00:00Z",
    });
    const openai = [20, 19].map((day) =>
      official("openai-news", day, "https://openai.com/index/", "2026-01-01T00:00:00Z"),
    );
    const rows = [origin, ...openai, ...fillers(10, "2026-12-01T00:00:00Z")];
    const three = capPublished(rows, 3);
    expect(three).toHaveLength(3);
    expect(ids(three).sort()).toEqual(["openai-news-19", "openai-news-20", "origin-kept-public"]);

    const two = capPublished(rows, 2);
    expect(two).toHaveLength(2);
    expect(ids(two)).toContain("origin-kept-public");
    expect(ids(two)).toContain("openai-news-20");
    expect(ids(two)).not.toContain("openai-news-19");
  });

  it("ranks the reserved pair by source time and leaves the window ordered by ingest time", () => {
    const late = complete(30, "23:30", "+08:00");
    const early = complete(30, "00:10", "+08:00");
    const sameDay = dateOnly("2026-11-30");
    const older = complete(18, "12:00", "Z");
    const missing = {
      raw: "11月18日",
      year: null,
      month: 11,
      day: 18,
      time: null,
      timezone: null,
      certainty: "year-missing",
    } as const;
    const unknown = unknownDate();
    const before = JSON.stringify([late, early, sameDay, older, missing, unknown]);
    const rows = [
      entry({
        id: "openai-news-source-new",
        sourceUrl: "https://openai.com/index/source-new",
        updatedAt: "2026-01-01T00:00:00Z",
        sourcePublishedAt: late,
      }),
      entry({
        id: "openai-news-source-old",
        sourceUrl: "https://openai.com/index/source-old",
        updatedAt: "2026-06-01T00:00:00Z",
        sourcePublishedAt: older,
      }),
      entry({
        id: "openai-news-same-day",
        sourceUrl: "https://openai.com/index/same-day",
        updatedAt: "2026-05-01T00:00:00Z",
        sourcePublishedAt: sameDay,
      }),
      entry({
        id: "openai-news-early",
        sourceUrl: "https://openai.com/index/early",
        updatedAt: "2026-04-01T00:00:00Z",
        sourcePublishedAt: early,
      }),
      entry({
        id: "openai-news-missing",
        sourceUrl: "https://openai.com/index/missing",
        updatedAt: "2026-03-01T00:00:00Z",
        sourcePublishedAt: missing,
      }),
      entry({
        id: "openai-news-unknown",
        sourceUrl: "https://openai.com/index/unknown",
        updatedAt: "2026-02-01T00:00:00Z",
        sourcePublishedAt: unknown,
      }),
      ...fillers(6, "2026-12-01T00:00:00Z"),
    ];
    const published = capPublished(rows, 2);
    expect(ids(published)).toEqual(["openai-news-early", "openai-news-source-new"]);
    expect(JSON.stringify([late, early, sameDay, older, missing, unknown])).toBe(before);
    expect(sameDay.time).toBeNull();
    expect(sameDay.timezone).toBeNull();
    expect(missing.year).toBeNull();
    expect(unknown.year).toBeNull();
    expect(unknown.time).toBeNull();

    const tiedEarly = complete(12, "08:00", "Z");
    const tiedLate = complete(12, "08:00", "Z");
    const tie = capPublished(
      [
        entry({
          id: "openai-news-b",
          sourceUrl: "https://openai.com/index/tie-b",
          updatedAt: "2026-01-01T00:00:02Z",
          sourcePublishedAt: tiedLate,
        }),
        entry({
          id: "openai-news-a",
          sourceUrl: "https://openai.com/index/tie-a",
          updatedAt: "2026-01-01T00:00:01Z",
          sourcePublishedAt: tiedEarly,
        }),
        entry({
          id: "openai-news-older",
          sourceUrl: "https://openai.com/index/tie-older",
          updatedAt: "2026-01-01T00:00:03Z",
          sourcePublishedAt: dateOnly("2026-11-01"),
        }),
        ...fillers(4, "2026-12-01T00:00:00Z"),
      ],
      1,
    );
    expect(ids(tie)).toEqual(["openai-news-a"]);
    expect(tiedEarly.time).toBe("08:00");
    expect(tiedLate.time).toBe("08:00");
  });

  it("leaves a future official row quarantined and out of the published window", () => {
    const futureDate = complete(24, "05:00", "-05:00", 2, 2027);
    const future = entry({
      id: "openai-news-future",
      sourceUrl: "https://openai.com/index/future-note",
      updatedAt: "2026-12-02T00:00:00Z",
      sourcePublishedAt: futureDate,
    });
    const day20 = official("openai-news", 20, "https://openai.com/index/", "2026-01-01T00:00:01Z");
    const day19 = official("openai-news", 19, "https://openai.com/index/", "2026-01-01T00:00:02Z");
    const day10 = official("openai-news", 10, "https://openai.com/index/", "2026-01-01T00:00:03Z");
    const rows = [future, day20, day19, day10, ...fillers(6, "2026-12-01T00:00:00Z")];
    const dated = splitFutureItems(rows, NOW);
    const published = capPublished(dated.keep, 4);
    const history = retainHistoryIds(["legacy-overflow-id"], rows.map((item) => item.id));
    expect(dated.quarantined.map((row) => row.id)).toEqual(["openai-news-future"]);
    expect(dated.quarantined[0]?.raw).toBe(futureDate.raw);
    expect(ids(published)).not.toContain("openai-news-future");
    expect(ids(published)).toContain("openai-news-20");
    expect(ids(published)).toContain("openai-news-19");
    expect(ids(published)).not.toContain("openai-news-10");
    expect(published).toHaveLength(4);
    expect(futureDate.year).toBe(2027);
    expect(futureDate.time).toBe("05:00");
    expect(history[0]).toBe("legacy-overflow-id");
    expect(history).toContain("openai-news-10");
    expect(history).not.toContain("not-a-real-row");
    for (const item of published) expect(history).toContain(item.id);
  });

  it("keeps evicted rows in history and out of the live window", () => {
    const previous = [0, 1, 2, 3, 4, 5].map((index) =>
      entry({
        id: `arxiv-cs-row-${index}`,
        sourceUrl: `https://arxiv.org/abs/2612.0000${index}v1`,
        updatedAt: stamp(2026, 11, 2, index),
      }),
    );
    const accepted = [20, 19, 10].map((day) =>
      official("openai-news", day, "https://openai.com/index/", "2026-01-15T00:00:00Z"),
    );
    const windowed = retainAcceptedWindow(previous, accepted, ["legacy-overflow-id", ...previous.map((row) => row.id)], 4);
    expect(windowed.published).toHaveLength(4);
    expect(ids(windowed.published)).toContain("openai-news-20");
    expect(ids(windowed.published)).toContain("openai-news-19");
    expect(ids(windowed.published)).not.toContain("openai-news-10");
    expect(ids(windowed.published)).toContain("arxiv-cs-row-5");
    expect(ids(windowed.published)).toContain("arxiv-cs-row-4");
    expect(ids(windowed.published)).not.toContain("arxiv-cs-row-0");
    expect(windowed.historyIds[0]).toBe("legacy-overflow-id");
    expect(windowed.historyIds).toContain("openai-news-10");
    expect(windowed.historyIds).toContain("arxiv-cs-row-0");
    for (const item of windowed.published) expect(windowed.historyIds).toContain(item.id);
  });

  it("does not give a floor seat to a demo or unconfirmed official row", () => {
    const demo = entry({
      id: "openai-news-demo",
      sourceUrl: "https://openai.com/index/demo-note",
      updatedAt: "2026-01-01T00:00:00Z",
      sourcePublishedAt: dateOnly("2026-11-21"),
      demo: true,
    });
    const unconfirmed = entry({
      id: "nvidia-tech-draft",
      sourceUrl: "https://developer.nvidia.com/blog/draft-note",
      updatedAt: "2026-01-01T00:00:00Z",
      sourcePublishedAt: dateOnly("2026-11-21"),
      confirmed: false,
    });
    const real = official("openai-news", 2, "https://openai.com/index/", "2026-01-01T00:00:00Z");
    const published = capPublished([demo, unconfirmed, real, ...fillers(5, "2026-12-01T00:00:00Z")], 2);
    expect(published).toHaveLength(2);
    expect(ids(published)).toContain("openai-news-2");
    expect(ids(published)).not.toContain("openai-news-demo");
    expect(ids(published)).not.toContain("nvidia-tech-draft");
  });
});

describe("window contract copy", () => {
  it("documents the floor where the 80-item window is described", () => {
    const contract = readFileSync(join(root, "CONTRACT.md"), "utf8");
    const readme = readFileSync(join(root, "README.md"), "utf8");
    const about = readFileSync(join(root, "src/pages/about.astro"), "utf8");
    for (const text of [contract, readme, about]) {
      expect(text).toContain("80");
      expect(text).toMatch(/2/);
    }
    expect(contract).toContain("PUBLIC_FEED_CAP");
    expect(contract).toContain("not a per-source maximum");
    expect(readme).toContain("至少保留最近 2 条");
    expect(readme).toContain("不写回 `items.json`");
    expect(about).toContain("按来源时间至少保留最近的 2 条");
    expect(about).toContain("HF 每日论文不单列名额");
  });
});

function official(prefix: string, day: number, urlPrefix: string, updatedAt: string): PublicItem {
  return entry({
    id: `${prefix}-${day}`,
    sourceUrl: `${urlPrefix}note-${day}`,
    updatedAt,
    sourcePublishedAt: dateOnly(`2026-11-${String(day).padStart(2, "0")}`),
  });
}

function fillers(count: number, updatedAt: string): PublicItem[] {
  return Array.from({ length: count }, (_, index) =>
    entry({
      id: `arxiv-cs-fill-${String(index).padStart(2, "0")}`,
      sourceUrl: `https://arxiv.org/abs/2612.${String(index).padStart(5, "0")}v1`,
      updatedAt,
    }),
  );
}

function entry(options: {
  id: string;
  sourceUrl: string;
  updatedAt: string;
  sourcePublishedAt?: SourcePublishedAt;
  sourceName?: string;
  demo?: boolean;
  confirmed?: boolean;
}): PublicItem {
  return {
    id: options.id,
    title: `Title for ${options.id}`,
    topics: ["新闻"],
    priority: "P2",
    facts: ["标题：示例"],
    inferences: ["不能判断买方。"],
    analysis: "只保留标题和链接。",
    sourceName: options.sourceName ?? "Example",
    sourceUrl: options.sourceUrl,
    sourcePublishedAt: options.sourcePublishedAt ?? unknownDate(),
    updatedAt: options.updatedAt,
    coverage: { completeness: "partial", examinedCount: 1, completeCount: 1, warnings: ["只核过一条。"] },
    status: "published",
    demo: options.demo ?? false,
    publication: { confirmed: options.confirmed ?? true, note: "测试条目" },
  };
}

function ids(items: readonly { id: string }[]): string[] {
  return items.map((item) => item.id);
}

function stamp(year: number, monthIndex: number, day: number, second: number): string {
  return new Date(Date.UTC(year, monthIndex, day, 0, 0, second)).toISOString().replace(/\.000Z$/, "Z");
}

function dateOnly(raw: string): SourcePublishedAt {
  const [year, month, day] = raw.split("-").map(Number);
  return { raw, year, month, day, time: null, timezone: null, certainty: "date-only" };
}

function complete(
  day: number,
  time: string,
  timezone: string,
  month = 11,
  year = 2026,
): SourcePublishedAt {
  return {
    raw: null,
    year,
    month,
    day,
    time,
    timezone,
    certainty: "complete",
  };
}

function unknownDate(): SourcePublishedAt {
  return {
    raw: null,
    year: null,
    month: null,
    day: null,
    time: null,
    timezone: null,
    certainty: "unknown",
  };
}
