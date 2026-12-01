// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { displaySourceTime } from "../../src/components/feed/source-display";
import { getPublishedItems } from "../../src/data/public";
import { compareSourceTime } from "../../src/data/source-order";
import { bindDigestDays, syncDigestDays } from "../../src/home/digest-days";
import { archiveStamp, groupForArchive } from "../../src/pages/archive/_present";
import { bindFilters } from "../../src/scripts/filter-ui";

describe("home window digest", () => {
  it("lists the published window in source-time order, grouped by the archive day", () => {
    const published = getPublishedItems();
    expect(published.length).toBeGreaterThan(4);
    const grouped = groupForArchive(published).flatMap((group) => group.entries.map((entry) => entry.item.id));
    const sorted = [...published].sort(compareSourceTime).map((item) => item.id);
    expect(grouped).toEqual(sorted);
    expect(grouped).toEqual(published.map((item) => item.id));

    for (const item of published) {
      const stamp = archiveStamp(item.sourcePublishedAt);
      const shown = displaySourceTime(item.sourcePublishedAt);
      if (stamp.timeLabel) expect(shown.text).toContain(stamp.timeLabel);
      else expect(shown.text).not.toMatch(/\d{2}:\d{2}/);
    }
  });

  it("describes the digest in the page source and does not keep a four-item cover", () => {
    const home = readFileSync("src/pages/index.astro", "utf8");
    const list = readFileSync("src/components/feed/ItemList.astro", "utf8");
    const css = readFileSync("src/components/feed/feed.css", "utf8");
    expect(home).toContain('measure="archive"');
    expect(home).toContain('class="home-title">本窗简报</h1>');
    expect(home).toContain("当前发布窗口，按来源日期排列");
    expect(list).toContain("data-day={group.dayKey}");
    expect(list).toContain("displaySourceTime(item.sourcePublishedAt)");
    expect(list).toContain("feedFactSentence(item)");
    expect(list).toContain('class="item-fact"');
    expect(css.match(/@media \(max-width: 720px\)/g)).toHaveLength(1);
    expect(css).not.toMatch(/#[0-9A-Fa-f]{3,8}/);
    expect(home).not.toContain("最近");
    expect(list).not.toContain("最近");
  });
});

describe("syncDigestDays", () => {
  it("hides a day whose rows are filtered out and leaves a day that still has one", () => {
    document.body.innerHTML = `
      <div data-filter-root>
        <button type="button" data-topic="all" aria-pressed="true">全部</button>
        <button type="button" data-topic="新闻" aria-pressed="false">新闻</button>
        <button type="button" data-priority="all" aria-pressed="true">全部</button>
        <button type="button" data-priority="P0" aria-pressed="false">P0</button>
        <button type="button" data-reset>重置</button>
        <p data-count></p>
        <div data-empty hidden>
          <h2>没有找到相符的条目</h2>
        </div>
        <section data-day="2026-11-26">
          <p data-day-count>2 条</p>
          <article data-card data-priority="P1" data-topics="新闻">新闻</article>
          <article data-card data-priority="P2" data-topics="研究">研究</article>
        </section>
        <section data-day="2026-11-25">
          <p data-day-count>1 条</p>
          <article data-card data-priority="P2" data-topics="模型">模型</article>
        </section>
      </div>
    `;

    bindFilters();
    bindDigestDays();

    const newsDay = required<HTMLElement>("[data-day='2026-11-26']");
    const modelDay = required<HTMLElement>("[data-day='2026-11-25']");
    const empty = required<HTMLElement>("[data-empty]");
    expect(newsDay.hidden).toBe(false);
    expect(modelDay.hidden).toBe(false);
    expect(empty.hidden).toBe(true);

    required<HTMLButtonElement>('button[data-topic="新闻"]').click();
    expect(newsDay.hidden).toBe(false);
    expect(newsDay.querySelector("[data-day-count]")?.textContent).toBe("1 条");
    expect(modelDay.hidden).toBe(true);
    expect(empty.hidden).toBe(true);
    expect(required<HTMLElement>('[data-topics="新闻"]').hidden).toBe(false);

    required<HTMLButtonElement>('button[data-priority="P0"]').click();
    expect(newsDay.hidden).toBe(true);
    expect(modelDay.hidden).toBe(true);
    expect(empty.hidden).toBe(false);
    expect(empty.querySelector("h2")?.textContent).toBe("没有找到相符的条目");

    required<HTMLButtonElement>("[data-reset]").click();
    expect(newsDay.hidden).toBe(false);
    expect(modelDay.hidden).toBe(false);
    expect(newsDay.querySelector("[data-day-count]")?.textContent).toBe("2 条");
    expect(modelDay.querySelector("[data-day-count]")?.textContent).toBe("1 条");
    expect(empty.hidden).toBe(true);
  });

  it("does not invent an empty digest when rows are still showing", () => {
    document.body.innerHTML = `
      <div>
        <section data-day="2026-11-26">
          <p data-day-count>1 条</p>
          <article data-card>仍在</article>
        </section>
        <div data-empty hidden><h2>没有找到相符的条目</h2></div>
      </div>
    `;
    const scope = document.body;
    syncDigestDays(scope);
    expect(required<HTMLElement>("[data-day]").hidden).toBe(false);
    expect(required<HTMLElement>("[data-empty]").hidden).toBe(true);
    expect(required<HTMLElement>("[data-card]").hidden).toBe(false);
  });
});

function required<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`missing ${selector}`);
  return element;
}
