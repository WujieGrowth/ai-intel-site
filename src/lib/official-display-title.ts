import overlayJson from "../data/display-titles.json";

/**
 * Hand-written Chinese display titles, keyed by the stable public id.
 * Edit this map to add or change a title. Collection does not call a
 * translation API. The source `title` stays the original string.
 * Keys stay after an id leaves the published window: 过刊 still resolves
 * them by id. Do not drop a key only because it is absent from items.json.
 */
const HAN = /[\u4e00-\u9fff]/;
const PUBLIC_ID = /^[a-z][a-z0-9-]{2,78}$/;

export interface DisplayTitleInput {
  id?: string;
  title: string;
  sourceUrl: string;
  titleZh?: string | null;
}

function readOverlay(value: unknown): Record<string, string> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("display-titles.json must be an object");
  }
  const overlay: Record<string, string> = {};
  for (const [id, title] of Object.entries(value)) {
    const cleaned = cleanDisplayTitle(title);
    if (!PUBLIC_ID.test(id) || !cleaned) {
      throw new Error(`display title for ${id} is not a stable id and a written title`);
    }
    overlay[id] = cleaned;
  }
  return overlay;
}

export const displayTitleOverlay: Readonly<Record<string, string>> = readOverlay(overlayJson);

export function cleanDisplayTitle(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (value.length < 1 || value.length > 200 || value !== value.trim()) return null;
  return value;
}

export function containsHan(value: string): boolean {
  return HAN.test(value);
}

/**
 * Official news the journal shows in Chinese.
 * Hugging Face counts only for `/blog/huggingface/…`.
 * Community posts, arXiv, and other hosts stay on the source title.
 */
function officialHttpsUrl(sourceUrl: string): URL | null {
  let url: URL;
  try {
    url = new URL(sourceUrl.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  return url;
}

function officialHost(url: URL): string {
  return url.hostname.toLowerCase().replace(/\.+$/, "").replace(/^www\./, "");
}

export function isOfficialNewsItem(item: { sourceUrl: string }): boolean {
  const url = officialHttpsUrl(item.sourceUrl);
  if (!url) return false;
  const host = officialHost(url);
  const path = url.pathname;
  switch (host) {
    case "openai.com":
      if (path.includes("/customer-stories/") || path.startsWith("/business/learn") || path.startsWith("/ads/")) {
        return false;
      }
      return path.startsWith("/index/") || path.startsWith("/research/");
    case "deepmind.google":
      return path === "/blog" || path.startsWith("/blog/");
    case "github.blog":
      return path.startsWith("/changelog/");
    case "platform.claude.com":
      return path.split("/").includes("release-notes");
    case "code.claude.com":
      return path.split("/").includes("changelog");
    case "mistral.ai":
      return path === "/news" || path.startsWith("/news/");
    case "nist.gov":
      return true;
    case "developer.nvidia.com":
      return path === "/blog" || path.startsWith("/blog/");
    case "huggingface.co": {
      const parts = path.split("/").filter(Boolean);
      return parts[0] === "blog" && (parts[1] ?? "").toLowerCase() === "huggingface" && parts.length >= 3;
    }
    default:
      return false;
  }
}

/**
 * Family key for the published-window floor.
 * Same host and path rules as `isOfficialNewsItem`. `sourceName` is not read.
 * arXiv, community posts, Daily Papers, and other non-official rows return null.
 */
export function officialSourceFamily(item: { sourceUrl: string }): string | null {
  if (!isOfficialNewsItem(item)) return null;
  const url = officialHttpsUrl(item.sourceUrl);
  if (!url) return null;
  const host = officialHost(url);
  if (host === "huggingface.co") return "huggingface.co/blog/huggingface";
  return host;
}

/**
 * Written Chinese to show, or the source title when it is already Chinese.
 * Official entries in the overlay win, so editing the map updates the next build.
 * `titleZh` is the copy kept on the record when a recrawl does not resend it.
 * Returns null when the caller should keep the source title or a section id.
 */
export function resolveWrittenDisplayTitle(
  item: DisplayTitleInput,
  overlay: Readonly<Record<string, string>> = displayTitleOverlay,
): string | null {
  if (containsHan(item.title)) return item.title;
  if (item.id && isOfficialNewsItem(item)) {
    const mapped = cleanDisplayTitle(overlay[item.id]);
    if (mapped) return mapped;
  }
  return cleanDisplayTitle(item.titleZh);
}

/** Keep a written `titleZh` when the fresh crawl does not send one. Does not change `title`. */
export function preserveDisplayTitle<T extends DisplayTitleInput>(
  prior: { titleZh?: string | null } | undefined,
  next: T,
): T {
  const incoming = cleanDisplayTitle(next.titleZh);
  if (incoming) return next;
  const kept = cleanDisplayTitle(prior?.titleZh);
  if (!kept) return next;
  return { ...next, titleZh: kept };
}

/**
 * Copy the official overlay onto `titleZh` so the next recrawl can keep it.
 * Leaves the source title alone. Skips records whose source title is already Chinese,
 * and does not retitle community, arXiv, or other non-official rows.
 */
export function stampOfficialDisplayTitles<T extends DisplayTitleInput>(
  items: readonly T[],
  overlay: Readonly<Record<string, string>> = displayTitleOverlay,
): T[] {
  return items.map((item) => {
    if (containsHan(item.title) || !isOfficialNewsItem(item) || !item.id) return item;
    const mapped = cleanDisplayTitle(overlay[item.id]);
    if (!mapped || item.titleZh === mapped) return item;
    return { ...item, titleZh: mapped };
  });
}
