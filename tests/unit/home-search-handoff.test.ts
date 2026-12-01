// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getPublishedItems } from "../../src/data/public";
import {
  archiveSearchHref,
  bindHomeSearchHandoff,
  type HomeSearchClock,
} from "../../src/home/search-handoff";
import { bindFilters } from "../../src/scripts/filter-ui";

describe("archiveSearchHref", () => {
  it("keeps a non-empty query and drops an empty cover filter", () => {
    expect(archiveSearchHref("/ai-intel-site/archive/", "  LipiMix  ")).toBe(
      "/ai-intel-site/archive/?q=LipiMix",
    );
    expect(archiveSearchHref("/archive/", "   ")).toBeNull();
    expect(archiveSearchHref("/archive/", "", { topic: "all", priority: "all" })).toBeNull();

    const href = archiveSearchHref("/archive/", "Marc Lou", { topic: "新闻", priority: "all" });
    const params = new URLSearchParams(href?.slice(href.indexOf("?")) ?? "");
    expect(params.get("q")).toBe("Marc Lou");
    expect(params.get("topic")).toBe("新闻");
    expect(params.get("priority")).toBeNull();
    expect(params.get("page")).toBeNull();
  });

  it("forwards a published title into the archive query", () => {
    const sample = getPublishedItems().find((item) => item.title.trim().length > 0);
    expect(sample).toBeTruthy();
    const href = archiveSearchHref("/archive/", sample?.title ?? "");
    const params = new URLSearchParams(href?.slice(href.indexOf("?")) ?? "");
    expect(params.get("q")).toBe(sample?.title ?? "");
  });
});

describe("bindHomeSearchHandoff", () => {
  it("does not empty the cover while a window query is still being typed", () => {
    const navigations: Array<{ href: string; mode: string }> = [];
    const timers = manualClock();
    stage("/");
    bindFilters();
    bindHomeSearchHandoff(document, {
      archivePath: "/ai-intel-site/archive/",
      navigate: (href, mode) => navigations.push({ href, mode }),
      clock: timers.clock,
    });

    const input = required<HTMLInputElement>("input[data-search]");
    const card = required<HTMLElement>('[data-title="封面条目"]');
    const empty = required<HTMLElement>("[data-empty]");
    const jump = required<HTMLAnchorElement>("a[data-window-search]");

    typeQuery(input, "L");
    typeQuery(input, "LipiMix");
    expect(navigations).toEqual([]);
    expect(card.hidden).toBe(false);
    expect(empty.hidden).toBe(true);
    expect(empty.querySelector("h2")?.textContent).toBe("没有找到相符的条目");
    expect(jump.getAttribute("href")).toBe("/ai-intel-site/archive/?q=LipiMix");
    expect(timers.pending()).toBe(1);

    timers.flush();
    expect(navigations).toEqual([{ href: "/ai-intel-site/archive/?q=LipiMix", mode: "assign" }]);
    expect(empty.hidden).toBe(true);
    expect(card.hidden).toBe(false);
  });

  it("leaves immediately on enter and keeps the pressed topic", () => {
    const navigations: string[] = [];
    const timers = manualClock();
    stage("/");
    bindFilters();
    bindHomeSearchHandoff(document, {
      archivePath: "/archive/",
      navigate: (href) => navigations.push(href),
      clock: timers.clock,
    });

    required<HTMLButtonElement>('button[data-topic="新闻"]').click();
    required<HTMLButtonElement>('button[data-priority="P1"]').click();
    const input = required<HTMLInputElement>("input[data-search]");
    typeQuery(input, "Gemini");
    input.dispatchEvent(new Event("search"));

    expect(timers.pending()).toBe(0);
    expect(navigations).toHaveLength(1);
    const params = new URLSearchParams(navigations[0]?.slice(navigations[0].indexOf("?")) ?? "");
    expect(params.get("q")).toBe("Gemini");
    expect(params.get("topic")).toBe("新闻");
    expect(params.get("priority")).toBe("P1");
  });

  it("submits the form to the archive without waiting", () => {
    const navigations: string[] = [];
    const timers = manualClock();
    stage("/");
    bindHomeSearchHandoff(document, {
      archivePath: "/archive/",
      navigate: (href) => navigations.push(href),
      clock: timers.clock,
    });

    const input = required<HTMLInputElement>("input[data-search]");
    const form = input.form;
    if (!form) throw new Error("missing search form");
    typeQuery(input, "黑客松");
    const event = new Event("submit", { bubbles: true, cancelable: true });
    form.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(navigations).toEqual(["/archive/?q=%E9%BB%91%E5%AE%A2%E6%9D%BE"]);
    expect(queryOf(navigations[0] ?? "")).toBe("黑客松");
  });

  it("replaces a shared home query so the cover is not asked to answer it", () => {
    const navigations: Array<{ href: string; mode: string }> = [];
    stage("/?q=Gemini&topic=%E6%96%B0%E9%97%BB");
    bindFilters();
    bindHomeSearchHandoff(document, {
      archivePath: "/archive/",
      navigate: (href, mode) => navigations.push({ href, mode }),
      clock: manualClock().clock,
    });

    expect(navigations).toHaveLength(1);
    expect(navigations[0]?.mode).toBe("replace");
    const params = new URLSearchParams(navigations[0]?.href.slice(navigations[0].href.indexOf("?")) ?? "");
    expect(params.get("q")).toBe("Gemini");
    expect(params.get("topic")).toBe("新闻");
    expect(required<HTMLElement>("[data-empty]").hidden).toBe(true);
  });

  it("cancels a pending jump when the query is cleared", () => {
    const navigations: string[] = [];
    const timers = manualClock();
    stage("/");
    bindFilters();
    bindHomeSearchHandoff(document, {
      archivePath: "/archive/",
      navigate: (href) => navigations.push(href),
      clock: timers.clock,
    });

    const input = required<HTMLInputElement>("input[data-search]");
    typeQuery(input, "Gemini");
    required<HTMLButtonElement>("[data-reset]").click();
    timers.flush();

    expect(input.value).toBe("");
    expect(navigations).toEqual([]);
    expect(required<HTMLAnchorElement>("a[data-window-search]").getAttribute("href")).toBe("/archive/");
    expect(required<HTMLElement>("[data-card]").hidden).toBe(false);
  });

  it("waits out IME composition and does not bounce after Back", () => {
    const navigations: string[] = [];
    const timers = manualClock();
    stage("/");
    bindHomeSearchHandoff(document, {
      archivePath: "/archive/",
      navigate: (href) => navigations.push(href),
      clock: timers.clock,
    });

    const input = required<HTMLInputElement>("input[data-search]");
    input.value = "模";
    input.dispatchEvent(new Event("compositionstart"));
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(timers.pending()).toBe(0);

    input.value = "模型";
    input.dispatchEvent(new Event("compositionend"));
    expect(timers.pending()).toBe(1);
    timers.flush();
    expect(navigations).toEqual(["/archive/?q=%E6%A8%A1%E5%9E%8B"]);

    window.dispatchEvent(new Event("pageshow"));
    timers.flush();
    expect(navigations).toHaveLength(1);

    typeQuery(input, "LipiMix");
    timers.flush();
    expect(navigations).toHaveLength(2);
    expect(queryOf(navigations[1] ?? "")).toBe("LipiMix");
  });
});

