import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { displayTitle as cardTitle } from "../../src/components/feed/source-display";
import { merge } from "../../src/collect/run";
import { huggingfacePost } from "../../src/collect/select";
import { parsePublicItem } from "../../src/contract/schema";
import { matchesQuery } from "../../src/contract/search";
import type { PublicItem } from "../../src/contract/types";
import { parseHistoryLedger } from "../../src/data/history-ledger";
import { getItemById, getPublishedItems } from "../../src/data/public";
import { SOURCE_REGISTRY } from "../../src/data/sources/registry";
import { displayTitle as mathTitle } from "../../src/lib/display-title";
import {
  containsHan,
  displayTitleOverlay,
  isOfficialNewsItem,
  resolveWrittenDisplayTitle,
  stampOfficialDisplayTitles,
} from "../../src/lib/official-display-title";
import { itemTitleForDisplay, releaseNoteSectionTitle } from "../../src/lib/release-note-title";
import { displayTitle as archiveTitle, searchableCardTitle } from "../../src/pages/archive/_present";
import { PAGES_BASE_PATH, PAGES_SITE_ORIGIN, renderRssFeed } from "../../src/pages/rss.xml";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const HAN = /[\u4e00-\u9fff]/;

/**
 * Verified-origin rows are written in Chinese, including ones whose evidence URL
 * is also an official collected path. Collected official rows keep a Latin source title.
 */
function isVerifiedOrigin(item: { id: string }): boolean {
  return item.id.startsWith("origin-");
}

/** Window mappings already shipped. New 过刊 keys must not replace these. */
const WINDOW_DISPLAY_TITLES: Record<string, string> = {
  "claude-code-changelog-2ddc0711477ff332": "Claude Code 版本 2.1.331",
  "claude-code-changelog-72d48ca358d42e0a": "Claude Code 版本 2.1.327",
  "claude-code-changelog-7be6271e8ab7df99": "Claude Code 版本 2.1.326",
  "claude-code-changelog-7fbe543db8666748": "Claude Code 版本 2.1.329",
  "claude-code-changelog-80027eeae37ad5f1": "Claude Code 版本 2.1.333",
  "claude-code-changelog-90fc0804bb910bf4": "Claude Code 版本 2.1.323",
  "claude-code-changelog-92904e77c21f917b": "Claude Code 版本 2.1.332",
  "claude-code-changelog-bb6af5c51b6716dc": "Claude Code 版本 2.1.328",
  "claude-code-changelog-d97e2c2d33b2c5fa": "Claude Code 版本 2.1.325",
  "claude-code-changelog-e5334619574cec12": "Claude Code 版本 2.1.330",
  "claude-platform-notes-001b0c96563ccb2e": "Analytics API 新项目体验",
  "claude-platform-notes-158906c988cc4f48": "Analytics API 项目消息计数",
  "claude-platform-notes-1f2e2ab9518bf59b": "Analytics API 网页搜索计数",
  "claude-platform-notes-67777179d913b4de": "移除 Claude Opus 4.8 的快速模式",
  "claude-platform-notes-79d083b08ba4f892": "企业前沿防护措施",
  "claude-platform-notes-bba8bcaba0db0761": "Claude Opus 4.5 弃用",
  "claude-platform-notes-c2c406f1ba135460": "Compliance API 新项目体验",
  "claude-platform-notes-d630639f870089f4": "Claude Sonnet 4.5 退役",
  "claude-platform-notes-e04a244a67f6c414": "Analytics API 连接器登录计数",
  "claude-platform-notes-ec5d17dea0efd7a7": "存储 webhook 事件",
  "deepmind-blog-0e9fb0eb84f13acf": "推出 AlphaProof Code：在深度验证复杂软件上的突破",
  "deepmind-blog-1972a6107d7cc016": "开放我们 AI 天气模型背后的数据集",
  "deepmind-blog-55cb0588b3e8436e": "Gemini 4 Carbon 现已可用",
  "deepmind-blog-5b69826eead48a96": "推出 Gemini 4 Hydrogen",
  "deepmind-blog-616293296550946f": "从谱图到结构：用面向 Google Antigravity 的 Mass Spec Skills 识别分子",
  "deepmind-blog-6b6709b612e5913e": "Gemini Robotics 2.5 加快现实世界中的通用灵巧操作",
  "deepmind-blog-895b540db6a8889e": "用智能体与形式化验证寻找更快的量子算法",
  "deepmind-blog-ba0fcf4e325b4115": "AlphaGenome 2：解读细胞如何读取 DNA，以便更好地理解疾病",
  "deepmind-blog-ca9ca0837de1673f": "Genie 4 现已可用",
  "deepmind-blog-fd9bebbff7e69286": "推出 Gemini 4 Neon",
  "github-changelog-69c0601d70f93f1e": "Copilot 代码审查的计费将默认归组织",
  "github-changelog-99f1203c621dbf07": "GitHub Copilot for JetBrains 中的自动化及其他内容",
  "github-changelog-ca05aa11881f9341": "Claude Opus 4.8（快速）于 2026 年 11 月 30 日弃用",
  "huggingface-blog-10d2162787d225eb": "Hugging Face 开源现状：2026 年秋季",
  "mistral-news-2947b34346514aae": "Cloudera 与 Mistral 合作，把专用的主权智能带入企业数据",
  "mistral-news-370d8453b070a7bf": "推出 Timestral",
  "mistral-news-47bb3376ffa7931e": "推出 Mistral Multimodal Embed",
  "mistral-news-4c6292fc5ecba5f2": "Voxtral 3",
  "mistral-news-5a25565ab71a8d06": "Le Chonk：为编程者而做，受防御方信赖",
  "mistral-news-5bd02a39074589ea": "Le Chonk 带来头脑，Studio 将其投入工作",
  "mistral-news-6f131bbed5e7925d": "推出 Mistral Large 4",
  "mistral-news-70a5d3bd151a6231": "Mistral 与 Mozilla 正把开放、私密且多语言的 AI 带入网页浏览器",
  "mistral-news-856c26ca4c2d04bc": "Mistral 与 NVIDIA 推进工程领域的 AI",
  "mistral-news-ee4dc087c2001832": "你好，德国！",
  "nist-it-https-www-nist-gov-node-1921871": "关于《软件与智能体 AI 身份概念文件》的意见",
};

