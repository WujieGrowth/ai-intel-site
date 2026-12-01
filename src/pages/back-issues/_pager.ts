import { BACK_ISSUE_PAGE_SIZE } from "../../data/history-ledger";
import { archiveCountText, pageBounds, pageStatus } from "../archive/_present";

/**
 * Paginate the static back-issue rows. Search `q` is left untouched.
 * Cards stay in the HTML when script is absent; the first page is already visible.
 */
export function bindBackIssuePager(root: ParentNode = document): void {
  const scope = root.querySelector<HTMLElement>("[data-back-issues]");
  if (!scope || scope.dataset.backIssueBound === "true") return;
  scope.dataset.backIssueBound = "true";

  const cards = [...scope.querySelectorAll<HTMLElement>("[data-row]")];
  const days = [...scope.querySelectorAll<HTMLElement>("[data-day]")];
  const count = scope.querySelector<HTMLElement>("[data-count]");
  const status = scope.querySelector<HTMLElement>("[data-page-status]");
  const links = scope.querySelector<HTMLElement>("[data-page-links]");
  const pageSize = readPageSize(scope);
  let page = readPage();

  const render = () => {
    const bounds = pageBounds(page, cards.length, pageSize);
    page = bounds.page;
    const visible = new Set(cards.slice(bounds.start, bounds.end));
    for (const card of cards) card.hidden = !visible.has(card);
    for (const day of days) {
      const dayCards = [...day.querySelectorAll<HTMLElement>("[data-row]")];
      const dayVisible = dayCards.filter((card) => visible.has(card));
      day.hidden = dayVisible.length === 0;
      const dayCount = day.querySelector<HTMLElement>("[data-day-count]");
      if (dayCount) dayCount.textContent = `${dayVisible.length} 条`;
    }
    if (count) {
      count.textContent = archiveCountText({
        page,
        filtered: cards.length,
        windowTotal: cards.length,
        query: "",
        pageSize,
      });
    }
    if (status) status.textContent = pageStatus(bounds.page, bounds.pages, pageSize);
    paintLinks(links, bounds.page, bounds.pages);
    writePage(page);
  };

  links?.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const anchor = target.closest("a[data-page]");
    if (!(anchor instanceof HTMLAnchorElement) || !links.contains(anchor)) return;
    event.preventDefault();
    const next = Number(anchor.dataset.page);
    if (!Number.isFinite(next)) return;
    page = next;
    render();
  });

  render();
}

function readPageSize(scope: HTMLElement): number {
  const parsed = Number(scope.dataset.pageSize);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : BACK_ISSUE_PAGE_SIZE;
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
