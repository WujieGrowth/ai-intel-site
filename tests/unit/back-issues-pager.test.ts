// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { bindBackIssuePager } from "../../src/pages/back-issues/_pager";

describe("过刊 pager", () => {
  it("turns pages without clearing a search query", () => {
    window.history.replaceState(null, "", "/back-issues/?q=%E6%A8%A1%E5%9E%8B");
    document.body.innerHTML = `
      <div data-back-issues data-page-size="2">
        <p data-count></p>
        <section data-day="2026-11-26"><p data-day-count></p>
          <article data-row data-id="row-1"></article>
          <article data-row data-id="row-2"></article>
        </section>
        <section data-day="2026-11-18"><p data-day-count></p>
          <article data-row data-id="row-3"></article>
        </section>
        <p data-page-status></p>
        <div data-page-links>
          <a href="?" data-page="1" aria-current="page">1</a>
          <a href="?page=2" data-page="2">2</a>
        </div>
      </div>
    `;
    bindBackIssuePager();

    const rows = [...document.querySelectorAll<HTMLElement>("[data-row]")];
    expect(rows.filter((row) => !row.hidden)).toHaveLength(2);
    expect(document.querySelector("[data-page-status]")?.textContent).toBe("第 1 页，共 2 页 · 每页 2 条");
    expect(new URLSearchParams(window.location.search).get("q")).toBe("模型");

    const next = document.querySelector<HTMLAnchorElement>('a[data-page="2"]');
    if (!next) throw new Error("missing page 2");
    next.click();
    expect(rows.filter((row) => !row.hidden).map((row) => row.dataset.id)).toEqual(["row-3"]);
    expect(new URLSearchParams(window.location.search).get("page")).toBe("2");
    expect(new URLSearchParams(window.location.search).get("q")).toBe("模型");
    expect(document.querySelector<HTMLElement>("[data-day='2026-11-18']")?.hidden).toBe(false);
    expect(document.querySelector<HTMLElement>("[data-day='2026-11-26']")?.hidden).toBe(true);
  });
});
