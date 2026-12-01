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
    expect(items.map((item) => (item ? itemTitleForDisplay(item) : ""))).toEqual([
      "fast-mode-claude-opus-4-8-removal",
      "analytics-api-new-projects-experience",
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
    expect(itemTitleForDisplay(removal)).toBe("fast-mode-claude-opus-4-8-removal");
    expect(itemTitleForDisplay(projects)).toBe("analytics-api-new-projects-experience");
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
      expect(itemTitleForDisplay(item)).toBe(decodeURIComponent(new URL(item.sourceUrl).hash.slice(1)));
      expect(matchesQuery(
        {
          title: itemTitleForDisplay(item),
          topics: item.topics,
          sourceName: item.sourceName,
          facts: item.facts,
          analysis: item.analysis,
        },
        "November",
      )).toBe(true);
    }
    for (const item of getPublishedItems()) {
      if (item.id.startsWith("claude-platform-notes-")) continue;
      expect(itemTitleForDisplay(item)).toBe(item.title);
    }
  });

  it("shows the section id on the detail page and does not repeat it as a fact", () => {
    const item = published("claude-platform-notes-67777179d913b4de");
    const before = JSON.stringify(item);
    const brief = buildDetailBrief(item);
    expect(JSON.stringify(item)).toBe(before);
    expect(brief.title).toBe("fast-mode-claude-opus-4-8-removal");
    expect(brief.crumb).toBe("fast-mode-claude-opus-4-8-removal");
    expect(brief.subline).toBe("发布说明");
    expect(brief.facts.find((fact) => fact.label === "出处")?.value).toBe("Claude 平台发布说明");
    expect(brief.facts.every((fact) => !fact.value.includes(brief.title))).toBe(true);
    expect(brief.inferences.join("\n")).not.toContain(brief.title);
    expect(brief.inferences.join("\n")).not.toContain("Claude Platform release notes");
    expect(brief.inferences.join("\n")).not.toContain("只标出发布说明的日期");
    expect(brief.inferences.join("\n")).not.toContain("We’ve removed");

    const projects = buildDetailBrief(published("claude-platform-notes-001b0c96563ccb2e"));
    expect(projects.title).toBe("analytics-api-new-projects-experience");
    expect(projects.title).not.toBe(brief.title);
  });
});
