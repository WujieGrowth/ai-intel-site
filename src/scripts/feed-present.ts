import { normalizeSearchText } from "../contract/search";

export function resultCountText(visible: number, total: number): string {
  return `找到 ${visible} 条，共 ${total} 条`;
}

export function emptyBodyText(query: string, total: number): string {
  const trimmed = query.trim();
  if (trimmed) {
    return `没有与「${trimmed}」匹配的结果。试试其他关键词，或清除搜索，查看本窗全部 ${total} 条。`;
  }
  return `没有与当前主题或优先级匹配的条目。清除筛选后可查看全部 ${total} 条。`;
}

/** Count line and empty state. Cards themselves stay in the document. */
export function presentResults(scope: ParentNode, visible: number, total: number, query: string): void {
  const count = scope.querySelector<HTMLElement>("[data-count]");
  const empty = scope.querySelector<HTMLElement>("[data-empty]");
  const searching = query.trim().length > 0;
  if (count) {
    const resting = count.dataset.restingCount ?? "";
    if (searching && visible > 0) {
      count.hidden = false;
      count.textContent = resultCountText(visible, total);
    } else if (!searching && resting.length > 0 && visible === total && total > 0) {
      count.hidden = false;
      count.textContent = resting;
    } else {
      count.hidden = true;
      count.textContent = "";
    }
  }
  if (empty) {
    const show = total > 0 && visible === 0;
    empty.hidden = !show;
    if (show) {
      const body = empty.querySelector<HTMLElement>("[data-empty-body]");
      if (body) body.textContent = emptyBodyText(query, total);
    }
  }
}

/** Highlight query hits in title links. Uses text nodes, not HTML parsing. */
export function highlightTitles(cards: readonly HTMLElement[], query: string): void {
  for (const card of cards) {
    const link = card.querySelector<HTMLElement>("[data-title-link]");
    if (!link) continue;
    paintTitle(link, card.dataset.title ?? "", query);
  }
}

export function titleRanges(title: string, query: string): Array<[number, number]> {
  const parts = normalizeSearchText(query).split(" ").filter((part) => part.length > 0);
  if (parts.length === 0 || title.length === 0) return [];
  const lower = title.toLocaleLowerCase("zh-CN");
  if (lower.length !== title.length) return [];
  const ranges: Array<[number, number]> = [];
  for (const part of parts) {
    let from = 0;
    while (from < lower.length) {
      const index = lower.indexOf(part, from);
      if (index < 0) break;
      ranges.push([index, index + part.length]);
      from = index + part.length;
    }
  }
  return mergeRanges(ranges);
}

function paintTitle(link: HTMLElement, title: string, query: string): void {
  const ranges = titleRanges(title, query);
  if (ranges.length === 0) {
    if (link.textContent !== title || link.querySelector("mark")) link.textContent = title;
    return;
  }
  const fragment = document.createDocumentFragment();
  let cursor = 0;
  for (const [start, end] of ranges) {
    if (start > cursor) fragment.append(document.createTextNode(title.slice(cursor, start)));
    const mark = document.createElement("mark");
    mark.className = "query-hit";
    mark.textContent = title.slice(start, end);
    fragment.append(mark);
    cursor = end;
  }
  if (cursor < title.length) fragment.append(document.createTextNode(title.slice(cursor)));
  link.replaceChildren(fragment);
}

function mergeRanges(ranges: Array<[number, number]>): Array<[number, number]> {
  const sorted = [...ranges].sort((left, right) => left[0] - right[0] || left[1] - right[1]);
  const merged: Array<[number, number]> = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (!last || range[0] > last[1]) merged.push([range[0], range[1]]);
    else last[1] = Math.max(last[1], range[1]);
  }
  return merged;
}
