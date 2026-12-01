import type { PublicItem } from "../../contract/types";
import { displaySourceLine, displayTitle } from "./source-display";

/**
 * RSS fallback when a row has no written fact and no distinctive metadata.
 * It does not restate the title.
 */
export const MODEST_FEED_FACT = "只记录了标题与官方链接，没有更多已核事实。";

/** Fields a scan line may read. Dates, analysis, and priority are intentionally absent. */
export type FeedFactSource = Pick<PublicItem, "title" | "facts" | "sourceName" | "sourceUrl">;

const LABEL = /^(?:标题|作者|来源页)[:：]/;
const DISCLAIMER = /仅凭这条元数据|仅凭公开原文|买方、付款|没有买方或付款/;
const POLICY = /会员|生财/;

/**
 * One sentence for a list row.
 * Uses the first already-written fact when the record has one.
 * Otherwise writes a short Chinese line from authors, an official-link anchor,
 * a community URL id, or an arXiv id. Returns null when none of those exist.
 */
export function feedFactSentence(item: FeedFactSource): string | null {
  const written = writtenFact(item);
  if (written) return written;
  const derived = derivedFact(item);
  if (!derived) return null;
  if (item.title.trim().length > 0 && derived.includes(item.title.trim())) return null;
  return derived;
}

/** The list sentence, or a modest line when the list stays quiet. */
export function rssFactDescription(item: FeedFactSource): string {
  return feedFactSentence(item) ?? MODEST_FEED_FACT;
}

function writtenFact(item: FeedFactSource): string | null {
  const title = item.title.trim();
  const shown = displayTitle(title);
  for (const raw of item.facts) {
    const line = raw.trim();
    if (line.length < 4) continue;
    if (LABEL.test(line)) continue;
    if (DISCLAIMER.test(line)) continue;
    if (POLICY.test(line)) continue;
    if (line.includes("https://") || line.includes("http://")) continue;
    if (line === title || line === shown) continue;
    const sentence = firstSentence(line);
    if (sentence.length < 4) continue;
    if (sentence === title || sentence === shown) continue;
    return sentence;
  }
  return null;
}

function firstSentence(line: string): string {
  const match = /^[\s\S]*?[。！？]/.exec(line);
  return (match?.[0] ?? line).trim();
}

function derivedFact(item: FeedFactSource): string | null {
  const authors = authorNames(item);
  if (authors) return `公开记录中的作者为 ${authors}。`;
  const anchor = claudeAnchor(item.sourceUrl);
  if (anchor) return `官方链接的锚点是 ${anchor}。`;
  const org = huggingfaceOrg(item.sourceUrl);
  if (org && displaySourceLine(item.sourceName, item.sourceUrl) === "Hugging Face 社区") {
    return `网址中的作者标识是 ${org}。`;
  }
  const arxiv = arxivId(item.sourceUrl);
  if (arxiv) return `arXiv 编号为 ${arxiv}。`;
  return null;
}

function authorNames(item: FeedFactSource): string | null {
  const line = item.facts.find((fact) => /^作者[:：]/.test(fact));
  const names = line?.replace(/^作者[:：]\s*/, "").trim() ?? "";
  if (!names || names === "来源未提供") return null;
  if (POLICY.test(names) || names.includes("http://") || names.includes("https://")) return null;
  return names;
}

function claudeAnchor(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.hostname !== "platform.claude.com") return null;
  const hash = parsed.hash.replace(/^#/, "");
  if (!hash) return null;
  try {
    const anchor = decodeURIComponent(hash).trim();
    if (!anchor || /[\s<>"]/.test(anchor) || anchor.includes("://")) return null;
    return anchor;
  } catch {
    return null;
  }
}

function huggingfaceOrg(url: string): string | null {
  const match = /^https:\/\/huggingface\.co\/blog\/([^/?#]+)\/[^/?#]+\/?$/.exec(url);
  const org = match?.[1];
  if (!org || org.includes(".")) return null;
  return org;
}

function arxivId(url: string): string | null {
  const match = /arxiv\.org\/(?:abs|pdf|html)\/(\d{4}\.\d{4,5}(?:v\d+)?)/i.exec(url);
  return match?.[1] ?? null;
}
