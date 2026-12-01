import { describe, expect, it } from "vitest";
import type { SourcePublishedAt } from "../../src/contract/types";
import { displayTitle } from "../../src/lib/display-title";
import { formatShanghaiSourceDate, formatShanghaiUpdatedAt, shanghaiStampFromSource } from "../../src/lib/shanghai-date";
import { currentNavId, resolveMeasure } from "../../src/components/chrome/nav";

function source(patch: Partial<SourcePublishedAt> = {}): SourcePublishedAt {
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

describe("displayTitle", () => {
  it("turns TeX mu into the unicode wordmark used on the page", () => {
    expect(displayTitle("$\\mu$-Bench")).toBe("μ-Bench");
    expect(displayTitle("$μ$-Bench: Benchmarking Multi-User Task Completion in Shared Interaction Voice Agents")).toBe(
      "μ-Bench: Benchmarking Multi-User Task Completion in Shared Interaction Voice Agents",
    );
  });

  it("leaves ordinary titles and currency alone", () => {
    expect(displayTitle("Mixture-of-Loops Transformer")).toBe("Mixture-of-Loops Transformer");
    expect(displayTitle("Budget $100$")).toBe("Budget $100$");
  });

  it("converts greek letters, font commands, and simple scripts", () => {
    expect(displayTitle("A $\\alpha$ and $\\beta$ model")).toBe("A α and β model");
    expect(displayTitle("$\\mathrm{BERT}$")).toBe("BERT");
    expect(displayTitle("$E=mc^{2}$")).toBe("E=mc²");
    expect(displayTitle("Model$_{2}$")).toBe("Model₂");
  });
});

describe("Shanghai date display", () => {
  it("formats the site update without printing the ISO string", () => {
    const updated = formatShanghaiUpdatedAt("2026-11-29T00:34:29Z");
    expect(updated).toEqual({
      text: "11月29日 08:34 更新 · 上海时间",
      dateTime: "2026-11-29T08:34:29+08:00",
    });
    expect(updated?.text).not.toContain("T");
  });

  it("converts a complete source instant to Shanghai and keeps the year on the attribute", () => {
    const input = source({
      raw: "2026-11-25T18:58:42Z",
      year: 2026,
      month: 11,
      day: 25,
      time: "18:58",
      timezone: "Z",
      certainty: "complete",
    });
    expect(formatShanghaiSourceDate(input)).toBe("11月26日 02:58");
    expect(formatShanghaiSourceDate(input, "detail")).toBe("11月26日 02:58 · 上海时间");
    expect(formatShanghaiSourceDate(input, "day")).toBe("11月26日 星期四");
    expect(shanghaiStampFromSource(input)?.dateTime).toBe("2026-11-26T02:58:00+08:00");
    expect(formatShanghaiSourceDate(input)).not.toContain("2026-11-25T18:58:42Z");
  });

  it("places an IANA wall clock before converting to Shanghai", () => {
    const input = source({
      year: 2026,
      month: 11,
      day: 25,
      time: "18:58",
      timezone: "America/New_York",
      certainty: "complete",
    });
    expect(formatShanghaiSourceDate(input)).toBe("11月26日 07:58");
  });

  it("does not invent a clock, zone, or year", () => {
    const dateOnly = source({
      raw: "2026-11-18",
      year: 2026,
      month: 11,
      day: 18,
      certainty: "date-only",
    });
    const missingYear = source({
      raw: "3月18日",
      month: 3,
      day: 18,
      certainty: "year-missing",
    });
    const timeUnknown = source({
      year: 2026,
      month: 11,
      day: 18,
      timezone: "Z",
      certainty: "time-unknown",
    });
    const unknown = source();

    expect(formatShanghaiSourceDate(dateOnly)).toBe("2026年11月18日（仅日期，时刻与时区未知）");
    expect(formatShanghaiSourceDate(dateOnly)).not.toMatch(/\d{2}:\d{2}/);
    expect(formatShanghaiSourceDate(missingYear)).toBe("原始记录「3月18日」（缺少年份，未补全）");
    expect(formatShanghaiSourceDate(missingYear)).not.toMatch(/\d{4}/);
    expect(formatShanghaiSourceDate(timeUnknown)).toBe("2026年11月18日（时刻未知，时区 Z）");
    expect(formatShanghaiSourceDate(unknown)).toBe("来源未提供时间（未知，未推测）");
    expect(shanghaiStampFromSource(dateOnly)).toBeNull();
    expect(shanghaiStampFromSource(unknown)).toBeNull();
  });

  it("returns null for an unreadable site timestamp instead of echoing it", () => {
    expect(formatShanghaiUpdatedAt("not-a-time")).toBeNull();
  });
});

describe("masthead current item", () => {
  it("marks 归档 for the detail page and keeps the detail column narrow", () => {
    expect(currentNavId("latest")).toBe("latest");
    expect(currentNavId("archive")).toBe("archive");
    expect(currentNavId("detail")).toBe("archive");
    expect(currentNavId("about")).toBeNull();
    expect(currentNavId("back-issues")).toBeNull();
    expect(resolveMeasure("archive")).toBe("archive");
    expect(resolveMeasure("detail")).toBe("page");
    expect(resolveMeasure("about")).toBe("page");
    expect(resolveMeasure("back-issues")).toBe("page");
    expect(resolveMeasure("back-issues", "archive")).toBe("archive");
    expect(resolveMeasure("latest", "archive")).toBe("archive");
  });
});
