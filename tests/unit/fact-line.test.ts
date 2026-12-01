import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { MODEST_FEED_FACT, feedFactSentence, rssFactDescription } from "../../src/components/feed/fact-line";
import type { PublicItem, SourcePublishedAt } from "../../src/contract/types";
import { getPublishedItems } from "../../src/data/public";
import { PAGES_BASE_PATH, PAGES_SITE_ORIGIN, renderRssFeed } from "../../src/pages/rss.xml";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

function published(id: string): PublicItem {
  const item = getPublishedItems().find((entry) => entry.id === id);
  if (!item) throw new Error(`missing ${id}`);
  return item;
}

describe("feed fact sentence", () => {
  it("uses the first written fact and leaves later sentences unread", () => {
    const post = published("origin-1e3d97e0e7cfaeb9");
    expect(feedFactSentence(post)).toBe(post.facts[0]);
    expect(feedFactSentence(post)).not.toContain("未经独立账目核实");
    expect(feedFactSentence(post)).not.toContain("生财");

    const prizes = published("origin-dfc91019372e0a63");
    expect(feedFactSentence(prizes)).toBe(prizes.facts[0]);
    expect(feedFactSentence(prizes)).not.toContain("45,000");
    expect(feedFactSentence(prizes)).not.toContain("7,500");

    const google = published("origin-be0aed2f51056a6d");
    expect(feedFactSentence(google)).toBe("Google 官方博客介绍 Gemini 4 Neon，面向软件工程、知识工作与科学流程。");
    expect(feedFactSentence(google)).not.toContain("不摘录数字");
  });

  it("keeps only the first sentence of a written fact", () => {
    const item = sample({
      facts: ["第一句已经核实。第二句不进列表。", "另一条也不进。"],
    });
    expect(feedFactSentence(item)).toBe("第一句已经核实。");
  });

  it("writes an author line from metadata and does not restate the title", () => {
    const item = getPublishedItems().find(
      (entry) =>
        (entry.id.startsWith("arxiv-cs-") || entry.id.startsWith("huggingface-daily-papers-")) &&
        entry.facts.some((fact) => /^作者[:：]/.test(fact) && !fact.includes("来源未提供")),
    );
    if (!item) throw new Error("missing preprint");
    const authors = item.facts.find((fact) => /^作者[:：]/.test(fact))?.replace(/^作者[:：]\s*/, "");
    expect(feedFactSentence(item)).toBe(`公开记录中的作者为 ${authors}。`);
    expect(feedFactSentence(item)).not.toContain(item.title);
    expect(feedFactSentence(item)).not.toMatch(/收入|买方|付款|美元/);
    expect(feedFactSentence(item)).not.toMatch(/\d{4}年|\d{2}:\d{2}/);
  });

  it("names a Claude anchor and a community URL id without translating them", () => {
    const note = published("claude-platform-notes-001b0c96563ccb2e");
    expect(feedFactSentence(note)).toBe("官方链接的锚点是 analytics-api-new-projects-experience。");
    expect(feedFactSentence(note)).not.toContain(note.title);
    expect(feedFactSentence(note)).not.toContain("新增");

    const community = published("huggingface-blog-0077e07924e43bf7");
    expect(feedFactSentence(community)).toBe("网址中的作者标识是 ibm-research。");
    expect(community.sourceName).toBe("Hugging Face 社区");

    const capitalOrg = published("huggingface-blog-6852b0c2f6764cdd");
    expect(feedFactSentence(capitalOrg)).toBe("网址中的作者标识是 Arm。");
    expect(capitalOrg.sourceName).toBe("Hugging Face 社区");

    const officialOrg = published("huggingface-blog-10d2162787d225eb");
    expect(officialOrg.sourceUrl).toContain("/blog/huggingface/");
    expect(feedFactSentence(officialOrg)).toBeNull();
  });

  it("stays quiet when metadata has no written fact, authors, anchor, or URL id", () => {
    for (const id of ["nist-it-https-www-nist-gov-node-1921871", "deepmind-blog-0e9fb0eb84f13acf", "huggingface-blog-819f2bb8e324e5e7"]) {
      const item = published(id);
      expect(feedFactSentence(item)).toBeNull();
      expect(rssFactDescription(item)).toBe(MODEST_FEED_FACT);
      expect(rssFactDescription(item)).not.toContain(item.title);
    }
  });

  it("does not invent a year, a buyer, or a priority from a thin record", () => {
    const undated = sample({
      title: "A revenue claim that is not in the metadata",
      priority: "P0",
      facts: ["标题：A revenue claim that is not in the metadata", "作者：来源未提供", "来源页：https://example.com/post"],
      sourceName: "OpenAI",
      sourceUrl: "https://openai.com/index/post",
      sourcePublishedAt: {
        raw: null,
        year: null,
        month: null,
        day: null,
        time: null,
        timezone: null,
        certainty: "unknown",
      },
    });
    expect(feedFactSentence(undated)).toBeNull();
    expect(rssFactDescription(undated)).toBe(MODEST_FEED_FACT);
    expect(rssFactDescription(undated)).not.toMatch(/收入|买方|付款|P0|20\d{2}/);

    const authorsOnly = sample({
      facts: ["标题：Some preprint", "作者：Ada"],
      sourceUrl: "https://arxiv.org/abs/2611.00001v1",
      sourcePublishedAt: {
        raw: "3月2日",
        year: null,
        month: 3,
        day: 2,
        time: null,
        timezone: null,
        certainty: "year-missing",
      },
    });
    expect(feedFactSentence(authorsOnly)).toBe("公开记录中的作者为 Ada。");
    expect(feedFactSentence(authorsOnly)).not.toMatch(/\d{4}/);
  });

  it("skips disclaimers, membership lines, and bare links, then uses the arXiv id", () => {
    const item = sample({
      title: "Paper without authors",
      facts: [
        "仅凭这条元数据，不能判断买方、付款、交付或可复现性。",
        "这是会员摘要，不能公开。",
        "见 https://arxiv.org/abs/2611.00002v1",
        "标题：Paper without authors",
        "作者：来源未提供",
      ],
      sourceUrl: "https://arxiv.org/abs/2611.00002v1",
    });
    expect(feedFactSentence(item)).toBe("arXiv 编号为 2611.00002v1。");
    expect(feedFactSentence(item)).not.toContain("会员");
    expect(feedFactSentence(item)).not.toContain("http");
  });

  it("follows the same rules for every published item", () => {
    const items = getPublishedItems();
    expect(items.length).toBeGreaterThan(10);
    for (const item of items) {
      const before = JSON.stringify(item);
      const sentence = feedFactSentence(item);
      const rss = rssFactDescription(item);
      expect(JSON.stringify(item)).toBe(before);
      expect(rss).not.toMatch(/https?:\/\//);
      expect(rss).not.toMatch(/会员|生财/);
      expect(rss).not.toContain("仅凭这条元数据");
      expect(rss).not.toMatch(/P0|P1|优先级/);
      if (item.id.startsWith("origin-")) {
        expect(sentence).toBe(item.facts[0]);
        expect(rss).toBe(sentence);
        expect(sentence).not.toBe(item.facts[1]);
      } else if (sentence) {
        expect(rss).toBe(sentence);
        expect(sentence.endsWith("。")).toBe(true);
        expect(sentence.includes(item.title)).toBe(false);
        expect(sentence).not.toMatch(/收入|买方|付款|美元|\d{4}年|\d{2}:\d{2}/);
      } else {
        expect(rss).toBe(MODEST_FEED_FACT);
      }
    }
  });

  it("puts that sentence in RSS and leaves the rule blurb out", () => {
    const items = getPublishedItems();
    const xml = renderRssFeed({
      title: "示界",
      description: "公开来源",
      siteOrigin: PAGES_SITE_ORIGIN,
      basePath: PAGES_BASE_PATH,
      items,
    });
    expect(xml).not.toContain("生财");
    expect(xml).not.toContain("会员");
    expect(xml).not.toContain("规则说明");
    const origin = published("origin-7e05f18a131f6778");
    expect(xml).toContain("Anthropic 官方 X 账号发布了一条公开帖。");
    expect(itemBlock(xml, origin.id)).not.toContain("没有观看视频");
    const thin = published("deepmind-blog-0e9fb0eb84f13acf");
    const thinDescription = descriptionOf(xml, thin.id);
    expect(thinDescription).toContain(MODEST_FEED_FACT);
    expect(thinDescription).not.toContain(thin.title);
  });
});

describe("fact line markup", () => {
  it("renders one plain line on the list and archive without changing search fields", () => {
    const list = readFileSync(join(root, "src/components/feed/ItemList.astro"), "utf8");
    const archive = readFileSync(join(root, "src/pages/archive/index.astro"), "utf8");
    const css = readFileSync(join(root, "src/components/feed/feed.css"), "utf8");
    expect(list).toContain("feedFactSentence");
    expect(list).toContain('class="item-fact"');
    expect(list).toContain("data-title={title}");
    expect(list).toContain("data-facts={JSON.stringify(item.facts)}");
    expect(list).not.toContain("set:html");
    expect(archive).toContain("feedFactSentence");
    expect(archive).toContain('class="archive-fact"');
    expect(archive).not.toContain("set:html");
    const factCss = css.slice(css.indexOf(".item-fact"), css.indexOf(".item-topics"));
    expect(factCss).toContain("color: var(--ink-soft)");
    expect(factCss).not.toMatch(/background|border|box-shadow|border-radius/);
  });

  it("does not fetch article bodies", () => {
    const source = readFileSync(join(root, "src/components/feed/fact-line.ts"), "utf8");
    expect(source).not.toContain("fetch(");
    expect(source).not.toMatch(/item\.(?:analysis|priority|sourcePublishedAt)/);
  });
});

function descriptionOf(xml: string, id: string): string {
  const match = /<description>([^<]*)<\/description>/.exec(itemBlock(xml, id));
  return match?.[1] ?? "";
}

function itemBlock(xml: string, id: string): string {
  const block = xml.split("<item>").find((part) => part.includes(`/items/${id}/`));
  if (!block) throw new Error(`missing item ${id}`);
  return block;
}

function sample(patch: Partial<PublicItem> = {}): PublicItem {
  const sourcePublishedAt: SourcePublishedAt = patch.sourcePublishedAt ?? {
    raw: "2026-11-19T18:54:19Z",
    year: 2026,
    month: 11,
    day: 19,
    time: "18:54",
    timezone: "Z",
    certainty: "complete",
  };
  return {
    id: "arxiv-cs-sample",
    title: "Sample title that must stay out of the sentence",
    topics: ["预印本"],
    priority: "P2",
    facts: ["标题：Sample title that must stay out of the sentence"],
    inferences: ["仅凭这条元数据，不能判断买方、付款、交付或可复现性。"],
    analysis: "规则说明：不要把这段写进事实句。",
    sourceName: "arXiv",
    sourceUrl: "https://arxiv.org/abs/2611.00001v1",
    sourcePublishedAt,
    updatedAt: "2026-11-22T00:00:00Z",
    coverage: {
      completeness: "partial",
      examinedCount: 1,
      completeCount: 1,
      warnings: ["只核过这一条来源记录，没有对照其他来源。"],
    },
    status: "published",
    demo: false,
    publication: { confirmed: true, note: "允许名单" },
    ...patch,
  };
}