describe("home search wiring", () => {
  it("keeps search on the archive and the digest on the published window", () => {
    const list = readFileSync("src/components/feed/ItemList.astro", "utf8");
    const home = readFileSync("src/pages/index.astro", "utf8");
    expect(list).toContain("bindHomeSearchHandoff");
    expect(list).toContain("bindDigestDays");
    expect(list).toContain("groupForArchive");
    expect(list).not.toContain("bindSearch");
    expect(list).toContain("没有找到相符的条目");
    expect(list).toContain('method="get"');
    expect(list).toContain('name="q"');
    expect(home).toContain("const items = getPublishedItems()");
    expect(home).not.toContain("getLatestItems");
    expect(home).not.toContain("最近");
    expect(home).toContain("本窗简报");
    expect(home).toContain("本窗 ${items.length} 条");
    expect(home).toContain("data-window-search");
    expect(home).toContain("按页查看归档");
    expect(home).not.toContain("查看本窗全部归档");
  });
});

function stage(search: string): void {
  window.history.replaceState(null, "", search || "/");
  document.body.innerHTML = `
    <div data-filter-root data-archive-path="/archive/">
      <form class="search-field" method="get" action="/archive/">
        <label for="published-search">搜索标题、作者或来源</label>
        <input id="published-search" type="search" name="q" data-search />
      </form>
      <button type="button" data-topic="all" aria-pressed="true"><span>全部</span></button>
      <button type="button" data-topic="新闻" aria-pressed="false"><span>新闻</span></button>
      <button type="button" data-priority="all" aria-pressed="true"><span>全部</span></button>
      <button type="button" data-priority="P1" aria-pressed="false"><span>P1</span></button>
      <button type="button" data-reset><span>重置</span></button>
      <p data-count data-resting-count="本窗 1 条">本窗 1 条</p>
      <div data-empty hidden>
        <h2>没有找到相符的条目</h2>
        <p data-empty-body></p>
        <a data-window-search href="/archive/">查看归档</a>
      </div>
      <ul>
        <li data-card data-priority="P2" data-topics="新闻" data-title="封面条目">封面条目</li>
      </ul>
    </div>
    <a data-window-search href="/archive/">按页查看归档</a>
  `;
}

function typeQuery(input: HTMLInputElement, value: string): void {
  input.focus();
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function manualClock(): { clock: HomeSearchClock; flush: () => void; pending: () => number } {
  let next = 1;
  const queued = new Map<number, () => void>();
  return {
    clock: {
      set(fn) {
        const id = next;
        next += 1;
        queued.set(id, fn);
        return id;
      },
      clear(id) {
        queued.delete(id);
      },
    },
    flush() {
      const fns = [...queued.values()];
      queued.clear();
      for (const fn of fns) fn();
    },
    pending: () => queued.size,
  };
}

function queryOf(href: string): string | null {
  return new URLSearchParams(href.slice(href.indexOf("?") + 1)).get("q");
}

function required<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`missing ${selector}`);
  return element;
}
