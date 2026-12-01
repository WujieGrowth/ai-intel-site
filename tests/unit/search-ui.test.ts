// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { bindFilters } from "../../src/scripts/filter-ui";
import { bindSearch } from "../../src/scripts/search-ui";

describe("bindSearch", () => {
  it("types a query that hides one card and then clears it", () => {
    window.history.replaceState(null, "", "/archive/");
    document.body.innerHTML = markup();
    bindFilters();
    bindSearch();

    const input = required<HTMLInputElement>("input[data-search]");
    const label = required<HTMLLabelElement>("label[for='published-search']");
    const preprint = required<HTMLElement>('[data-title="公开预印本"]');
    const forum = required<HTMLElement>('[data-title="论坛帖子"]');
    const empty = required<HTMLElement>("[data-empty]");
    const count = required<HTMLElement>("[data-count]");

    expect(label.textContent).toBe("搜索标题、作者或来源");
    expect(input.id).toBe("published-search");
    expect(preprint.hidden).toBe(false);
    expect(forum.hidden).toBe(false);
    expect(count.hidden).toBe(true);

    typeQuery(input, "模型");
    expect(preprint.hidden).toBe(false);
    expect(forum.hidden).toBe(true);
    expect(count.hidden).toBe(false);
    expect(count.textContent).toBe("找到 1 条，共 2 条");
    expect(empty.hidden).toBe(true);
    expect(new URLSearchParams(window.location.search).get("q")).toBe("模型");

    typeQuery(input, "预印");
    const mark = preprint.querySelector("mark.query-hit");
    expect(mark?.textContent).toBe("预印");
    expect(preprint.querySelector("[data-title-link]")?.textContent).toBe("公开预印本");
    expect(forum.querySelector("mark")).toBeNull();

    typeQuery(input, "");
    expect(preprint.hidden).toBe(false);
    expect(forum.hidden).toBe(false);
    expect(preprint.querySelector("mark")).toBeNull();
    expect(count.hidden).toBe(true);
    expect(count.textContent).toBe("");
    expect(empty.hidden).toBe(true);
    expect(new URLSearchParams(window.location.search).get("q")).toBeNull();
  });

  it("folds case, combines with topic and priority, and shows the zero state", () => {
    window.history.replaceState(null, "", "/archive/?priority=P2");
    document.body.innerHTML = markup();
    bindFilters();
    bindSearch();

    const input = required<HTMLInputElement>("input[data-search]");
    const preprint = required<HTMLElement>('[data-title="公开预印本"]');
    const forum = required<HTMLElement>('[data-title="论坛帖子"]');
    const empty = required<HTMLElement>("[data-empty]");
    const body = required<HTMLElement>("[data-empty-body]");
    const count = required<HTMLElement>("[data-count]");
    const topic = required<HTMLButtonElement>('button[data-topic="社区讨论"]');
    const reset = required<HTMLButtonElement>("[data-reset]");

    expect(preprint.hidden).toBe(false);
    expect(forum.hidden).toBe(true);
    expect(input.value).toBe("");

    typeQuery(input, "ARXIV");
    expect(preprint.hidden).toBe(false);
    expect(forum.hidden).toBe(true);
    expect(preprint.querySelector("mark")).toBeNull();
    expect(new URLSearchParams(window.location.search).get("priority")).toBe("P2");
    expect(new URLSearchParams(window.location.search).get("q")).toBe("ARXIV");

    typeQuery(input, "交叉");
    expect(preprint.hidden).toBe(false);
    expect(forum.hidden).toBe(true);

    topic.click();
    expect(preprint.hidden).toBe(true);
    expect(forum.hidden).toBe(true);
    expect(empty.hidden).toBe(false);
    expect(empty.querySelector("h2")?.textContent).toBe("没有找到相符的条目");
    expect(body.textContent).toBe("没有与「交叉」匹配的结果。试试其他关键词，或清除搜索，查看本窗全部 2 条。");
    expect(empty.textContent).not.toContain("没有同时符合当前主题与优先级的示例");
    expect(count.hidden).toBe(true);
    const filtered = new URLSearchParams(window.location.search);
    expect(filtered.get("topic")).toBe("社区讨论");
    expect(filtered.get("priority")).toBe("P2");
    expect(filtered.get("q")).toBe("交叉");

    required<HTMLButtonElement>('button[data-priority="all"]').click();
    expect(forum.hidden).toBe(true);
    expect(preprint.hidden).toBe(true);
    expect(new URLSearchParams(window.location.search).get("priority")).toBeNull();

    typeQuery(input, "");
    expect(forum.hidden).toBe(false);
    expect(preprint.hidden).toBe(true);
    expect(empty.hidden).toBe(true);
    expect(count.hidden).toBe(true);
    expect(new URLSearchParams(window.location.search).get("q")).toBeNull();
    expect(new URLSearchParams(window.location.search).get("topic")).toBe("社区讨论");

    reset.click();
    expect(input.value).toBe("");
    expect(preprint.hidden).toBe(false);
    expect(forum.hidden).toBe(false);
    expect(empty.hidden).toBe(true);
    const cleared = new URLSearchParams(window.location.search);
    expect(cleared.get("q")).toBeNull();
    expect(cleared.get("topic")).toBeNull();
    expect(cleared.get("priority")).toBeNull();
  });

  it("clears the query from the empty-state action as well as the toolbar reset", () => {
    window.history.replaceState(null, "", "/archive/?q=xyzyy-no-such-item&topic=社区讨论");
    document.body.innerHTML = markup();
    bindFilters();
    bindSearch();

    const input = required<HTMLInputElement>("input[data-search]");
    const empty = required<HTMLElement>("[data-empty]");
    expect(input.value).toBe("xyzyy-no-such-item");
    expect(empty.hidden).toBe(false);

    const clear = [...document.querySelectorAll<HTMLButtonElement>("[data-reset]")].find(
      (button) => button.textContent === "清除搜索",
    );
    if (!clear) throw new Error("missing clear-search button");
    clear.click();

    expect(input.value).toBe("");
    expect(empty.hidden).toBe(true);
    expect(required<HTMLElement>('[data-title="公开预印本"]').hidden).toBe(false);
    expect(required<HTMLElement>('[data-title="论坛帖子"]').hidden).toBe(false);
    const cleared = new URLSearchParams(window.location.search);
    expect(cleared.get("q")).toBeNull();
    expect(cleared.get("topic")).toBeNull();
  });
});

