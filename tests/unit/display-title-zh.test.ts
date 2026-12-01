import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { displayTitle as cardTitle } from "../../src/components/feed/source-display";
import { merge } from "../../src/collect/run";
import { parsePublicItem } from "../../src/contract/schema";
import { matchesQuery } from "../../src/contract/search";
import type { PublicItem } from "../../src/contract/types";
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

function published(id: string): PublicItem {
  const item = getItemById(id);
  if (!item) throw new Error(`missing ${id}`);
  return item;
}

describe("official Chinese display titles", () => {
  it("shows a written Chinese title for official Hugging Face posts and leaves community posts in the source language", () => {
    const official = published("huggingface-blog-10d2162787d225eb");
    const community = published("huggingface-blog-08fba4038b5b168c");
    const flat = published("huggingface-blog-819f2bb8e324e5e7");

    expect(official.sourceUrl).toContain("/blog/huggingface/");
    expect(isOfficialNewsItem(official)).toBe(true);
    expect(official.title).toBe("State of Open Source on Hugging Face: Fall 2026");
    expect(official.facts[0]).toBe(`标题：${official.title}`);
    expect(itemTitleForDisplay(official)).toBe("Hugging Face 开源现状：2026 年秋季");
    expect(itemTitleForDisplay(official)).not.toBe(official.title);

    expect(community.sourceUrl).toContain("/blog/nvidia/");
    expect(isOfficialNewsItem(community)).toBe(false);
    expect(displayTitleOverlay[community.id]).toBeUndefined();
    expect(itemTitleForDisplay(community)).toBe(community.title);
    expect(resolveWrittenDisplayTitle(community, { [community.id]: "不该自动改写的中文标题" })).toBeNull();

    expect(flat.sourceUrl).toBe("https://huggingface.co/blog/training-swarms");
    expect(flat.sourceName).toBe("Hugging Face");
    expect(isOfficialNewsItem(flat)).toBe(false);
    expect(itemTitleForDisplay(flat)).toBe("Swarms, Flocks, Gangs: How to build, train, and evaluate multi-agent systems");
    expect(resolveWrittenDisplayTitle(flat, { [flat.id]: "不该自动改写的中文标题" })).toBeNull();
  });

  it("keeps arXiv, daily papers, and already-Chinese origin titles, unless a title is written on the record", () => {
    const papers = getPublishedItems().filter(
      (item) => item.id.startsWith("arxiv-cs-") || item.id.startsWith("huggingface-daily-papers-"),
    );
    expect(papers.length).toBeGreaterThan(0);
    for (const item of papers) {
      expect(isOfficialNewsItem(item)).toBe(false);
      expect(item.titleZh).toBeUndefined();
      expect(itemTitleForDisplay(item)).toBe(item.title);
      expect(resolveWrittenDisplayTitle(item, { [item.id]: "不该自动改写的中文标题" })).toBeNull();
    }

    const preprint = papers[0];
    if (!preprint) throw new Error("missing preprint");
    expect(itemTitleForDisplay({ ...preprint, titleZh: "已写好的中文预印本题" })).toBe("已写好的中文预印本题");
    expect(preprint.title).toBe(papers[0]?.title);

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
    expect(official.length).toBe(Object.keys(displayTitleOverlay).length);
    const shown = new Set<string>();
    for (const item of official) {
      const display = itemTitleForDisplay(item);
      expect(displayTitleOverlay[item.id], item.id).toBe(display);
      expect(item.titleZh, item.id).toBe(display);
      expect(HAN.test(item.title), item.id).toBe(false);
      expect(display === item.title || HAN.test(display), item.id).toBe(true);
      expect(display).not.toMatch(/^Claude Platform release notes/);
      expect(item.facts[0]).toBe(`标题：${item.title}`);
      expect(shown.has(display), display).toBe(false);
      shown.add(display);
    }
    for (const item of getPublishedItems()) {
      if (isOfficialNewsItem(item)) continue;
      expect(displayTitleOverlay[item.id]).toBeUndefined();
      expect(item.titleZh).toBeUndefined();
      expect(itemTitleForDisplay(item)).toBe(item.title);
    }
  });

  it("keeps Claude section ids when no Chinese title is written, and does not repeat the month heading", () => {
    const notes = getPublishedItems().filter((item) => item.id.startsWith("claude-platform-notes-"));
    expect(notes.length).toBeGreaterThan(1);
    const displays = notes.map((item) => itemTitleForDisplay(item));
    expect(new Set(displays).size).toBe(notes.length);
    for (const item of notes) {
      const section = releaseNoteSectionTitle(item);
      expect(section).toBe(decodeURIComponent(new URL(item.sourceUrl).hash.slice(1)));
      expect(itemTitleForDisplay(item)).not.toBe(section);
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
    const paper = getPublishedItems().find((item) => item.id.startsWith("arxiv-cs-"));
    if (!paper) throw new Error("missing preprint");
    const xml = renderRssFeed({
      title: "示界",
      description: "公开来源",
      siteOrigin: PAGES_SITE_ORIGIN,
      basePath: PAGES_BASE_PATH,
      items: [official, community, paper],
    });
    expect(xml).toContain("<title>Hugging Face 开源现状：2026 年秋季</title>");
    expect(xml).toContain(`<title>${community.title}</title>`);
    expect(xml).toContain(`<title>${paper.title}</title>`);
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
    const paper = getPublishedItems().find((item) => item.id.startsWith("arxiv-cs-"));
    if (!paper) throw new Error("missing preprint");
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
