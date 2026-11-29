// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { SourcePublishedAt } from "../../src/contract/types";
import { getPublishedItems } from "../../src/data/public";
import { bindFilters } from "../../src/scripts/filter-ui";
import { bindSearch } from "../../src/scripts/search-ui";
import { bindArchivePager } from "../../src/pages/archive/_pager";
import {
  ARCHIVE_PAGE_SIZE,
  archiveCountText,
  archiveStamp,
  displayTitle,
  emptyCopy,
  groupForArchive,
  orderedTopics,
  pageCount,
  pageStatus,
  searchableTitle,
} from "../../src/pages/archive/_present";

describe("archive presentation", () => {
  it("converts a complete UTC instant to the Shanghai day and clock", () => {
    const stamp = archiveStamp(date({
      raw: "2026-11-25T18:58:42Z",
      year: 2026,
      month: 11,
      day: 25,
      time: "18:58",
      timezone: "Z",
      certainty: "complete",
    }));
    expect(stamp.dayKey).toBe("2026-11-26");
    expect(stamp.timeLabel).toBe("02:58");
    const [group] = groupForArchive([{ id: "arxiv-mu", sourcePublishedAt: date({
      raw: "2026-11-25T18:58:42Z",
      year: 2026,
      month: 11,
      day: 25,
      time: "18:58",
      timezone: "Z",
      certainty: "complete",
    }) }]);
    expect(group?.label).toBe("11月26日 星期四");
  });

  it("keeps an explicit offset and a zoned civil time on the same Shanghai instant", () => {
    const offset = archiveStamp(date({
      raw: null,
      year: 2026,
      month: 11,
      day: 26,
      time: "02:58",
      timezone: "+08:00",
      certainty: "complete",
    }));
    const zoned = archiveStamp(date({
      raw: null,
      year: 2026,
      month: 11,
      day: 25,
      time: "13:58",
      timezone: "America/New_York",
      certainty: "complete",
    }));
    expect(offset.timeLabel).toBe("02:58");
    expect(offset.dayKey).toBe("2026-11-26");
    expect(zoned.timeLabel).toBe("02:58");
    expect(zoned.dayKey).toBe("2026-11-26");
  });

  it("does not invent a clock or shift a date-only day", () => {
    const stamp = archiveStamp(date({
      raw: "2026-11-18",
      year: 2026,
      month: 11,
      day: 18,
      time: null,
      timezone: null,
      certainty: "date-only",
    }));
    expect(stamp.dayKey).toBe("2026-11-18");
    expect(stamp.timeLabel).toBe("");
    expect(stamp.timeNote).toBe("时刻未知");
    const [group] = groupForArchive([{ id: "google", sourcePublishedAt: date({
      raw: "2026-11-18",
      year: 2026,
      month: 11,
      day: 18,
      time: null,
      timezone: null,
      certainty: "date-only",
    }) }]);
    expect(group?.label).toBe("11月18日 星期三");
  });

  it("keeps year-missing and unknown dates out of a fabricated calendar day", () => {
    const groups = groupForArchive([
      { id: "missing", sourcePublishedAt: date({ raw: "11月", year: null, month: 11, day: 2, time: null, timezone: null, certainty: "year-missing" }) },
      { id: "unknown", sourcePublishedAt: date({ raw: null, year: null, month: null, day: null, time: null, timezone: null, certainty: "unknown" }) },
      { id: "newer", sourcePublishedAt: date({ raw: null, year: 2026, month: 11, day: 26, time: "02:58", timezone: "+08:00", certainty: "complete" }) },
      { id: "older", sourcePublishedAt: date({ raw: null, year: 2025, month: 11, day: 26, time: "02:58", timezone: "+08:00", certainty: "complete" }) },
    ]);
    expect(groups.map((group) => group.label)).toEqual([
      "11月26日 星期四",
      "2025年11月26日 星期三",
      "缺少年份",
      "来源未提供时间",
    ]);
    expect(groups[2]?.entries[0]?.stamp.timeLabel).toBe("");
    expect(groups[3]?.entries[0]?.stamp.timeLabel).toBe("");
  });

  it("orders the same instant by stable id and puts a clock before a dateless row", () => {
    const groups = groupForArchive([
      { id: "b", sourcePublishedAt: date({ raw: null, year: 2026, month: 11, day: 26, time: "02:58", timezone: "+08:00", certainty: "complete" }) },
      { id: "a", sourcePublishedAt: date({ raw: null, year: 2026, month: 11, day: 26, time: "02:58", timezone: "+08:00", certainty: "complete" }) },
      { id: "plain", sourcePublishedAt: date({ raw: null, year: 2026, month: 11, day: 26, time: null, timezone: null, certainty: "date-only" }) },
    ]);
    expect(groups[0]?.entries.map((entry) => entry.item.id)).toEqual(["a", "b", "plain"]);
  });

  it("turns the published TeX title into searchable Unicode", () => {
    expect(displayTitle("$μ$-Bench: Benchmarking Multi-User Task Completion")).toBe(
      "μ-Bench: Benchmarking Multi-User Task Completion",
    );
    expect(displayTitle("$\\mu$-Bench")).toBe("μ-Bench");
    expect(searchableTitle("$μ$-Bench")).toContain("μ-Bench");
    expect(searchableTitle("$μ$-Bench")).toContain("$μ$-Bench");
  });

  it("uses the locked page copy", () => {
    expect(ARCHIVE_PAGE_SIZE).toBe(20);
    expect(pageCount(80)).toBe(4);
    expect(pageStatus(1, 4)).toBe("第 1 页，共 4 页 · 每页 20 条");
    expect(archiveCountText({ page: 1, filtered: 80, windowTotal: 80, query: "" })).toBe("1–20 / 80 条");
    expect(archiveCountText({ page: 4, filtered: 80, windowTotal: 80, query: "" })).toBe("61–80 / 80 条");
    expect(archiveCountText({ page: 1, filtered: 3, windowTotal: 80, query: "模型" })).toBe("找到 3 条，共 80 条");
    expect(archiveCountText({ page: 1, filtered: 0, windowTotal: 80, query: "xyzzy-no-such-item" })).toBe("0 / 80 条");
    expect(emptyCopy("xyzzy-no-such-item", 80)).toBe(
      "没有与「xyzzy-no-such-item」匹配的结果。试试其他关键词，或清除搜索，查看本窗全部 80 条。",
    );
    expect(emptyCopy("xyzzy-no-such-item", 80)).not.toContain("没有同时符合当前主题与优先级的示例");
  });

  it("keeps the published window's precision and shows each id once", () => {
    const items = getPublishedItems();
    const groups = groupForArchive(items);
    const ids = groups.flatMap((group) => group.entries.map((entry) => entry.item.id));
    expect(ids).toHaveLength(items.length);
    expect(new Set(ids)).toEqual(new Set(items.map((item) => item.id)));
    expect(pageCount(items.length)).toBe(Math.ceil(items.length / ARCHIVE_PAGE_SIZE));

    const dayKeys = groups.filter((group) => group.entries[0]?.stamp.dated).map((group) => group.dayKey);
    expect([...dayKeys].sort((left, right) => right.localeCompare(left))).toEqual(dayKeys);

    for (const item of items) {
      const stamp = archiveStamp(item.sourcePublishedAt);
      expect(stamp.timeLabel).not.toBe(item.updatedAt);
      if (item.sourcePublishedAt.certainty === "date-only" && item.sourcePublishedAt.year && item.sourcePublishedAt.month && item.sourcePublishedAt.day) {
        const month = String(item.sourcePublishedAt.month).padStart(2, "0");
        const day = String(item.sourcePublishedAt.day).padStart(2, "0");
        expect(stamp.timeLabel).toBe("");
        expect(stamp.dayKey).toBe(`${item.sourcePublishedAt.year}-${month}-${day}`);
      }
      if (item.sourcePublishedAt.certainty === "complete" && stamp.timeLabel) {
        expect(stamp.timeLabel).toMatch(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
      }
    }
  });

  it("orders topics in the archive reading order", () => {
    expect(orderedTopics(["官方博客", "新闻", "预印本", "其他"])).toEqual(["预印本", "新闻", "官方博客", "其他"]);
  });
});

describe("archive pager", () => {
  it("pages the filtered window and keeps the search query", () => {
    window.history.replaceState(null, "", "/archive/?page=2");
    document.body.innerHTML = markup();
    bindFilters();
    bindSearch();
    bindArchivePager();

    const cards = [...document.querySelectorAll<HTMLElement>("[data-card]")];
    expect(cards.filter((card) => !card.hidden)).toHaveLength(2);
    expect(document.querySelector("[data-day='2026-11-26'] [data-day-count]")?.textContent).toBe("1 条");
    expect(document.querySelector("[data-day='2026-11-18'] [data-day-count]")?.textContent).toBe("1 条");
    expect(document.querySelector("[data-page-status]")?.textContent).toBe("第 2 页，共 2 页 · 每页 20 条");
    expect(document.querySelector("[data-count]")?.textContent).toBe("21–22 / 22 条");
    expect(new URLSearchParams(window.location.search).get("page")).toBe("2");

    required<HTMLAnchorElement>('a[data-page="1"]').click();
    expect(cards.filter((card) => !card.hidden)).toHaveLength(20);
    expect(document.querySelector("[aria-current='page']")?.textContent).toBe("1");
    expect(new URLSearchParams(window.location.search).get("page")).toBeNull();

    const input = required<HTMLInputElement>("input[data-search]");
    typeQuery(input, "模型");
    expect(document.querySelector("[data-count]")?.textContent).toBe("找到 20 条，共 22 条");
    expect(new URLSearchParams(window.location.search).get("q")).toBe("模型");
    expect(new URLSearchParams(window.location.search).get("page")).toBeNull();
    expect(required<HTMLAnchorElement>(".archive-title a").querySelector("mark.query-hit")?.textContent).toBe("模型");

    required<HTMLAnchorElement>('a[data-page="1"]').click();
    expect(new URLSearchParams(window.location.search).get("q")).toBe("模型");

    typeQuery(input, "xyzzy-no-such-item");
    const empty = required<HTMLElement>("[data-empty]");
    expect(empty.hidden).toBe(false);
    expect(empty.textContent).toContain("没有与「xyzzy-no-such-item」匹配的结果");
    expect(empty.textContent).not.toContain("没有同时符合当前主题与优先级的示例");
    expect(document.querySelector("[data-count]")?.textContent).toBe("0 / 22 条");
    expect(document.querySelector<HTMLElement>("[data-pager]")?.hidden).toBe(true);
    expect(document.querySelector<HTMLElement>("[data-day='2026-11-26']")?.hidden).toBe(true);

    required<HTMLButtonElement>("[data-empty-clear]").click();
    expect(input.value).toBe("");
    expect(cards.filter((card) => !card.hidden)).toHaveLength(20);
    expect(new URLSearchParams(window.location.search).get("q")).toBeNull();
  });

  it("narrows with priority and returns to the first page", () => {
    window.history.replaceState(null, "", "/archive/?page=2&q=模型");
    document.body.innerHTML = markup();
    bindFilters();
    bindSearch();
    bindArchivePager();

    expect(document.querySelector("[data-count]")?.textContent).toBe("找到 20 条，共 22 条");
    required<HTMLButtonElement>('button[data-priority="P0"]').click();
    expect(document.querySelector("[data-count]")?.textContent).toBe("0 / 22 条");
    expect(new URLSearchParams(window.location.search).get("priority")).toBe("P0");
    expect(new URLSearchParams(window.location.search).get("page")).toBeNull();
    expect(new URLSearchParams(window.location.search).get("q")).toBe("模型");

    required<HTMLButtonElement>("[data-reset]").click();
    expect(document.querySelectorAll("[data-card]:not([hidden])")).toHaveLength(20);
    expect(document.querySelector("[data-count]")?.textContent).toBe("1–20 / 22 条");
    const params = new URLSearchParams(window.location.search);
    expect(params.get("q")).toBeNull();
    expect(params.get("priority")).toBeNull();
    expect(params.get("page")).toBeNull();
  });
});

describe("archive page source", () => {
  it("stays inside the archive slice and the locked tokens", () => {
    const source = readFileSync("src/pages/archive/index.astro", "utf8");
    expect(source).toContain("bindFilters");
    expect(source).toContain("bindSearch");
    expect(source).toContain("var(--max-archive, 52rem)");
    expect(source).toContain("var(--serif)");
    expect(source).toContain("var(--accent,");
    expect(source).not.toContain("set:html");
    expect(source).not.toContain("没有同时符合当前主题与优先级的示例");
    expect(source).not.toMatch(/#[0-9A-Fa-f]{3,8}/);
    expect(source).not.toContain("paginationAvailable");
  });
});

function date(input: SourcePublishedAt): SourcePublishedAt {
  return input;
}

function typeQuery(input: HTMLInputElement, value: string): void {
  input.focus();
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function required<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`missing ${selector}`);
  return element;
}

function markup(): string {
  const rows = Array.from({ length: 22 }, (_value, index) => {
    const priority = index < 20 ? "P2" : "P0";
    const title = index < 20 ? `模型记录 ${index + 1}` : `其他记录 ${index + 1}`;
    return `
      <article class="archive-row" data-card data-priority="${priority}" data-topics="预印本" data-title="${title}" data-source-name="arXiv" data-facts="[]" data-analysis="" ${index >= 20 ? "hidden" : ""}>
        <h3 class="archive-title"><a data-display-title="${title}" href="/items/${index}/">${title}</a></h3>
      </article>
    `;
  });
  return `
    <div data-filter-root data-page-size="20">
      <label for="published-search">搜索</label>
      <input id="published-search" type="search" data-search />
      <button type="button" data-topic="all" aria-pressed="true">全部</button>
      <button type="button" data-topic="预印本" aria-pressed="false">预印本</button>
      <button type="button" data-priority="all" aria-pressed="true">全部</button>
      <button type="button" data-priority="P0" aria-pressed="false">P0</button>
      <button type="button" data-priority="P2" aria-pressed="false">P2</button>
      <button type="button" data-reset>重置</button>
      <p data-count></p>
      <div data-empty hidden>
        <h2>没有找到相符的条目</h2>
        <p data-empty-copy></p>
        <button type="button" data-empty-clear>清除搜索</button>
      </div>
      <div data-archive-list>
        <section data-day="2026-11-26"><p data-day-count></p>${rows.slice(0, 21).join("")}</section>
        <section data-day="2026-11-18" hidden><p data-day-count></p>${rows[21]}</section>
      </div>
      <nav data-pager>
        <p data-page-status></p>
        <div data-page-links></div>
      </nav>
    </div>
  `;
}
