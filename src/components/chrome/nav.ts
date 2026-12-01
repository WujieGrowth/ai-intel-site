/** Masthead current-item values. `detail` marks 归档. `about` and `back-issues` mark neither. */
export type NavCurrent = "latest" | "archive" | "detail" | "about" | "back-issues";

export type NavItemId = "latest" | "archive" | "rss";

export type PageMeasure = "page" | "archive";

/** RSS is never current. A detail page keeps 归档 current. 本刊说明 and 过刊 mark neither item. */
export function currentNavId(current: NavCurrent): "latest" | "archive" | null {
  if (current === "about" || current === "back-issues") return null;
  return current === "latest" ? "latest" : "archive";
}

/**
 * Archive lists use `--max-archive`. Detail stays on `--max` even though
 * 归档 is the current nav item. Pass `explicit` to override.
 */
export function resolveMeasure(current: NavCurrent, explicit?: PageMeasure): PageMeasure {
  if (explicit) return explicit;
  return current === "archive" ? "archive" : "page";
}
