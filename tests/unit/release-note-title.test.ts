import { describe, expect, it } from "vitest";
import { buildDetailBrief } from "../../src/components/detail/brief";
import { signalToItem } from "../../src/collect/map";
import { parseRss } from "../../src/collect/parse";
import { selectSignals } from "../../src/collect/select";
import { matchesQuery } from "../../src/contract/search";
import type { PublicItem } from "../../src/contract/types";
import { getItemById, getPublishedItems } from "../../src/data/public";
import { SOURCE_REGISTRY } from "../../src/data/sources/registry";
import { searchableTitle } from "../../src/pages/archive/_present";
import { containsHan } from "../../src/lib/official-display-title";
import { itemTitleForDisplay, releaseNoteSectionTitle } from "../../src/lib/release-note-title";

const MONTH = "Claude Platform release notes — November 30, 2026";
const REMOVAL = "https://platform.claude.com/docs/en/release-notes/overview#fast-mode-claude-opus-4-8-removal";
const PROJECTS = "https://platform.claude.com/docs/en/release-notes/overview#analytics-api-new-projects-experience";

function published(id: string): PublicItem {
  const item = getItemById(id);
  if (!item) throw new Error(`missing ${id}`);
  return item;
}

describe("Claude release-note section titles", () => {
  it("uses the official URL section id when the feed title is only the month heading", () => {
    expect(releaseNoteSectionTitle({ title: MONTH, sourceUrl: REMOVAL })).toBe(
      "fast-mode-claude-opus-4-8-removal",
    );
    expect(releaseNoteSectionTitle({ title: MONTH, sourceUrl: PROJECTS })).toBe(
      "analytics-api-new-projects-experience",
    );
    expect(itemTitleForDisplay({ title: MONTH, sourceUrl: REMOVAL })).toBe("fast-mode-claude-opus-4-8-removal");
  });

  it("does not invent a title when the section id is missing or is not a section id", () => {
    expect(
      releaseNoteSectionTitle({
        title: MONTH,
        sourceUrl: "https://platform.claude.com/docs/en/release-notes/overview",
      }),
    ).toBeNull();
    expect(
      releaseNoteSectionTitle({
        title: MONTH,
        sourceUrl: "https://platform.claude.com/docs/en/release-notes/overview#fast%20mode",
      }),
    ).toBeNull();
    expect(
      releaseNoteSectionTitle({
        title: "Fast mode removed for Claude Opus 4.8",
        sourceUrl: REMOVAL,
      }),
    ).toBeNull();
    expect(itemTitleForDisplay({ title: "Fast mode removed for Claude Opus 4.8", sourceUrl: REMOVAL })).toBe(
      "Fast mode removed for Claude Opus 4.8",
    );
  });

  it("does not retitle other sources that share a heading shape", () => {
    expect(
      itemTitleForDisplay({
        title: MONTH,
        sourceUrl: "https://openai.com/index/example#fast-mode-claude-opus-4-8-removal",
      }),
    ).toBe(MONTH);
    expect(
      itemTitleForDisplay({
        title: MONTH,
        sourceUrl: "https://platform.claude.com/docs/en/about-claude#fast-mode-claude-opus-4-8-removal",
      }),
    ).toBe(MONTH);
  });

  it("keeps the collector's month heading and fact line, and reads the section id from the kept URL", () => {
    const source = SOURCE_REGISTRY.find((entry) => entry.id === "claude-platform-notes");
    if (!source) throw new Error("missing claude-platform-notes");
    const selected = selectSignals(
      source,
      parseRss(`<rss><channel>
        <item><title>${MONTH}</title><link>${REMOVAL}</link><description>NOTE BODY STAYS OUT</description><pubDate>Mon, 30 Nov 2026 00:00:00 GMT</pubDate></item>
        <item><title>${MONTH}</title><link>${PROJECTS}</link><description>SECOND NOTE BODY STAYS OUT</description><pubDate>Mon, 30 Nov 2026 00:00:00 GMT</pubDate></item>
      </channel></rss>`),
    );
    const items = selected.map((signal) => signalToItem(source, signal, "2026-11-30T00:00:00Z"));
    expect(items.map((item) => item?.title)).toEqual([MONTH, MONTH]);
    expect(items.map((item) => item?.facts[0])).toEqual([`标题：${MONTH}`, `标题：${MONTH}`]);
    expect(items.map((item) => (item ? releaseNoteSectionTitle(item) : ""))).toEqual([
      "fast-mode-claude-opus-4-8-removal",
      "analytics-api-new-projects-experience",
    ]);
    expect(items.map((item) => (item ? itemTitleForDisplay(item) : ""))).toEqual([
      "移除 Claude Opus 4.8 的快速模式",
      "Analytics API 新项目体验",
    ]);
    expect(items[0]?.id).not.toBe(items[1]?.id);
    expect(JSON.stringify(items)).not.toContain("NOTE BODY STAYS OUT");
    expect(JSON.stringify(items)).not.toContain("SECOND NOTE BODY STAYS OUT");
  });

  it("distinguishes published release notes without changing ids or fact sentences", () => {
    const removal = published("claude-platform-notes-67777179d913b4de");
    const projects = published("claude-platform-notes-001b0c96563ccb2e");
    const before = [JSON.stringify(removal), JSON.stringify(projects)];
    expect(removal.id).toBe("claude-platform-notes-67777179d913b4de");
    expect(projects.id).toBe("claude-platform-notes-001b0c96563ccb2e");
    expect(releaseNoteSectionTitle(removal)).toBe("fast-mode-claude-opus-4-8-removal");
    expect(releaseNoteSectionTitle(projects)).toBe("analytics-api-new-projects-experience");
    expect(itemTitleForDisplay(removal)).toBe("移除 Claude Opus 4.8 的快速模式");
    expect(itemTitleForDisplay(projects)).toBe("Analytics API 新项目体验");
    expect(removal.title).toBe(MONTH);
    expect(removal.facts[0]).toBe(`标题：${removal.title}`);
    expect(projects.facts[0]).toBe(`标题：${projects.title}`);
    expect(searchableTitle(removal.title)).toBe(removal.title);
    expect(JSON.stringify(removal)).toBe(before[0]);
    expect(JSON.stringify(projects)).toBe(before[1]);

    const notes = getPublishedItems().filter((item) => item.id.startsWith("claude-platform-notes-"));
    const shown = notes.map((item) => itemTitleForDisplay(item));
    expect(new Set(shown).size).toBe(notes.length);
    for (const item of notes) {
      expect(item.facts[0]).toBe(`标题：${item.title}`);
      expect(releaseNoteSectionTitle(item)).toBe(decodeURIComponent(new URL(item.sourceUrl).hash.slice(1)));
      const display = itemTitleForDisplay(item);
      expect(display).not.toBe(item.title);
      expect(display).not.toMatch(/^Claude Platform release notes/);
      expect(containsHan(display)).toBe(true);
      expect(matchesQuery(
        {
          title: item.title,
          topics: item.topics,
          sourceName: item.sourceName,
          facts: item.facts,
          analysis: item.analysis,
        },
        "November",
      )).toBe(true);
    }
  });

  it("keeps the section id when no Chinese display title has been written", () => {
    const removal = published("claude-platform-notes-67777179d913b4de");
    const unwritten = { ...removal, id: "claude-platform-notes-not-in-the-map", titleZh: undefined };
    expect(itemTitleForDisplay(unwritten)).toBe("fast-mode-claude-opus-4-8-removal");
    expect(itemTitleForDisplay(unwritten)).not.toBe(unwritten.title);
    expect(itemTitleForDisplay({ ...unwritten, titleZh: "手写的小节中文题" })).toBe("手写的小节中文题");
  });

  it("shows the Chinese section title on the detail page and does not repeat the month heading", () => {
    const item = published("claude-platform-notes-67777179d913b4de");
    const before = JSON.stringify(item);
    const brief = buildDetailBrief(item);
    expect(JSON.stringify(item)).toBe(before);
    expect(brief.title).toBe("移除 Claude Opus 4.8 的快速模式");
    expect(brief.crumb).toBe("移除 Claude Opus 4.8 的快速模式");
    expect(brief.subline).toBe("发布说明 · fast-mode-claude-opus-4-8-removal");
    expect(brief.title).not.toBe(item.title);
    expect(brief.facts.find((fact) => fact.label === "出处")?.value).toBe("Claude 平台发布说明");
    expect(brief.facts.every((fact) => !fact.value.includes(brief.title))).toBe(true);
    expect(brief.inferences.join("\n")).not.toContain(brief.title);
    expect(brief.inferences.join("\n")).not.toContain("Claude Platform release notes");
    expect(brief.inferences.join("\n")).not.toContain("只标出发布说明的日期");
    expect(brief.inferences.join("\n")).not.toContain("We’ve removed");

    const projects = buildDetailBrief(published("claude-platform-notes-001b0c96563ccb2e"));
    expect(projects.title).toBe("Analytics API 新项目体验");
    expect(projects.title).not.toBe(brief.title);
  });
});
