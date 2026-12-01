import { isAllowedFetchUrl } from "../contract/ssrf";

/** Stop reading once a feed exceeds this. A large Atom document is truncated to complete entries. */
export const MAX_FEED_BYTES = 800_000;
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 12_000;

export type FeedBodyKind = "xml" | "json";

export interface FeedFetch {
  status: number;
  body: string;
  etag: string | null;
  lastModified: string | null;
}

export interface FeedRequest {
  etag?: string | null;
  lastModified?: string | null;
  bodyKind?: FeedBodyKind;
}

/** XML is recognized from the body. A text/plain MIME type is not a reason to reject it. */
export function looksLikeFeed(body: string): boolean {
  const start = body.trimStart().slice(0, 300).toLowerCase();
  return start.startsWith("<?xml") || start.startsWith("<rss") || start.startsWith("<feed") || start.startsWith("<rdf");
}

export function looksLikeJson(body: string): boolean {
  const start = body.trimStart()[0];
  return start === "{" || start === "[";
}

/** Next hop must stay on the allowlist. Off-list and insecure redirects are rejected. */
export function resolveAllowedRedirect(currentUrl: string, location: string, allowedHosts: readonly string[]): string {
  let next: URL;
  try {
    next = new URL(location, currentUrl);
  } catch {
    throw new Error("redirect-rejected");
  }
  const href = next.toString();
  if (!isAllowedFetchUrl(href, allowedHosts)) throw new Error(`blocked-redirect:${href}`);
  return href;
}

export function acceptFeedBody(body: string, byteLength: number, kind: FeedBodyKind): string {
  if (byteLength > MAX_FEED_BYTES) {
    if (kind === "json") throw new Error("response-too-large");
    const truncated = truncateToLastEntry(body);
    if (!truncated) throw new Error("response-too-large");
    return truncated;
  }
  if (kind === "json") {
    if (!looksLikeJson(body)) throw new Error("not-json");
    return body;
  }
  if (!looksLikeFeed(body)) throw new Error("not-a-feed");
  return body;
}

export async function fetchAllowlisted(
  url: string,
  allowedHosts: readonly string[],
  request: FeedRequest = {},
  attempt = 0,
): Promise<FeedFetch> {
  if (!isAllowedFetchUrl(url, allowedHosts)) throw new Error(`blocked-url:${url}`);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const headers: Record<string, string> = {
    "user-agent": "shijie-collector/0.1 (public metadata; +https://github.com/WujieGrowth/ai-intel-site)",
  };
  if (request.etag) headers["if-none-match"] = request.etag;
  if (request.lastModified) headers["if-modified-since"] = request.lastModified;
  try {
    const response = await fetch(url, {
      redirect: "manual",
      signal: controller.signal,
      headers,
    });
    if (response.status >= 300 && response.status < 400) {
      if ((request.etag || request.lastModified) && attempt === 0) {
        return fetchAllowlisted(url, allowedHosts, { bodyKind: request.bodyKind }, attempt + 1);
      }
      const location = response.headers.get("location");
      if (!location || attempt >= MAX_REDIRECTS) throw new Error("redirect-rejected");
      const next = resolveAllowedRedirect(url, location, allowedHosts);
      return fetchAllowlisted(next, allowedHosts, request, attempt + 1);
    }
    if (response.status === 304) {
      return {
        status: 304,
        body: "",
        etag: response.headers.get("etag") ?? request.etag ?? null,
        lastModified: response.headers.get("last-modified") ?? request.lastModified ?? null,
      };
    }
    if (!response.ok) throw new Error(`http-${response.status}`);
    const length = Number(response.headers.get("content-length") ?? "0");
    if (length > MAX_FEED_BYTES * 4) throw new Error("response-too-large");
    const received = await readAtMost(response, MAX_FEED_BYTES);
    const body = acceptFeedBody(received.text, received.bytes, request.bodyKind ?? "xml");
    return {
      status: response.status,
      body,
      etag: response.headers.get("etag"),
      lastModified: response.headers.get("last-modified"),
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Read until the cap. The caller decides whether a truncated buffer can be kept. */
async function readAtMost(response: Response, maxBytes: number): Promise<{ text: string; bytes: number }> {
  const reader = response.body?.getReader();
  if (!reader) return { text: "", bytes: 0 };
  const chunks: Uint8Array[] = [];
  let received = 0;
  while (true) {
    const step = await reader.read();
    if (step.done) break;
    received += step.value.byteLength;
    chunks.push(step.value);
    if (received > maxBytes) {
      await reader.cancel();
      break;
    }
  }
  return { text: new TextDecoder().decode(concat(chunks)), bytes: received };
}

export function truncateToLastEntry(body: string): string | null {
  const itemEnd = body.lastIndexOf("</item>");
  const entryEnd = body.lastIndexOf("</entry>");
  const cut = Math.max(itemEnd, entryEnd);
  if (cut < 0) return null;
  const closer = itemEnd >= entryEnd ? "</item>" : "</entry>";
  return body.slice(0, cut + closer.length);
}

function concat(chunks: Uint8Array[]): Uint8Array {
  const size = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}
