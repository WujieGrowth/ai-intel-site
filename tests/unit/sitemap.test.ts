import { describe, expect, it } from "vitest";
import type { PublicItem, SourcePublishedAt } from "../../src/contract/types";
import { canonicalFromPathname, publicPageUrl } from "../../src/lib/public-url";
import { getPublishedItems } from "../../src/data/public";
import { PAGES_BASE_PATH, PAGES_SITE_ORIGIN, resolveFeedTarget } from "../../src/pages/rss.xml";
import { aboutPagePresent, backIssuesPagePresent, renderSitemap } from "../../src/pages/sitemap.xml";

describe("sitemap", () => {
  it("lists home, archive, and item pages on the public base", () => {
    const target = resolveFeedTarget("https://example.com", "/ai-intel-site/");
    expect(target).toEqual({ siteOrigin: PAGES_SITE_ORIGIN, basePath: PAGES_BASE_PATH });
    const published = getPublishedItems();
    const xml = renderSitemap({
      siteOrigin: target.siteOrigin,
      basePath: target.basePath,
      items: [
        ...published,
        sample({ id: "hidden-demo-row", demo: true }),
        sample({ id: "hidden-retracted-row", status: "retracted" }),
        sample({ id: "hidden-unconfirmed-row", publication: { confirmed: false, note: "尚未允许" } }),
      ],
      includeAbout: false,
    });

    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1] ?? "");
    expect(locs).toEqual([
      "https://wujiegrowth.github.io/ai-intel-site/",
      "https://wujiegrowth.github.io/ai-intel-site/archive/",
      ...published.map((item) => `https://wujiegrowth.github.io/ai-intel-site/items/${item.id}/`),
    ]);
    for (const loc of locs) {
      expect(loc.startsWith("https://wujiegrowth.github.io/ai-intel-site/")).toBe(true);
      expect(loc).toContain("/ai-intel-site/");
    }
    expect(xml).not.toContain("example.com");
    expect(xml).not.toContain("/about/");
    expect(xml).not.toContain("<priority>");
    expect(xml).not.toContain("<changefreq>");
    expect(xml).not.toContain("<lastmod>");
    expect(xml).not.toContain("hidden-demo-row");
    expect(xml).not.toContain("hidden-retracted-row");
    expect(xml).not.toContain("hidden-unconfirmed-row");
    expect(xml).not.toContain(published[0]?.title ?? "");
    expect(xml).not.toContain(published[0]?.analysis ?? "");
    expect(aboutPagePresent()).toBe(true);
  });

  it("adds about only when that page is part of the site", () => {
    const xml = renderSitemap({
      siteOrigin: PAGES_SITE_ORIGIN,
      basePath: PAGES_BASE_PATH,
      items: [],
      includeAbout: true,
    });
    expect(xml).toContain("<loc>https://wujiegrowth.github.io/ai-intel-site/about/</loc>");
    expect(xml).not.toContain("/back-issues/");
  });

  it("adds the back-issue index as a URL only, same rules as about", () => {
    const xml = renderSitemap({
      siteOrigin: PAGES_SITE_ORIGIN,
      basePath: PAGES_BASE_PATH,
      items: [sample({ title: "不应出现在站点地图里的标题" })],
      includeAbout: true,
      includeBackIssues: true,
    });
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1] ?? "");
    expect(locs).toEqual([
      "https://wujiegrowth.github.io/ai-intel-site/",
      "https://wujiegrowth.github.io/ai-intel-site/archive/",
      "https://wujiegrowth.github.io/ai-intel-site/about/",
      "https://wujiegrowth.github.io/ai-intel-site/back-issues/",
      "https://wujiegrowth.github.io/ai-intel-site/items/arxiv-cs-sample/",
    ]);
    expect(xml).not.toContain("<priority>");
    expect(xml).not.toContain("<changefreq>");
    expect(xml).not.toContain("<lastmod>");
    expect(xml).not.toContain("不应出现在站点地图里的标题");
    expect(backIssuesPagePresent()).toBe(true);
  });

  it("escapes a hostile item id inside the public base", () => {
    const xml = renderSitemap({
      siteOrigin: PAGES_SITE_ORIGIN,
      basePath: PAGES_BASE_PATH,
      items: [sample({ id: `quoted"&<id>` })],
      includeAbout: false,
    });
    expect(xml).toContain("https://wujiegrowth.github.io/ai-intel-site/items/quoted&quot;&amp;&lt;id&gt;/");
    expect(xml).not.toContain(`quoted"&<id>`);
  });

  it("keeps the pages base on canonical URLs", () => {
    expect(publicPageUrl(PAGES_SITE_ORIGIN, PAGES_BASE_PATH)).toBe(
      "https://wujiegrowth.github.io/ai-intel-site/",
    );
    expect(canonicalFromPathname(PAGES_SITE_ORIGIN, PAGES_BASE_PATH, "/archive/")).toBe(
      "https://wujiegrowth.github.io/ai-intel-site/archive/",
    );
    expect(canonicalFromPathname(PAGES_SITE_ORIGIN, PAGES_BASE_PATH, "/ai-intel-site/items/arxiv-cs-1/")).toBe(
      "https://wujiegrowth.github.io/ai-intel-site/items/arxiv-cs-1/",
    );
    expect(canonicalFromPathname(PAGES_SITE_ORIGIN, PAGES_BASE_PATH, "/ai-intel-site")).toBe(
      "https://wujiegrowth.github.io/ai-intel-site/",
    );
  });
});

function sample(patch: Partial<PublicItem> = {}): PublicItem {
  const sourcePublishedAt: SourcePublishedAt = {
    raw: null,
    year: null,
    month: null,
    day: null,
    time: null,
    timezone: null,
    certainty: "unknown",
  };
  return {
    id: "arxiv-cs-sample",
    title: "公开预印本",
    topics: ["预印本"],
    priority: "P2",
    facts: ["标题：安全"],
    inferences: ["不能判断买方。"],
    analysis: "规则说明",
    sourceName: "arXiv",
    sourceUrl: "https://arxiv.org/abs/1",
    sourcePublishedAt,
    updatedAt: "2026-11-22T00:00:00Z",
    coverage: {
      completeness: "partial",
      examinedCount: 1,
      completeCount: 1,
      warnings: ["只核过一条。"],
    },
    status: "published",
    demo: false,
    publication: { confirmed: true, note: "允许名单" },
    ...patch,
  };
}
