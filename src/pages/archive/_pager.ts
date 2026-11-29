import { ARCHIVE_PAGE_SIZE, archiveCountText, emptyCopy, pageBounds, pageStatus } from "./_present";

/**
 * Paginate the cards already filtered by bindFilters() and bindSearch().
 * Call this after those binders so a click updates hidden state before this pass.
 */
export function bindArchivePager(root: ParentNode = document): void {
  const scope = root.querySelector<HTMLElement>("[data-filter-root]");
  if (!scope || scope.dataset.archiveBound === "true") return;
  scope.dataset.archiveBound = "true";

  const cards = [...scope.querySelectorAll<HTMLElement>("[data-card]")];
  const days = [...scope.querySelectorAll<HTMLElement>("[data-day]")];
  const count = scope.querySelector<HTMLElement>("[data-count]");
  const empty = scope.querySelector<HTMLElement>("[data-empty]");
  const emptyCopyNode = scope.querySelector<HTMLElement>("[data-empty-copy]");
  const list = scope.querySelector<HTMLElement>("[data-archive-list]");
  const pager = scope.querySelector<HTMLElement>("[data-pager]");
  const status = scope.querySelector<HTMLElement>("[data-page-status]");
  const links = scope.querySelector<HTMLElement>("[data-page-links]");
  const input = scope.querySelector<HTMLInputElement>("input[data-search]");
  const topicButtons = [...scope.querySelectorAll<HTMLButtonElement>("button[data-topic]")];
  const priorityButtons = [...scope.querySelectorAll<HTMLButtonElement>("button[data-priority]")];
  const resetButton = scope.querySelector<HTMLButtonElement>("[data-reset]");
  const clearButton = scope.querySelector<HTMLButtonElement>("[data-empty-clear]");
  const pageSize = readPageSize(scope);

  let page = readPage();
  let matched: HTMLElement[] = [];

  const render = (mode: "sync" | "filter" | "page") => {
    if (mode !== "page") matched = cards.filter((card) => !card.hidden);
    if (mode === "filter") page = 1;
    const bounds = pageBounds(page, matched.length, pageSize);
    page = bounds.page;
    const visible = new Set(matched.slice(bounds.start, bounds.end));
    const matchedSet = new Set(matched);

    for (const card of cards) card.hidden = !visible.has(card);
    for (const day of days) {
      const dayCards = [...day.querySelectorAll<HTMLElement>("[data-card]")];
      const dayMatched = dayCards.filter((card) => matchedSet.has(card));
      const dayVisible = dayMatched.filter((card) => visible.has(card));
      day.hidden = dayVisible.length === 0;
      const dayCount = day.querySelector<HTMLElement>("[data-day-count]");
      if (dayCount) dayCount.textContent = `${dayVisible.length} 条`;
    }

    const query = input?.value ?? "";
    if (count) {
      count.hidden = false;
      count.textContent = archiveCountText({
        page,
        filtered: matched.length,
        windowTotal: cards.length,
        query,
        pageSize,
      });
    }
    if (emptyCopyNode) emptyCopyNode.textContent = emptyCopy(query, cards.length);
    if (empty) empty.hidden = matched.length !== 0;
    if (list) list.hidden = matched.length === 0;
    if (pager) pager.hidden = matched.length === 0;
    if (status) status.textContent = pageStatus(bounds.page, bounds.pages, pageSize);
    paintLinks(links, bounds.page, bounds.pages);
    highlightTitles(cards, query);
    writePage(page);
  };

  for (const button of topicButtons) {
    button.addEventListener("click", () => render("filter"));
  }
  for (const button of priorityButtons) {
    button.addEventListener("click", () => render("filter"));
  }
  resetButton?.addEventListener("click", () => render("filter"));
  input?.addEventListener("input", () => render("filter"));
  input?.addEventListener("search", () => render("filter"));
  clearButton?.addEventListener("click", () => {
    resetButton?.click();
  });
  links?.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const anchor = target.closest("a[data-page]");
    if (!(anchor instanceof HTMLAnchorElement) || !links?.contains(anchor)) return;
    event.preventDefault();
    const next = Number(anchor.dataset.page);
    if (!Number.isFinite(next)) return;
    page = next;
    render("page");
  });

  render("sync");
}

function readPageSize(scope: HTMLElement): number {
  const parsed = Number(scope.dataset.pageSize);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : ARCHIVE_PAGE_SIZE;
}

function readPage(): number {
  const raw = new URLSearchParams(window.location.search).get("page");
  if (!raw || !/^[1-9]\d*$/.test(raw)) return 1;
  return Number(raw);
}

function writePage(page: number): void {
  const params = new URLSearchParams(window.location.search);
  if (page <= 1) params.delete("page");
  else params.set("page", String(page));
  const query = params.toString();
  const next = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
  if (`${window.location.pathname}${window.location.search}${window.location.hash}` !== next) {
    window.history.replaceState(null, "", next);
  }
}

function pageHref(page: number): string {
  const params = new URLSearchParams(window.location.search);
  if (page <= 1) params.delete("page");
  else params.set("page", String(page));
  const query = params.toString();
  return `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
}

function paintLinks(box: HTMLElement | null, current: number, pages: number): void {
  if (!box) return;
  const focusInside = box.contains(document.activeElement);
  box.replaceChildren();
  if (current > 1) box.append(pageLink(current - 1, "上一页"));
  for (let number = 1; number <= pages; number += 1) {
    box.append(pageLink(number, String(number), number === current));
  }
  if (current < pages) box.append(pageLink(current + 1, "下一页"));
  if (focusInside) box.querySelector<HTMLElement>("[aria-current='page']")?.focus();
}

function pageLink(page: number, label: string, current = false): HTMLAnchorElement {
  const anchor = document.createElement("a");
  anchor.href = pageHref(page);
  anchor.dataset.page = String(page);
  anchor.textContent = label;
  if (current) anchor.setAttribute("aria-current", "page");
  return anchor;
}

function highlightTitles(cards: readonly HTMLElement[], query: string): void {
  for (const card of cards) {
    const link = card.querySelector<HTMLAnchorElement>("a[data-display-title]");
    if (link) paintHighlight(link, query);
  }
}

function paintHighlight(link: HTMLAnchorElement, query: string): void {
  const text = link.dataset.displayTitle ?? "";
  const normalized = query.trim().toLocaleLowerCase("zh-CN").replace(/\s+/g, " ");
  const parts = normalized ? normalized.split(" ").filter((part) => part.length > 0) : [];
  if (parts.length === 0) {
    link.textContent = text;
    return;
  }

  const lower = text.toLocaleLowerCase("zh-CN");
  const ranges: Array<[number, number]> = [];
  for (const part of parts) {
    let from = 0;
    while (from < lower.length) {
      const at = lower.indexOf(part, from);
      if (at < 0) break;
      ranges.push([at, at + part.length]);
      from = at + part.length;
    }
  }
  if (ranges.length === 0) {
    link.textContent = text;
    return;
  }

  ranges.sort((left, right) => left[0] - right[0] || left[1] - right[1]);
  const merged: Array<[number, number]> = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (!last || range[0] > last[1]) merged.push([range[0], range[1]]);
    else last[1] = Math.max(last[1], range[1]);
  }

  const fragment = document.createDocumentFragment();
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) fragment.append(text.slice(cursor, start));
    const mark = document.createElement("mark");
    mark.className = "query-hit";
    mark.textContent = text.slice(start, end);
    fragment.append(mark);
    cursor = end;
  }
  if (cursor < text.length) fragment.append(text.slice(cursor));
  link.replaceChildren(fragment);
}
