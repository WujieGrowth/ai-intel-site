import { describe, expect, it } from "vitest";
import { evidenceDedupKey } from "../../src/collect/canonical";
import { parseDailyPapers } from "../../src/collect/daily-papers";
import { acceptFeedBody, MAX_FEED_BYTES, resolveAllowedRedirect, truncateToLastEntry } from "../../src/collect/fetch";
import { splitFutureItems } from "../../src/collect/future";
import { signalToItem } from "../../src/collect/map";
import { parseAtom, parseFeed, parseRss } from "../../src/collect/parse";
import { dedupAgainst } from "../../src/collect/run";
import { githubChangelogKeep, nvidiaTechnicalKeep, selectSignals } from "../../src/collect/select";
import { parsePublicItem, type PublicItem } from "../../src/contract/index";
import { enabledSources, SOURCE_REGISTRY } from "../../src/data/sources/registry";

const FETCHED_AT = "2026-11-29T00:00:00Z";
const github = source("github-changelog");
const claudeCode = source("claude-code-changelog");
const papers = source("huggingface-daily-papers");
const nvidia = source("nvidia-tech-blog");

describe("second-batch public sources", () => {
  it("schedules the four rechecked feeds and leaves the private bridge and PyTorch off", () => {
    expect(enabledSources().map((item) => item.id)).toEqual([
      "arxiv-cs",
      "nist-it",
      "openai-news",
      "deepmind-blog",
      "huggingface-blog",
      "claude-platform-notes",
      "mistral-news",
      "github-changelog",
      "claude-code-changelog",
      "huggingface-daily-papers",
      "nvidia-tech-blog",
    ]);
    expect(github.allowedHosts).toEqual(["github.blog"]);
    expect(github.maxItems).toBe(10);
    expect(claudeCode.allowedHosts).toEqual(["code.claude.com"]);
    expect(claudeCode.feedUrl).toBe("https://code.claude.com/docs/en/changelog/rss.xml");
    expect(papers.kind).toBe("json");
    expect(papers.feedUrl).toBe("https://huggingface.co/api/daily_papers");
    expect(papers.allowedHosts).toEqual(["huggingface.co"]);
    expect(papers.linkHosts).toEqual(["arxiv.org", "huggingface.co"]);
    expect(nvidia.maxItems).toBe(10);
    expect(nvidia.allowedHosts).toEqual(["developer.nvidia.com"]);
    for (const id of ["scys-private", "github-pytorch-atom"]) {
      const row = SOURCE_REGISTRY.find((item) => item.id === id);
      expect(row?.enabled).toBe(false);
      expect(row?.scheduled).toBe(false);
      expect(row?.feedUrl).toBeNull();
    }
    expect(enabledSources().some((item) => item.feedUrl?.includes("scys") || item.id.includes("pytorch"))).toBe(false);
  });

  it("keeps GitHub changelog rows that are clearly about AI and drops the rest", () => {
    expect(githubChangelogKeep("Email alerts for billing", ["account management"])).toBe(false);
    expect(githubChangelogKeep("Usage reports add a column", ["copilot"])).toBe(true);
    const signals = parseRss(`<rss><channel>
      <item><title>Copilot code review billing update</title><link>https://github.blog/changelog/2026-11-25-copilot-code-review</link><category>copilot</category><description>GITHUB CHANGELOG BODY STAYS OUT</description><pubDate>Wed, 25 Nov 2026 22:18:03 +0000</pubDate></item>
      <item><title>More predictable notifications</title><link>https://github.blog/changelog/2026-11-24-notifications</link><category>community engagement</category><description><![CDATA[<category>copilot</category> This mention of Copilot must not pull the item in. GH BODY STAYS OUT]]></description><pubDate>Tue, 24 Nov 2026 16:40:59 +0000</pubDate></item>
      <item><title>GitHub Models adds a checked model</title><link>https://github.blog/changelog/2026-11-23-models</link><category><![CDATA[models]]></category><pubDate>Mon, 23 Nov 2026 10:29:36 +0000</pubDate></item>
    </channel></rss>`);
    const selected = selectSignals(github, signals);
    expect(selected.map((item) => item.title)).toEqual([
      "Copilot code review billing update",
      "GitHub Models adds a checked model",
    ]);
    expect(selected[0]?.publishedAt).toMatchObject({ time: "22:18", timezone: "Z", certainty: "complete" });
    expect(selected[0]?.publishedAt.raw).toBe("Wed, 25 Nov 2026 22:18:03 +0000");
    const published = selected.map((item) => signalToItem(github, item, FETCHED_AT));
    const packed = JSON.stringify(published);
    expect(packed).not.toContain("GH BODY STAYS OUT");
    expect(packed).not.toContain("must not pull the item in");
    expect(packed).not.toContain("More predictable notifications");
    expect(published[0]?.priority).toBe("P2");
    expect(published[0]?.topics).toEqual(["发布说明"]);
    expect(parsePublicItem(published[0]).ok).toBe(true);
  });

  it("keeps Claude Code release notes on the official host and ignores the note body", () => {
    const current = "https://code.claude.com/docs/en/changelog/rss.xml";
    expect(resolveAllowedRedirect(current, "https://code.claude.com/docs/en/changelog/rss.xml", claudeCode.allowedHosts)).toBe(current);
    expect(() => resolveAllowedRedirect(current, "https://example.com/rss.xml", claudeCode.allowedHosts)).toThrow(/blocked-redirect/);
    expect(() => resolveAllowedRedirect(current, "https://docs.claude.com/changelog/rss.xml", claudeCode.allowedHosts)).toThrow(/blocked-redirect/);
    expect(() => resolveAllowedRedirect(current, "//evil.example/rss.xml", claudeCode.allowedHosts)).toThrow(/blocked-redirect/);
    expect(() => resolveAllowedRedirect(papers.feedUrl!, "https://arxiv.org/abs/2611.10001", papers.allowedHosts)).toThrow(/blocked-redirect/);

    const signals = parseFeed(`<rss><channel>
      <item><title>2.1.332</title><link>https://code.claude.com/docs/en/changelog#2-1-332</link><guid>f7307c50177896cc</guid><pubDate>Wed, 25 Nov 2026 01:37:45 GMT</pubDate><content:encoded>CLAUDE CODE BODY STAYS OUT</content:encoded></item>
      <item><title>2.1.331</title><link>https://code.claude.com/docs/en/changelog#2-1-331</link><pubDate>Mon, 23 Nov 2026 21:40:51 GMT</pubDate></item>
      <item><title>Off host note</title><link>https://www.anthropic.com/news/other</link><pubDate>Mon, 23 Nov 2026 21:40:51 GMT</pubDate></item>
    </channel></rss>`);
    const selected = selectSignals(claudeCode, signals);
    expect(selected.map((item) => item.url)).toEqual([
      "https://code.claude.com/docs/en/changelog#2-1-332",
      "https://code.claude.com/docs/en/changelog#2-1-331",
    ]);
    expect(selected[0]?.publishedAt.time).toBe("01:37");
    expect(selected[0]?.publishedAt.raw).toBe("Wed, 25 Nov 2026 01:37:45 GMT");
    const item = signalToItem(claudeCode, selected[0]!, FETCHED_AT);
    expect(item?.analysis).toContain("不是 Anthropic 的全部新闻");
    expect(item?.facts.join(" ")).toContain("来源未提供");
    expect(JSON.stringify(item)).not.toContain("CLAUDE CODE BODY STAYS OUT");
    expect(item?.priority).toBe("P2");
    expect(parsePublicItem(item).ok).toBe(true);
  });

  it("maps daily papers to title, authors, the arXiv link, and the paper date", () => {
    const body = JSON.stringify([
      {
        publishedAt: "2026-11-20T19:00:00.000Z",
        title: "Older listing",
        summary: "SUM-A MUST STAY OUT",
        paper: {
          id: "2611.10001",
          title: "Older listing paper",
          publishedAt: "2026-11-20T00:00:00.000Z",
          summary: "SUM-A-PAPER MUST STAY OUT",
          ai_summary: "SUM-A-AI MUST STAY OUT",
          projectPage: "https://example.com/project",
          authors: [
            { name: "Ada", hidden: false },
            { name: "Hidden Person", hidden: true },
          ],
        },
      },
      {
        publishedAt: "2026-11-28T19:00:00.000Z",
        title: "Newer listing",
        summary: "SUM-B MUST STAY OUT",
        paper: {
          id: "2611.20002",
          title: "Newer listing paper",
          publishedAt: "2026-11-27T00:00:00.000Z",
          ai_summary: "SUM-B-AI MUST STAY OUT",
          ai_keywords: ["keyword must stay out"],
          authors: [{ name: "Grace" }, ...Array.from({ length: 8 }, (_, index) => ({ name: `Author${index}` }))],
        },
      },
      {
        publishedAt: "2026-11-21T19:00:00.000Z",
        paper: { id: "../evil", title: "Path escape paper title", publishedAt: "2026-11-21T00:00:00.000Z" },
      },
    ]);
    const signals = parseDailyPapers(body);
    expect(signals.map((item) => item.externalId)).toEqual(["2611.20002", "2611.10001"]);
    expect(signals[0]?.url).toBe("https://arxiv.org/abs/2611.20002");
    expect(signals[0]?.publishedAt).toMatchObject({
      raw: "2026-11-27T00:00:00.000Z",
      year: 2026,
      month: 11,
      day: 27,
      time: "00:00",
      timezone: "Z",
      certainty: "complete",
    });
    expect(signals[0]?.authors.slice(0, 2)).toEqual(["Grace", "Author0"]);
    expect(signals[1]?.authors).toEqual(["Ada"]);
    expect(JSON.stringify(signals)).not.toContain("MUST STAY OUT");
    expect(JSON.stringify(signals)).not.toContain("example.com");
    expect(parseDailyPapers(JSON.stringify({ next: "https://evil.example/p=2", papers: [] }))).toEqual([]);
    expect(() => parseDailyPapers("{")).toThrow(/invalid-json/);

    const selected = selectSignals(papers, signals);
    const item = signalToItem(papers, selected[0]!, FETCHED_AT);
    expect(item?.topics).toEqual(["预印本"]);
    expect(item?.priority).toBe("P2");
    expect(item?.sourceUrl).toBe("https://arxiv.org/abs/2611.20002");
    expect(item?.facts[1]).toContain("Grace");
    expect(item?.facts[1]).not.toContain("Author7");
    expect(item?.analysis).toContain("不补写");
    expect(item?.updatedAt).toBe(FETCHED_AT);
    expect(item?.sourcePublishedAt.raw).toBe("2026-11-27T00:00:00.000Z");
    expect(parsePublicItem(item).ok).toBe(true);
  });

  it("drops a daily paper when the same arXiv id is already collected", () => {
    const previous = paperItem("arxiv-cs-2611-20002v1", "https://arxiv.org/abs/2611.20002v1");
    const daily = paperItem("huggingface-daily-papers-abc", "https://arxiv.org/abs/2611.20002");
    const mirrored = paperItem("huggingface-daily-papers-def", "https://huggingface.co/papers/2611.20002");
    const other = paperItem("arxiv-cs-2611-20003v1", "https://arxiv.org/abs/2611.20003v2");
    expect(evidenceDedupKey(previous.sourceUrl)).toBe("arxiv:2611.20002");
    expect(evidenceDedupKey(daily.sourceUrl)).toBe(evidenceDedupKey(previous.sourceUrl));
    expect(evidenceDedupKey(mirrored.sourceUrl)).toBe(evidenceDedupKey(previous.sourceUrl));
    expect(evidenceDedupKey(other.sourceUrl)).toBe("arxiv:2611.20003");
    expect(dedupAgainst([previous], [daily, mirrored]).map((item) => item.id)).toEqual([]);
    expect(dedupAgainst([], [daily, previous, other]).map((item) => item.id)).toEqual([
      "arxiv-cs-2611-20002v1",
      "arxiv-cs-2611-20003v1",
    ]);
  });

  it("keeps recent NVIDIA inference posts and caps the window", () => {
    expect(nvidiaTechnicalKeep("Mesh modeling for design", ["Simulation / Modeling / Design"])).toBe(false);
    expect(nvidiaTechnicalKeep("Kernel notes for this release", ["AI Foundation Models"])).toBe(true);
    expect(nvidiaTechnicalKeep("Liquid cooled halls", ["AI Factories"])).toBe(true);
    const extras = Array.from({ length: 12 }, (_, index) => `<entry>
      <title>Inference note ${index} xx</title>
      <id>https://developer.nvidia.com/blog/?p=${index}</id>
      <link rel="replies" href="https://developer.nvidia.com/blog/inference-note-${index}/feed/"/>
      <link rel="alternate" type="text/html" href="https://developer.nvidia.com/blog/inference-note-${index}/"/>
      <published>2026-11-2${index < 5 ? index : 0}T19:30:00Z</published>
      <updated>2026-11-25T19:55:58Z</updated>
      <category term="AI Inference"/>
      <summary>NVIDIA SUMMARY ${index} MUST STAY OUT</summary>
    </entry>`);
    const xml = `<feed xmlns="http://www.w3.org/2005/Atom">
      <entry>
        <title>New shading for games</title>
        <link rel="alternate" href="https://developer.nvidia.com/blog/game-shading/"/>
        <published>2026-11-24T17:00:00Z</published>
        <category term="Gaming"/>
        <content type="html"><category term="AI Inference"/> GAME BODY STAYS OUT</content>
      </entry>
      <entry>
        <title>Co-design long-context inference</title>
        <id>https://developer.nvidia.com/blog/?p=125793</id>
        <link rel="replies" type="application/atom+xml" href="https://developer.nvidia.com/blog/long-context-inference/feed/"/>
        <link rel="alternate" type="text/html" href="https://developer.nvidia.com/blog/long-context-inference/"/>
        <published>2026-11-25T19:30:00Z</published>
        <updated>2026-11-25T19:55:58Z</updated>
        <author><name>Ada Lovelace</name></author>
        <content type="html">NVIDIA CONTENT MUST STAY OUT</content>
        <category term="AI Inference"/>
      </entry>
      ${extras.join("")}
    </feed>`;
    const parsed = parseAtom(xml);
    const lead = parsed.find((item) => item.title === "Co-design long-context inference");
    expect(lead?.url).toContain("/long-context-inference/");
    expect(lead?.url).not.toContain("/feed/");
    expect(lead?.publishedAt.time).toBe("19:30");
    expect(lead?.authors).toEqual(["Ada Lovelace"]);
    expect(JSON.stringify(parsed)).not.toContain("MUST STAY OUT");
    expect(JSON.stringify(parsed)).not.toContain("GAME BODY");
    const selected = selectSignals(nvidia, parsed);
    expect(selected).toHaveLength(10);
    expect(selected.some((item) => item.title.includes("shading"))).toBe(false);
    expect(selected[0]?.url).toBe("https://developer.nvidia.com/blog/long-context-inference");
    const item = signalToItem(nvidia, selected[0]!, FETCHED_AT);
    expect(item?.topics).toEqual(["模型"]);
    expect(item?.sourceUrl).toBe("https://developer.nvidia.com/blog/long-context-inference");
    expect(item?.facts.join(" ")).toContain("Ada Lovelace");
    expect(item?.priority).toBe("P2");
    expect(JSON.stringify(item)).not.toContain("MUST STAY OUT");
    expect(parsePublicItem(item).ok).toBe(true);
    expect(parseFeed(xml).some((item) => item.title === "Co-design long-context inference")).toBe(true);
  });

  it("quarantines a future source date without rewriting it to the fetch time", () => {
    const [signal] = parseAtom(`<feed><entry>
      <title>Future inference note</title>
      <link rel="alternate" href="https://developer.nvidia.com/blog/future-inference-note/"/>
      <published>2027-02-24T00:00:00Z</published>
      <category term="AI Inference"/>
    </entry></feed>`);
    const item = signal ? signalToItem(nvidia, signal, FETCHED_AT) : null;
    expect(item?.sourcePublishedAt.raw).toBe("2027-02-24T00:00:00Z");
    expect(item?.updatedAt).toBe(FETCHED_AT);
    const split = splitFutureItems(item ? [item] : [], Date.parse(FETCHED_AT));
    expect(split.keep).toEqual([]);
    expect(split.quarantined[0]?.raw).toBe("2027-02-24T00:00:00Z");
  });

  it("rejects an oversized JSON body and truncates an oversized XML feed", () => {
    expect(MAX_FEED_BYTES).toBeLessThanOrEqual(800_000);
    const partial = `<rss><channel><item><title>Kept title</title></item><item><title>Cut off`;
    expect(truncateToLastEntry(partial)).toBe("<rss><channel><item><title>Kept title</title></item>");
    expect(acceptFeedBody(partial, MAX_FEED_BYTES + 1, "xml")).toBe("<rss><channel><item><title>Kept title</title></item>");
    expect(() => acceptFeedBody(`[{"id":"2611.10001"}]`, MAX_FEED_BYTES + 1, "json")).toThrow(/response-too-large/);
    expect(acceptFeedBody(`[{"ok":true}]`, 13, "json")).toBe(`[{"ok":true}]`);
    expect(() => acceptFeedBody("<html></html>", 13, "json")).toThrow(/not-json/);
  });
});

function source(id: string) {
  const found = SOURCE_REGISTRY.find((entry) => entry.id === id);
  if (!found) throw new Error(`missing ${id}`);
  return found;
}

function paperItem(id: string, sourceUrl: string): PublicItem {
  return {
    id,
    title: `Title for ${id}`,
    topics: ["预印本"],
    priority: "P2",
    facts: ["标题：示例"],
    inferences: ["不能判断买方。"],
    analysis: "只保留标题和链接。",
    sourceName: "Example",
    sourceUrl,
    sourcePublishedAt: {
      raw: "2026-11-27T00:00:00.000Z",
      year: 2026,
      month: 11,
      day: 27,
      time: "00:00",
      timezone: "Z",
      certainty: "complete",
    },
    updatedAt: FETCHED_AT,
    coverage: { completeness: "partial", examinedCount: 1, completeCount: 1, warnings: ["只核过一条。"] },
    status: "published",
    demo: false,
    publication: { confirmed: true, note: "测试条目" },
  };
}
