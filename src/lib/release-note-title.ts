import { SECTION_HASH } from "../collect/canonical";
import { resolveWrittenDisplayTitle } from "./official-display-title";

/**
 * Claude's release-note feed names every entry with the month heading
 * (`Claude Platform release notes — November 30, 2026`). The official
 * section id is the URL hash the collector already keeps, the same id as
 * the list item on the release-notes page. List and detail show that id.
 * Stored ids, titles, and fact lines stay as collected.
 */
const MONTH_HEADING = /^Claude Platform release notes \u2014 [A-Z][a-z]+ \d{1,2}, \d{4}$/;

export function releaseNoteSectionTitle(item: { title: string; sourceUrl: string }): string | null {
  if (!MONTH_HEADING.test(item.title.trim())) return null;
  let url: URL;
  try {
    url = new URL(item.sourceUrl.trim());
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/\.+$/, "");
  if (host !== "platform.claude.com") return null;
  if (!url.pathname.split("/").includes("release-notes")) return null;
  if (!SECTION_HASH.test(url.hash)) return null;
  let anchor = url.hash.slice(1);
  try {
    anchor = decodeURIComponent(anchor);
  } catch {
    return null;
  }
  if (!SECTION_HASH.test(`#${anchor}`)) return null;
  return anchor;
}

/**
 * Title to show. A written Chinese display title wins.
 * A Claude month heading still falls through to its section id, not the repeated month line.
 * Other sources pass through, including titles that are already Chinese.
 */
export function itemTitleForDisplay(item: {
  id?: string;
  title: string;
  sourceUrl: string;
  titleZh?: string | null;
}): string {
  return resolveWrittenDisplayTitle(item) ?? releaseNoteSectionTitle(item) ?? item.title;
}