/** Collected preprint in the current window, when the live set still has one. */
function livePreprint(): PublicItem | undefined {
  return getPublishedItems().find(
    (item) => item.id.startsWith("arxiv-cs-") || item.id.startsWith("huggingface-daily-papers-"),
  );
}

function published(id: string): PublicItem {
  const item = getItemById(id);
  if (!item) throw new Error(`missing ${id}`);
  return item;
}

/**
 * Official org post with a Chinese overlay, a two-segment blog, or a community post.
 * A role missing from the current window is omitted instead of failing the file.
 */
function liveHuggingFace(role: "org" | "flat" | "community"): PublicItem | undefined {
  return getPublishedItems().find((row) => {
    const post = huggingfacePost(row.sourceUrl);
    if (!post) return false;
    if (role === "community") return post.kind === "community";
    if (role === "org") return isOfficialNewsItem(row) && containsHan(displayTitleOverlay[row.id] ?? "");
    return post.kind === "official" && !isOfficialNewsItem(row);
  });
}

describe("official Chinese display titles", () => {
  it("shows a written Chinese title for official Hugging Face posts and leaves community posts in the source language", () => {
    const official = liveHuggingFace("org");
    const community = liveHuggingFace("community");
    const flat = liveHuggingFace("flat");
    expect(official).toBeTruthy();
    expect(community).toBeTruthy();
    if (!official || !community) return;
    const written = displayTitleOverlay[official.id];

    expect(official.sourceUrl).toContain("/blog/huggingface/");
    expect(isOfficialNewsItem(official)).toBe(true);
    expect(official.facts[0]).toBe(`标题：${official.title}`);
    expect(written && containsHan(written)).toBe(true);
    expect(itemTitleForDisplay(official)).toBe(written);
    expect(itemTitleForDisplay(official)).not.toBe(official.title);

    expect(huggingfacePost(community.sourceUrl)?.kind).toBe("community");
    expect(isOfficialNewsItem(community)).toBe(false);
    expect(displayTitleOverlay[community.id]).toBeUndefined();
    expect(itemTitleForDisplay(community)).toBe(community.title);
    expect(resolveWrittenDisplayTitle(community, { [community.id]: "不该自动改写的中文标题" })).toBeNull();

    if (!flat) return;
    expect(huggingfacePost(flat.sourceUrl)?.kind).toBe("official");
    expect(flat.sourceName).toBe("Hugging Face");
    expect(isOfficialNewsItem(flat)).toBe(false);
    expect(itemTitleForDisplay(flat)).toBe(flat.title);
    expect(resolveWrittenDisplayTitle(flat, { [flat.id]: "不该自动改写的中文标题" })).toBeNull();
  });

  it("keeps arXiv, daily papers, and already-Chinese origin titles, unless a title is written on the record", () => {
    const papers = getPublishedItems().filter(
      (item) => item.id.startsWith("arxiv-cs-") || item.id.startsWith("huggingface-daily-papers-"),
    );
    for (const item of papers) {
      expect(isOfficialNewsItem(item)).toBe(false);
      expect(item.titleZh).toBeUndefined();
      expect(itemTitleForDisplay(item)).toBe(item.title);
      expect(resolveWrittenDisplayTitle(item, { [item.id]: "不该自动改写的中文标题" })).toBeNull();
    }

    const preprint = papers[0];
    if (preprint) {
      expect(itemTitleForDisplay({ ...preprint, titleZh: "已写好的中文预印本题" })).toBe("已写好的中文预印本题");
      expect(preprint.title).toBe(papers[0]?.title);
    }

    const origins = getPublishedItems().filter((item) => item.id.startsWith("origin-"));
    expect(origins.length).toBeGreaterThan(0);
    for (const item of origins) {
      expect(containsHan(item.title)).toBe(true);
      expect(itemTitleForDisplay(item)).toBe(item.title);
      expect(itemTitleForDisplay({ ...item, titleZh: "另一套中文标题" })).toBe(item.title);
    }
  });

  it("writes a Chinese display title for every current official item and keeps the source title", () => {
    const official = getPublishedItems().filter((item) => isOfficialNewsItem(item));
    expect(official.length).toBeGreaterThan(0);
    expect(Object.keys(WINDOW_DISPLAY_TITLES)).toHaveLength(45);
    expect(Object.keys(displayTitleOverlay).length).toBeGreaterThan(Object.keys(WINDOW_DISPLAY_TITLES).length);
    const shown = new Set<string>();
    for (const [id, title] of Object.entries(WINDOW_DISPLAY_TITLES)) {
      expect(displayTitleOverlay[id], id).toBe(title);
    }
    for (const item of official) {
      const display = itemTitleForDisplay(item);
      const pinned = WINDOW_DISPLAY_TITLES[item.id];
      if (pinned) expect(pinned, item.id).toBe(display);
      const mapped = displayTitleOverlay[item.id];
      if (mapped) {
        expect(mapped, item.id).toBe(display);
        expect(item.titleZh, item.id).toBe(display);
      } else if (item.titleZh) {
        expect(item.titleZh, item.id).toBe(display);
      } else {
        expect(display, item.id).toBe(releaseNoteSectionTitle(item) ?? item.title);
      }
      if (!isVerifiedOrigin(item)) {
        expect(HAN.test(item.title), item.id).toBe(false);
        expect(item.facts[0]).toBe(`标题：${item.title}`);
      }
      expect(
        display === item.title || HAN.test(display) || display === releaseNoteSectionTitle(item),
        item.id,
      ).toBe(true);
      expect(display).not.toMatch(/^Claude Platform release notes/);
      expect(shown.has(display), display).toBe(false);
      shown.add(display);
    }
    for (const item of getPublishedItems()) {
      if (isOfficialNewsItem(item)) continue;
      expect(displayTitleOverlay[item.id]).toBeUndefined();
      expect(item.titleZh).toBeUndefined();
      expect(itemTitleForDisplay(item)).toBe(item.title);
    }
    const values = Object.values(displayTitleOverlay);
    expect(new Set(values).size).toBe(values.length);
  });

  it("keeps written Chinese titles for official history rows that have left the window", () => {
    const ledger = parseHistoryLedger(JSON.parse(readFileSync(join(root, "src/data/published/history.json"), "utf8")));
    const items = JSON.parse(readFileSync(join(root, "src/data/published/items.json"), "utf8")) as Array<{ id: string }>;
    const live = new Set(getPublishedItems().map((item) => item.id));
    const outside = ledger.entries.filter((entry) => isOfficialNewsItem(entry) && !live.has(entry.id));
    expect(outside.length).toBeGreaterThan(0);
    const extra = Object.keys(displayTitleOverlay).filter((id) => !(id in WINDOW_DISPLAY_TITLES));
    const outsideIds = new Set(outside.map((entry) => entry.id));
    expect(extra.length).toBeGreaterThan(0);
    for (const id of extra) {
      if (live.has(id)) {
        const item = getPublishedItems().find((row) => row.id === id);
        expect(item, id).toBeTruthy();
        expect(isOfficialNewsItem(item ?? { sourceUrl: "" }), id).toBe(true);
      } else {
        expect(outsideIds.has(id), id).toBe(true);
      }
    }
    expect(outside.some((entry) => HAN.test(displayTitleOverlay[entry.id] ?? ""))).toBe(true);
    for (const entry of outside) {
      const display = itemTitleForDisplay(entry);
      const mapped = displayTitleOverlay[entry.id];
      if (mapped && HAN.test(mapped)) {
        expect(mapped, entry.id).toBe(display);
        expect(HAN.test(display), entry.id).toBe(true);
        expect(display, entry.id).not.toBe(entry.title);
        expect(display, entry.id).not.toBe(releaseNoteSectionTitle(entry));
      } else if (mapped) {
        expect(display, entry.id).toBe(mapped);
        expect(HAN.test(display), entry.id).toBe(false);
      } else {
        expect(display, entry.id).toBe(releaseNoteSectionTitle(entry) ?? entry.title);
      }
      if (!isVerifiedOrigin(entry)) expect(HAN.test(entry.title), entry.id).toBe(false);
      expect(display, entry.id).not.toMatch(/^Claude Platform release notes/);
      expect(items.some((item) => item.id === entry.id), entry.id).toBe(false);
    }
    const allow = outside.find((entry) => entry.id === "claude-platform-notes-5e9f0dc8ea10d633");
    expect(allow?.title).toBe("Claude Platform release notes — November 5, 2026");
    expect(itemTitleForDisplay(allow ?? { title: "", sourceUrl: "" })).toBe("IP 允许列表");
    expect(releaseNoteSectionTitle(allow ?? { title: "", sourceUrl: "" })).toBe("ip-allowlisting");
  });

  it("keeps Claude section ids when no Chinese title is written, and does not repeat the month heading", () => {
    const notes = getPublishedItems().filter((item) => item.id.startsWith("claude-platform-notes-"));
    expect(notes.length).toBeGreaterThan(1);
    const displays = notes.map((item) => itemTitleForDisplay(item));
    expect(new Set(displays).size).toBe(notes.length);
    for (const item of notes) {
      const section = releaseNoteSectionTitle(item);
      expect(section).toBe(decodeURIComponent(new URL(item.sourceUrl).hash.slice(1)));
      const written = resolveWrittenDisplayTitle(item);
      if (written && written !== item.title) {
        expect(itemTitleForDisplay(item)).toBe(written);
        expect(itemTitleForDisplay(item)).not.toBe(section);
      } else {
        expect(itemTitleForDisplay(item)).toBe(section);
      }
      expect(item.title).toMatch(/^Claude Platform release notes /);
      const unwritten = { ...item, id: "claude-platform-notes-not-in-the-map", titleZh: undefined };
      expect(itemTitleForDisplay(unwritten)).toBe(section);
    }
  });

  it("preserves a written display title across recrawl and does not copy it into the source title", () => {
    const official = published("deepmind-blog-fd9bebbff7e69286");
    const prior: PublicItem = { ...official, titleZh: "手写中文标题保持不变" };
    const fresh: PublicItem = {
      ...official,
      title: "Fresh English source title",
      titleZh: undefined,
      facts: ["标题：Fresh English source title", ...official.facts.slice(1)],
    };
    const [merged] = merge([prior], [fresh]);
    expect(merged?.title).toBe("Fresh English source title");
    expect(merged?.titleZh).toBe("手写中文标题保持不变");
    expect(merged?.facts[0]).toBe("标题：Fresh English source title");
    expect(merged?.id).toBe(official.id);

    const [stamped] = stampOfficialDisplayTitles(merged ? [merged] : []);
    expect(stamped?.title).toBe("Fresh English source title");
    expect(stamped?.titleZh).toBe("推出 Gemini 4 Neon");

    const community = published("huggingface-blog-08fba4038b5b168c");
    const remembered: PublicItem = { ...community, titleZh: "社区手写中文标题" };
    const recrawled: PublicItem = { ...community, titleZh: undefined };
    const [kept] = merge([remembered], [recrawled]);
    expect(kept?.title).toBe(community.title);
    expect(kept?.titleZh).toBe("社区手写中文标题");
    const [untouched] = stampOfficialDisplayTitles(kept ? [kept] : [], {
      [community.id]: "地图不该改社区标题",
    });
    expect(untouched?.title).toBe(community.title);
    expect(untouched?.titleZh).toBe("社区手写中文标题");
    expect(itemTitleForDisplay(untouched ?? community)).toBe("社区手写中文标题");
  });

  it("still converts math titles at display time", () => {
    const stored = "$\\mu$-Bench";
    const item = {
      id: "arxiv-cs-2611-34920v1",
      title: stored,
      sourceUrl: "https://arxiv.org/abs/2611.34920v1",
    };
    expect(itemTitleForDisplay(item)).toBe(stored);
    expect(mathTitle(itemTitleForDisplay(item))).toBe("μ-Bench");
    expect(cardTitle(itemTitleForDisplay({ title: "$μ$-Bench", sourceUrl: item.sourceUrl }))).toBe("μ-Bench");
    expect(archiveTitle("$\\mu$-Bench")).toBe("μ-Bench");
    expect(archiveTitle("Mixture-of-Loops Transformer")).toBe("Mixture-of-Loops Transformer");
  });

  it("puts the Chinese display title in RSS and archive search without dropping the source title", () => {
    const official = published("huggingface-blog-10d2162787d225eb");
    const community = published("huggingface-blog-08fba4038b5b168c");
    const paper = livePreprint();
    const xml = renderRssFeed({
      title: "示界",
      description: "公开来源",
      siteOrigin: PAGES_SITE_ORIGIN,
      basePath: PAGES_BASE_PATH,
      items: paper ? [official, community, paper] : [official, community],
    });
    expect(xml).toContain("<title>Hugging Face 开源现状：2026 年秋季</title>");
    expect(xml).toContain(`<title>${community.title}</title>`);
    if (paper) expect(xml).toContain(`<title>${paper.title}</title>`);
    expect(official.title).toBe("State of Open Source on Hugging Face: Fall 2026");

    const haystack = searchableCardTitle(itemTitleForDisplay(official), official.title);
    expect(haystack).toContain("Hugging Face 开源现状：2026 年秋季");
    expect(haystack).toContain(official.title);
    expect(matchesQuery(
      { title: haystack, topics: official.topics, sourceName: official.sourceName, facts: official.facts, analysis: official.analysis },
      "开源现状",
    )).toBe(true);
    expect(matchesQuery(
      { title: haystack, topics: official.topics, sourceName: official.sourceName, facts: official.facts, analysis: official.analysis },
      "State of Open Source",
    )).toBe(true);
  });

  it("accepts an optional titleZh and still rejects unknown keys", () => {
    const paper = livePreprint() ?? getPublishedItems()[0];
    if (!paper) throw new Error("missing published item");
    const parsed = parsePublicItem({ ...paper, titleZh: "手写中文标题" });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.title).toBe(paper.title);
      expect(parsed.value.titleZh).toBe("手写中文标题");
    }
    expect(parsePublicItem({ ...paper, titleZh: "" }).ok).toBe(false);
    expect(parsePublicItem({ ...paper, translatedTitle: "多余字段" }).ok).toBe(false);
  });

  it("does not call a translation API and leaves PyTorch disabled", () => {
    const source = readFileSync(join(root, "src/lib/official-display-title.ts"), "utf8");
    const workflow = readFileSync(join(root, ".github/workflows/ci.yml"), "utf8");
    expect(source).not.toMatch(/\bfetch\s*\(/);
    expect(source).not.toContain("api.openai.com");
    expect(source).not.toContain("generativelanguage.googleapis.com");
    expect(workflow).not.toContain("api.openai.com");
    expect(SOURCE_REGISTRY.find((entry) => entry.id === "github-pytorch-atom")?.enabled).toBe(false);
    expect(isOfficialNewsItem({ sourceUrl: "https://openai.com/index/a-research-note" })).toBe(true);
    expect(isOfficialNewsItem({ sourceUrl: "https://developer.nvidia.com/blog/example/" })).toBe(true);
    expect(isOfficialNewsItem({ sourceUrl: "https://openai.com/index/customer-stories/no" })).toBe(false);
    expect(isOfficialNewsItem({ sourceUrl: "https://openai.com/business/customer-stories/example" })).toBe(false);
    expect(itemTitleForDisplay({
      id: "openai-news-unwritten",
      title: "A research note",
      sourceUrl: "https://openai.com/index/a-research-note",
    })).toBe("A research note");
  });
});