function typeQuery(input: HTMLInputElement, value: string): void {
  input.focus();
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function markup(): string {
  return `
    <div data-filter-root>
      <div class="filters">
        <label for="published-search">搜索标题、作者或来源</label>
        <input id="published-search" type="search" data-search />
        <button type="button" data-topic="all" aria-pressed="true"><span>全部</span></button>
        <button type="button" data-topic="预印本" aria-pressed="false"><span>预印本</span></button>
        <button type="button" data-topic="社区讨论" aria-pressed="false"><span>社区讨论</span></button>
        <button type="button" data-priority="all" aria-pressed="true"><span>全部</span></button>
        <button type="button" data-priority="P0" aria-pressed="false"><span>P0</span></button>
        <button type="button" data-priority="P2" aria-pressed="false"><span>P2</span></button>
        <button type="button" data-reset><span>重置</span></button>
      </div>
      <p data-count aria-live="polite" hidden></p>
      <div data-empty hidden>
        <h2>没有找到相符的条目</h2>
        <p data-empty-body></p>
        <button type="button" data-reset>清除搜索</button>
        <a href="/archive/">查看归档</a>
      </div>
      <ul>
        <li data-card data-priority="P2" data-topics="预印本" data-title="公开预印本" data-source-name="arXiv" data-facts='["标题：模型评估"]' data-analysis="规则说明：交叉核验">
          <a data-title-link href="/items/preprint/">公开预印本</a>
        </li>
        <li data-card data-priority="P0" data-topics="社区讨论" data-title="论坛帖子" data-source-name="示例论坛" data-facts='["没有买方"]' data-analysis="另一段分析">
          <a data-title-link href="/items/forum/">论坛帖子</a>
        </li>
      </ul>
    </div>
  `;
}

function required<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`missing ${selector}`);
  return element;
}
