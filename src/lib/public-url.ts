import { siteBaseUrl } from "../contract/rss";

/** Join the public origin and base with a page path. An empty path is the home URL. */
export function publicPageUrl(siteOrigin: string, basePath: string, pagePath = ""): string {
  const root = siteBaseUrl(siteOrigin, basePath);
  const suffix = pagePath.replace(/^\/+/, "");
  return suffix ? `${root}${suffix}` : root;
}

/**
 * Absolute canonical URL for a rendered pathname.
 * Directory pages keep a trailing slash. `pathname` may already include `basePath`.
 */
export function canonicalFromPathname(siteOrigin: string, basePath: string, pathname: string): string {
  const origin = siteOrigin.replace(/\/+$/, "");
  const base = basePath === "/" ? "/" : `/${basePath.replace(/^\/+|\/+$/g, "")}/`;
  let path = pathname.startsWith("/") ? pathname : `/${pathname}`;
  if (base !== "/" && path !== base.slice(0, -1) && !path.startsWith(base)) {
    path = `${base}${path.replace(/^\/+/, "")}`;
  }
  const last = path.slice(path.lastIndexOf("/") + 1);
  const looksLikeFile = last.includes(".");
  const normalized = path.endsWith("/") || looksLikeFile ? path : `${path}/`;
  return `${origin}${normalized}`;
}

/** Official https item link. Anything else is omitted instead of rewritten. */
export function httpsUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!/^https:\/\/[^\s]+$/.test(trimmed)) return undefined;
  return trimmed;
}
