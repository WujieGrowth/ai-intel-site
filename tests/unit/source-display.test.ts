import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { displaySourceLine, displaySourceTime, displayTitle } from "../../src/components/feed/source-display";
import { titleRanges } from "../../src/scripts/feed-present";
import type { SourcePublishedAt } from "../../src/contract/types";
import { getItemById } from "../../src/data/public";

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

describe("displaySourceLine", () => {
  it("labels the official Hugging Face org path apart from a personal community post", () => {
    const officialUrl = "https://huggingface.co/blog/huggingface/state-of-os-hf-fall-2026";
    const communityUrl = "https://huggingface.co/blog/nvidia/autofa";
    expect(displaySourceLine("Hugging Face 社区", officialUrl)).toBe("Hugging Face");
    expect(displaySourceLine("Hugging Face", officialUrl)).toBe("Hugging Face");
    expect(displaySourceLine("Hugging Face 社区", communityUrl)).toBe("Hugging Face 社区");
    expect(displaySourceLine("Hugging Face", communityUrl)).toBe("Hugging Face 社区");
    expect(displaySourceLine("Hugging Face", "https://huggingface.co/blog/training-swarms")).toBe("Hugging Face");
    expect(displaySourceLine("arXiv", "https://arxiv.org/abs/2611.34920")).toBe("arXiv");

    const official = getItemById("huggingface-blog-10d2162787d225eb");
    const community = getItemById("huggingface-blog-08fba4038b5b168c");
    expect(official?.sourceUrl).toContain("/blog/huggingface/");
    expect(displaySourceLine(official?.sourceName ?? "", official?.sourceUrl ?? "")).toBe("Hugging Face");
    expect(displaySourceLine(community?.sourceName ?? "", community?.sourceUrl ?? "")).toContain("社区");
    expect(displaySourceLine(community?.sourceName ?? "", community?.sourceUrl ?? "")).not.toBe(
      displaySourceLine(official?.sourceName ?? "", official?.sourceUrl ?? ""),
    );
  });

  it("keeps the stored source name on the search attribute", () => {
    const list = readFileSync(new URL("../../src/components/feed/ItemList.astro", import.meta.url), "utf8");
    const archive = readFileSync(new URL("../../src/pages/archive/index.astro", import.meta.url), "utf8");
    expect(list).toContain("data-source-name={item.sourceName}");
    expect(list).toContain("displaySourceLine(item.sourceName, item.sourceUrl)");
    expect(archive).toContain("data-source-name={entry.item.sourceName}");
    expect(archive).toContain("displaySourceLine(entry.item.sourceName, entry.item.sourceUrl)");
    expect(list).not.toContain("badge");
    expect(archive).not.toContain("badge");
  });
});

describe("displayTitle", () => {
  it("turns inline TeX into Unicode and leaves the rest of the title", () => {
    expect(displayTitle("$μ$-Bench: Benchmarking Multi-User Task Completion")).toBe(
      "μ-Bench: Benchmarking Multi-User Task Completion",
    );
    expect(displayTitle("$\\mu$-Bench")).toBe("μ-Bench");
    expect(displayTitle("Mixture-of-Loops Transformer")).toBe("Mixture-of-Loops Transformer");
  });
});

describe("displaySourceTime", () => {
  it("converts a complete UTC instant to Shanghai month, day, and clock", () => {
    const shown = displaySourceTime(
      date({
        raw: "2026-11-25T18:58:42Z",
        year: 2026,
        month: 11,
        day: 25,
        time: "18:58",
        timezone: "Z",
        certainty: "complete",
      }),
    );
    expect(shown.text).toBe("11月26日 02:58");
    expect(shown.dateTime).toBe("2026-11-25T18:58:00.000Z");
  });

  it("keeps a date-only record on its calendar day and does not invent a clock", () => {
    const shown = displaySourceTime(
      date({
        raw: "2026-11-18",
        year: 2026,
        month: 11,
        day: 18,
        certainty: "date-only",
      }),
    );
    expect(shown.text).toBe("11月18日");
    expect(shown.text).not.toMatch(/\d{2}:\d{2}/);
    expect(shown.dateTime).toBe("2026-11-18");
  });

  it("does not invent a year or a clock when the source omitted them", () => {
    const missingYear = displaySourceTime(
      date({
        raw: "11月18日",
        month: 11,
        day: 18,
        certainty: "year-missing",
      }),
    );
    expect(missingYear.text).toContain("年份未提供");
    expect(missingYear.text).not.toMatch(/\d{4}/);
    expect(missingYear.dateTime).toBeNull();

    const unknown = displaySourceTime(date({ certainty: "unknown" }));
    expect(unknown.text).toBe("时间未知");
    expect(unknown.dateTime).toBeNull();
    expect(unknown.text).not.toMatch(/\d{4}/);
  });
});

describe("titleRanges", () => {
  it("finds case-insensitive hits without matching a different card's title", () => {
    expect(titleRanges("公开预印本", "预印")).toEqual([[2, 4]]);
    expect(titleRanges("μ-Bench Agents", "bench")).toEqual([[2, 7]]);
    expect(titleRanges("论坛帖子", "模型")).toEqual([]);
    expect(titleRanges("Diverse Alternative Reasoning", "")).toEqual([]);
  });
});
