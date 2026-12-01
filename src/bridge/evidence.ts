import { stripTrackingParams, SECTION_HASH } from "../collect/canonical";
import { isAllowedFetchUrl } from "../contract/ssrf";

/**
 * Public originals a reviewed handoff may cite.
 * Exact hosts only. This is not a fetch allowlist, and Actions does not request these URLs.
 * Redirects are not followed: the submitted host must already be the canonical one.
 * github.io is not a wildcard, and news.ycombinator.com is not a citation host.
 */
export const PUBLIC_EVIDENCE_HOSTS = [
  "x.com",
  "blog.google",
  "arxiv.org",
  "www.nist.gov",
  "openai.com",
  "deepmind.google",
  "huggingface.co",
  "platform.claude.com",
  "code.claude.com",
  "mistral.ai",
  "www.anthropic.com",
  "careersatdoordash.com",
  "geohot.github.io",
] as const;

export type EvidenceHost = (typeof PUBLIC_EVIDENCE_HOSTS)[number];

const MAX_EVIDENCE_URL = 200;
const SLUG = /^[A-Za-z0-9][A-Za-z0-9-]{1,120}$/;
const HTML_SLUG = /^[A-Za-z0-9][A-Za-z0-9-]{1,120}\.html$/;
const ARXIV_ABS = /^\d{4}\.\d{4,5}(?:v\d{1,3})?$/;
const X_ACCOUNT = /^[A-Za-z0-9_]{2,15}$/;
const X_STATUS = /^\d{5,20}$/;
const NIST_YEAR = /^\d{4}$/;
const NIST_MONTH = /^(?:0[1-9]|1[0-2])$/;

export function evidenceHost(raw: string): string | null {
  const canonical = canonicalPublicEvidenceUrl(raw);
  if (!canonical) return null;
  return new URL(canonical).hostname;
}

/**
 * Canonical citation. Tracking queries are removed. Any other query is refused.
 * A section id is kept. The result is null when the host or path is not allowed.
 */
export function canonicalPublicEvidenceUrl(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!isAllowedFetchUrl(trimmed, PUBLIC_EVIDENCE_HOSTS)) return null;
  if (pathIsOpaque(trimmed)) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.port !== "" && url.port !== "443") return null;
  const host = url.hostname.toLowerCase().replace(/\.+$/, "");
  if (!isEvidenceHost(host)) return null;
  stripTrackingParams(url);
  if ([...url.searchParams.keys()].length > 0) return null;
  if (url.hash !== "" && !SECTION_HASH.test(url.hash)) return null;
  url.protocol = "https:";
  url.hostname = host;
  url.port = "";
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, "");
  if (!pathAllowed(host, url)) return null;
  const canonical = url.toString();
  if (canonical.length > MAX_EVIDENCE_URL) return null;
  return canonical;
}

export function evidenceTopics(host: string, url: string): string[] {
  switch (host) {
    case "x.com":
      return ["公开帖"];
    case "blog.google":
      return ["官方博客"];
    case "openai.com":
    case "mistral.ai":
      return ["新闻"];
    case "deepmind.google":
      return ["研究"];
    case "huggingface.co":
      return ["模型"];
    case "platform.claude.com":
      return ["发布说明"];
    case "code.claude.com":
      return ["文档"];
    case "arxiv.org":
      return ["预印本"];
    case "www.nist.gov":
      return ["标准"];
    case "www.anthropic.com":
      return new URL(url).pathname.startsWith("/research/") ? ["研究"] : ["新闻"];
    case "careersatdoordash.com":
    case "geohot.github.io":
      return ["官方博客"];
    default:
      return ["官方博客"];
  }
}

function isEvidenceHost(host: string): host is EvidenceHost {
  return (PUBLIC_EVIDENCE_HOSTS as readonly string[]).includes(host);
}

function pathAllowed(host: EvidenceHost, url: URL): boolean {
  const parts = url.pathname.split("/").filter(Boolean);
  switch (host) {
    case "x.com":
      return xStatus(parts);
    case "blog.google":
      return parts.length >= 2 && slugs(parts);
    case "openai.com":
      return openaiPost(url.pathname, parts);
    case "deepmind.google":
      return oneUnder(parts, "blog");
    case "huggingface.co":
      return oneUnder(parts, "blog");
    case "platform.claude.com":
    case "code.claude.com":
      return claudeDocs(parts);
    case "mistral.ai":
      return oneUnder(parts, "news");
    case "arxiv.org":
      return parts.length === 2 && parts[0] === "abs" && ARXIV_ABS.test(parts[1] ?? "");
    case "www.nist.gov":
      return nistItem(parts);
    case "www.anthropic.com":
      return oneUnder(parts, "news") || oneUnder(parts, "research");
    case "careersatdoordash.com":
      return underBlog(parts, false);
    case "geohot.github.io":
      return underBlog(parts, true);
    default: {
      const unreachable: never = host;
      return unreachable;
    }
  }
}

function xStatus(parts: readonly string[]): boolean {
  return parts.length === 3 && X_ACCOUNT.test(parts[0] ?? "") && parts[1] === "status" && X_STATUS.test(parts[2] ?? "");
}

function openaiPost(pathname: string, parts: readonly string[]): boolean {
  if (pathname.includes("/customer-stories/") || pathname.startsWith("/business/learn") || pathname.startsWith("/ads/")) {
    return false;
  }
  return parts.length === 2 && (parts[0] === "index" || parts[0] === "research") && SLUG.test(parts[1] ?? "");
}

function claudeDocs(parts: readonly string[]): boolean {
  return parts.length >= 3 && parts[0] === "docs" && parts[1] === "en" && slugs(parts);
}

function nistItem(parts: readonly string[]): boolean {
  return (
    parts.length === 5 &&
    parts[0] === "news-events" &&
    (parts[1] === "news" || parts[1] === "events") &&
    NIST_YEAR.test(parts[2] ?? "") &&
    NIST_MONTH.test(parts[3] ?? "") &&
    SLUG.test(parts[4] ?? "")
  );
}

function oneUnder(parts: readonly string[], prefix: string): boolean {
  return parts.length === 2 && parts[0] === prefix && SLUG.test(parts[1] ?? "");
}

/** `/blog/…` only. The index itself is not an article. `.html` is the geohot permalink suffix. */
function underBlog(parts: readonly string[], allowHtml: boolean): boolean {
  if (parts.length < 2 || parts[0] !== "blog") return false;
  return parts.every((part, index) => {
    if (SLUG.test(part)) return true;
    return allowHtml && index === parts.length - 1 && HTML_SLUG.test(part);
  });
}

function slugs(parts: readonly string[]): boolean {
  return parts.every((part) => SLUG.test(part));
}

/** Encoded separators, backslashes, and dot segments are not stable public paths. */
function pathIsOpaque(raw: string): boolean {
  const scheme = raw.indexOf("://");
  if (scheme < 0) return true;
  const rest = raw.slice(scheme + 3);
  const slash = rest.indexOf("/");
  if (slash < 0) return false;
  const path = rest.slice(slash).split(/[?#]/, 1)[0] ?? "";
  if (path.includes("%") || path.includes("\\") || path.includes("//")) return true;
  return path.split("/").some((part) => part === "." || part === "..");
}
