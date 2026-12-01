/**
 * Home search leaves for the archive.
 * The home digest already lists the current window. Typing still opens the
 * paginated archive with the same `q`, topic, and priority, instead of
 * turning the digest into a second search result.
 */

/** Idle time after the last keystroke before a home query opens the archive. */
export const HOME_SEARCH_HANDOFF_DELAY_MS = 400;

export interface ArchiveSearchFilters {
  topic?: string | null;
  priority?: string | null;
}

export interface HomeSearchClock {
  set(fn: () => void, ms: number): number;
  clear(id: number): void;
}

export interface HomeSearchHandoffOptions {
  archivePath: string;
  delayMs?: number;
  /** Defaults to the current page. Tests pass the query string they staged. */
  locationSearch?: string;
  navigate?: (href: string, mode: "assign" | "replace") => void;
  clock?: HomeSearchClock;
}

const browserClock: HomeSearchClock = {
  set: (fn, ms) => window.setTimeout(fn, ms) as unknown as number,
  clear: (id) => window.clearTimeout(id),
};

/** Archive URL for a non-empty query. Blank queries stay on the cover. */
export function archiveSearchHref(
  archivePath: string,
  query: string,
  filters: ArchiveSearchFilters = {},
): string | null {
  const q = query.trim();
  if (!q) return null;
  const params = new URLSearchParams();
  params.set("q", q);
  const topic = filters.topic?.trim() ?? "";
  const priority = filters.priority?.trim() ?? "";
  if (topic && topic !== "all") params.set("topic", topic);
  if (priority && priority !== "all") params.set("priority", priority);
  return `${archivePath}?${params.toString()}`;
}

/**
 * Send a home query to the archive instead of filtering the digest.
 * Enter leaves immediately. Typing leaves after a short pause so a word
 * is not cut off on the first character. A shared `/?q=` link is replaced
 * so Back does not return to a digest that was not asked to answer it.
 * Back from a typed search restores the digest and does not bounce forward.
 */
export function bindHomeSearchHandoff(
  root: ParentNode = document,
  options: HomeSearchHandoffOptions,
): void {
  const scope = root.querySelector<HTMLElement>("[data-filter-root]");
  if (!scope || scope.dataset.homeSearchBound === "true") return;
  const archivePath = options.archivePath;
  if (!archivePath) return;
  const input = scope.querySelector<HTMLInputElement>("input[data-search]");
  if (!input) return;
  scope.dataset.homeSearchBound = "true";

  const delayMs = options.delayMs ?? HOME_SEARCH_HANDOFF_DELAY_MS;
  const clock = options.clock ?? browserClock;
  const navigate =
    options.navigate ??
    ((href: string, mode: "assign" | "replace") => {
      if (mode === "replace") window.location.replace(href);
      else window.location.assign(href);
    });

  let timer = 0;
  let composing = false;
  let left = false;

  const paint = (query: string) => {
    const href = archiveSearchHref(archivePath, query, readFilters(scope)) ?? archivePath;
    for (const link of root.querySelectorAll<HTMLAnchorElement>("a[data-window-search]")) {
      link.setAttribute("href", href);
    }
  };

  const go = (query: string, mode: "assign" | "replace") => {
    if (left) return;
    clock.clear(timer);
    timer = 0;
    const href = archiveSearchHref(archivePath, query, readFilters(scope));
    paint(query);
    if (!href) return;
    left = true;
    navigate(href, mode);
  };

  const schedule = () => {
    if (left || composing) return;
    clock.clear(timer);
    timer = 0;
    const query = input.value;
    paint(query);
    if (!query.trim()) return;
    timer = clock.set(() => {
      timer = 0;
      go(input.value, "assign");
    }, delayMs);
  };

  input.addEventListener("input", () => {
    if (!composing) schedule();
  });
  input.addEventListener("compositionstart", () => {
    composing = true;
    clock.clear(timer);
    timer = 0;
  });
  input.addEventListener("compositionend", () => {
    composing = false;
    schedule();
  });
  input.addEventListener("search", () => {
    if (input.value.trim()) go(input.value, "assign");
    else {
      clock.clear(timer);
      timer = 0;
      paint("");
    }
  });
  input.form?.addEventListener("submit", (event) => {
    event.preventDefault();
    if (input.value.trim()) go(input.value, "assign");
    else {
      clock.clear(timer);
      timer = 0;
      paint("");
    }
  });
  for (const button of scope.querySelectorAll<HTMLButtonElement>("[data-reset]")) {
    button.addEventListener("click", () => {
      clock.clear(timer);
      timer = 0;
      if (left) return;
      input.value = "";
      paint("");
    });
  }
  window.addEventListener("pageshow", () => {
    if (!input.isConnected) return;
    left = false;
    clock.clear(timer);
    timer = 0;
    paint(input.value);
  });

  const initial = new URLSearchParams(options.locationSearch ?? window.location.search).get("q") ?? "";
  if (initial.trim()) {
    input.value = initial;
    go(initial, "replace");
  }
}

function readFilters(scope: ParentNode): ArchiveSearchFilters {
  return {
    topic: pressed(scope, "topic"),
    priority: pressed(scope, "priority"),
  };
}

function pressed(scope: ParentNode, key: "topic" | "priority"): string | null {
  const button = scope.querySelector<HTMLButtonElement>(`button[data-${key}][aria-pressed="true"]`);
  return button?.dataset[key] ?? null;
}
