import { sanitizeText } from "../contract/sanitize";
import { dateFromIso, dateFromRfc822, emptyDate, type RawSignal } from "./map";

export function parseArxiv(xml: string): RawSignal[] {
  return blocks(xml, "entry").map((entry) => {
    const id = text(entry, "id");
    const title = sanitizeText(text(entry, "title"), 180);
    const published = text(entry, "published");
    const authors = blocks(entry, "author").map((author) => sanitizeText(text(author, "name"), 80)).filter(Boolean);
    const categories = [...entry.matchAll(/<category\b[^>]*term="([^"]+)"/g)].map((match) => match[1] ?? "");
    return {
      externalId: id.split("/abs/").pop() ?? id,
      title,
      url: id.startsWith("http") ? id.replace("http://", "https://") : "",
      authors,
      categories,
      publishedAt: published ? dateFromIso(published) : emptyDate(),
    };
  }).filter((item) => item.title && item.url.startsWith("https://"));
}

export function parseRss(xml: string): RawSignal[] {
  return blocks(xml, "item").map((item) => {
    const title = cleanFeedText(textRaw(item, "title"), 180);
    const link = linkOf(item);
    const pubDate = textRaw(item, "pubDate");
    const guid = cleanFeedText(textRaw(item, "guid"), 300) || link;
    const categories = blocks(withoutBodies(item), "category")
      .map((category) => cleanFeedText(category, 80))
      .filter(Boolean);
    return {
      externalId: guid,
      title,
      url: link.startsWith("https://") ? link : "",
      authors: [],
      categories,
      publishedAt: pubDate ? dateFromRfc822(pubDate) : emptyDate(),
    };
  }).filter((item) => item.title && item.url.startsWith("https://"));
}

/** RSS items, or Atom entries when the document is an Atom feed. Bodies are not copied. */
export function parseFeed(xml: string): RawSignal[] {
  const head = xml.trimStart().slice(0, 800).toLowerCase();
  const atom = head.includes("<feed") && !head.includes("<rss") && !head.includes("<rdf");
  if (atom) return parseAtom(xml);
  const rss = parseRss(xml);
  if (rss.length > 0) return rss;
  return parseAtom(xml);
}

export function parseAtom(xml: string): RawSignal[] {
  return blocksNamed(xml, "entry").map((entry) => {
    const head = withoutBodies(entry);
    const title = cleanFeedText(textRawNamed(head, "title"), 180);
    const link = atomPermalink(head);
    const published = cleanFeedText(textRawNamed(head, "published"), 80);
    const updated = cleanFeedText(textRawNamed(head, "updated"), 80);
    const when = published || updated;
    const id = cleanFeedText(textRawNamed(head, "id"), 300);
    const authors = blocksNamed(head, "author")
      .map((author) => cleanFeedText(textRawNamed(author, "name"), 80))
      .filter(Boolean);
    const categories = [...head.matchAll(/<category\b[^>]*\bterm\s*=\s*"([^"]*)"/gi)]
      .map((match) => sanitizeText(match[1] ?? "", 80))
      .filter(Boolean);
    return {
      externalId: id || link,
      title,
      url: link.startsWith("https://") ? link : "",
      authors,
      categories,
      publishedAt: when ? dateFromIso(when) : emptyDate(),
    };
  }).filter((item) => item.title && item.url.startsWith("https://"));
}

/** Feed text may be wrapped in CDATA. Markup is removed; the wrapped words stay. */
export function cleanFeedText(value: string, max = 300): string {
  const cdata = value.match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
  return sanitizeText(cdata ? cdata[1] : value, max);
}

/** Drop description, summary, and content so a mention inside the body cannot become metadata. */
function withoutBodies(xml: string): string {
  const pattern = new RegExp(
    "<(?:[\\w-]+:)?(?:description|encoded|summary|content)\\b[^>]*>[\\s\\S]*?</(?:[\\w-]+:)?(?:description|encoded|summary|content)>",
    "gi",
  );
  return xml.replace(pattern, "");
}

function atomPermalink(entry: string): string {
  const tags = [...entry.matchAll(/<link\b([^>]*?)\/?>/gi)];
  for (const tag of tags) {
    const attrs = tag[1] ?? "";
    const href = sanitizeText(decodeAttr(attrs, "href"), 300);
    if (!href.startsWith("https://")) continue;
    const rel = (decodeAttr(attrs, "rel") || "alternate").toLowerCase();
    if (rel !== "alternate") continue;
    const lower = href.toLowerCase();
    if (lower.includes("/feed/") || lower.includes("#comments")) continue;
    return href;
  }
  return "";
}

function decodeAttr(attrs: string, name: string): string {
  const match = attrs.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i"));
  return match?.[2] ?? match?.[3] ?? "";
}

function blocks(xml: string, tag: string): string[] {
  const pattern = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, "gi");
  return [...xml.matchAll(pattern)].map((match) => match[1] ?? "");
}

function blocksNamed(xml: string, tag: string): string[] {
  const pattern = new RegExp(`<(?:[\\w-]+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${tag}>`, "gi");
  return [...xml.matchAll(pattern)].map((match) => match[1] ?? "");
}

function textRawNamed(xml: string, tag: string): string {
  const match = xml.match(new RegExp(`<(?:[\\w-]+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${tag}>`, "i"));
  return match?.[1] ?? "";
}

function text(xml: string, tag: string): string {
  return cleanFeedText(textRaw(xml, tag));
}

function textRaw(xml: string, tag: string): string {
  const match = xml.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
  return match?.[1] ?? "";
}

function linkOf(item: string): string {
  const plain = cleanFeedText(textRaw(item, "link"), 300);
  if (plain.startsWith("https://")) return plain;
  const href = item.match(/<link\b[^>]*href="(https:[^"]+)"/i);
  return href?.[1] ?? plain;
}
