import { existsSync } from "node:fs";
import path from "node:path";
import type { APIRoute } from "astro";
import { absoluteItemUrl, escapeXml } from "../contract/rss";
import { visibleOnSite } from "../contract/schema";
import type { PublicItem } from "../contract/types";
import { getPublishedItems } from "../data/public";
import { publicPageUrl } from "../lib/public-url";
import { resolveFeedTarget } from "./rss.xml";

const ABOUT_CANDIDATES = [
  "src/pages/about.astro",
  "src/pages/about/index.astro",
  "src/pages/about.md",
  "src/pages/about/index.md",
];

/** True when this branch already has a public about page. */
export function aboutPagePresent(root = process.cwd()): boolean {
  return ABOUT_CANDIDATES.some((file) => existsSync(path.join(root, file)));
}

/**
 * Sitemap of public pages only: home, archive, item pages, and about when that page exists.
 * Locations are absolute. No priority, change frequency, or page text.
 */
export function renderSitemap(input: {
  siteOrigin: string;
  basePath: string;
  items: readonly PublicItem[];
  includeAbout: boolean;
}): string {
  const locs = [
    publicPageUrl(input.siteOrigin, input.basePath),
    publicPageUrl(input.siteOrigin, input.basePath, "archive/"),
  ];
  if (input.includeAbout) locs.push(publicPageUrl(input.siteOrigin, input.basePath, "about/"));
  for (const item of input.items) {
    if (!visibleOnSite(item)) continue;
    locs.push(absoluteItemUrl(input.siteOrigin, input.basePath, item.id));
  }
  const body = locs.map((loc) => `<url><loc>${escapeXml(loc)}</loc></url>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</urlset>`;
}

export const prerender = true;

export const GET: APIRoute = () => {
  const target = resolveFeedTarget(import.meta.env.SITE, import.meta.env.BASE_URL);
  const xml = renderSitemap({
    siteOrigin: target.siteOrigin,
    basePath: target.basePath,
    items: getPublishedItems(),
    includeAbout: aboutPagePresent(),
  });
  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
    },
  });
};
