import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  NO_ANALYSIS,
  buildDetailBrief,
  crumbLabel,
  evidenceGrade,
  shanghaiClock,
  sourceHost,
  texToUnicode,
} from "../../src/components/detail/brief";
import { huggingfacePost } from "../../src/collect/select";
import type { PublicItem, SourcePublishedAt } from "../../src/contract/types";
import { getItemById, getPublishedItems } from "../../src/data/public";
import { itemTitleForDisplay, releaseNoteSectionTitle } from "../../src/lib/release-note-title";

const POLICY = /会员|生财|收入预测|规则说明/;
const OLD_INFERENCE = "仅凭这条元数据，不能判断买方、付款、交付或可复现性。";

/**
 * Approved μ-Bench record. Commit 76da5f8 kept it in history and dropped it from
 * the live window, so the brief stays locked to this snapshot.
 */
const MUBENCH_RECORD: PublicItem = {
  id: "arxiv-cs-2611-34920v1",
  title: "$μ$-Bench: Benchmarking Multi-User Task Completion in Shared Interaction Voice Agents",
  topics: ["预印本", "语言", "人工智能"],
  priority: "P2",
  facts: [
    "标题：$μ$-Bench: Benchmarking Multi-User Task Completion in Shared Interaction Voice Agents",
    "作者：Qihao Lin、Guanxu Chen、Shuhang Zheng、Xiaoya Lu、Jingyi Yang、Terumi Chiba、Wenyi Yu、Chao Zhang",
    "来源页：https://arxiv.org/abs/2611.34920v1",
  ],
  inferences: ["仅凭这条元数据，不能判断买方、付款、交付或可复现性。"],
  analysis:
    "规则说明：这是arXiv的公开元数据，不是会员内容，也没有做交叉核验。没有买方或付款证据，所以优先级保持 P2。元数据来自 arXiv，按 CC0 使用。论文全文版权仍归作者或出版方。",
  sourceName: "arXiv",
  sourceUrl: "https://arxiv.org/abs/2611.34920v1",
  sourcePublishedAt: {
    raw: "2026-11-25T18:58:42Z",
    year: 2026,
    month: 11,
    day: 25,
    time: "18:58",
    timezone: "Z",
    certainty: "complete",
  },
  updatedAt: "2026-11-30T00:39:52Z",
  coverage: {
    completeness: "partial",
    examinedCount: 1,
    completeCount: 1,
    warnings: ["只核过这一条来源记录，没有对照其他来源。"],
  },
  status: "published",
  demo: false,
  publication: {
    confirmed: true,
    note: "已通过公开来源允许名单。页面是否上线取决于这次静态构建有没有完成部署。",
  },
};

function communityPost(): PublicItem {
  const live = getPublishedItems().find((item) => huggingfacePost(item.sourceUrl)?.kind === "community");
  if (live) return live;
  const base = getPublishedItems()[0];
  if (!base) throw new Error("missing published item");
  return {
    ...base,
    id: "huggingface-blog-synthetic-community",
    title: "A community post title that must stay out of 推断",
    sourceName: "Hugging Face 社区",
    sourceUrl: "https://huggingface.co/blog/example-org/a-community-post",
    facts: [
      "标题：A community post title that must stay out of 推断",
      "作者：来源未提供",
      "来源页：https://huggingface.co/blog/example-org/a-community-post",
    ],
  };
}

function published(id: string): PublicItem {
  if (id === MUBENCH_RECORD.id) return MUBENCH_RECORD;
  const item = getItemById(id);
  if (!item) throw new Error(`missing ${id}`);
  return item;
}

/**
 * Official org, two-segment blog, or community post from the live window.
 * A role missing from the current window is omitted instead of failing the file.
 */
function liveHuggingFace(role: "org" | "flat" | "community"): PublicItem | undefined {
  return getPublishedItems().find((row) => {
    const post = huggingfacePost(row.sourceUrl);
    if (!post) return false;
    const parts = new URL(row.sourceUrl).pathname.split("/").filter(Boolean);
    if (role === "community") return post.kind === "community";
    if (role === "org") return parts[1] === "huggingface" && parts.length >= 3;
    return parts.length === 2 && post.kind === "official";
  });
}

function withDate(item: PublicItem, sourcePublishedAt: SourcePublishedAt, id = item.id): PublicItem {
  return { ...item, id, sourcePublishedAt };
}

describe("detail title treatment", () => {
  it("turns TeX titles into Unicode and leaves plain titles alone", () => {
    expect(texToUnicode("$μ$-Bench: Benchmarking Multi-User Task Completion")).toBe(
      "μ-Bench: Benchmarking Multi-User Task Completion",
    );
    expect(texToUnicode("$\\mu$-Bench")).toBe("μ-Bench");
    expect(texToUnicode("$\\alpha$-stable $\\beta$")).toBe("α-stable β");
    expect(texToUnicode("Mixture-of-Loops Transformer")).toBe("Mixture-of-Loops Transformer");
    expect(texToUnicode("Claude Platform release notes — November 23, 2026")).toBe(
      "Claude Platform release notes — November 23, 2026",
    );
  });

  it("uses the short name before a colon as the breadcrumb", () => {
    expect(crumbLabel("μ-Bench: Benchmarking Multi-User Task Completion")).toBe("μ-Bench");
  });
});

describe("Shanghai display", () => {
  it("converts a complete UTC clock to Asia/Shanghai without using updatedAt", () => {
    const clock = shanghaiClock({
      raw: "2026-11-25T18:58:42Z",
      year: 2026,
      month: 11,
      day: 25,
      time: "18:58",
      timezone: "Z",
      certainty: "complete",
    });
    expect(clock).toEqual({ year: 2026, month: 11, day: 26, hour: 2, minute: 58 });
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      hourCycle: "h23",
    }).formatToParts(new Date("2026-11-25T18:58:00Z"));
    const pick = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
    expect(clock).toEqual({
      year: pick("year"),
      month: pick("month"),
      day: pick("day"),
      hour: pick("hour"),
      minute: pick("minute"),
    });
  });

  it("keeps an Asia/Shanghai civil time on the same clock", () => {
    expect(
      shanghaiClock({
        raw: "2026-03-02 09:15 Asia/Shanghai",
        year: 2026,
        month: 3,
        day: 2,
        time: "09:15",
        timezone: "Asia/Shanghai",
        certainty: "complete",
      }),
    ).toEqual({ year: 2026, month: 3, day: 2, hour: 9, minute: 15 });
  });

  it("does not invent a clock for date-only, missing-year, or unknown dates", () => {
    expect(
      shanghaiClock({
        raw: "2026-11-18",
        year: 2026,
        month: 11,
        day: 18,
        time: null,
        timezone: null,
        certainty: "date-only",
      }),
    ).toBeNull();
    expect(
      shanghaiClock({
        raw: "3月2日",
        year: null,
        month: 3,
        day: 2,
        time: null,
        timezone: null,
        certainty: "year-missing",
      }),
    ).toBeNull();
    expect(
      shanghaiClock({
        raw: null,
        year: null,
        month: null,
        day: null,
        time: null,
        timezone: null,
        certainty: "unknown",
      }),
    ).toBeNull();
  });
});

describe("detail brief", () => {
  const bench = buildDetailBrief(published("arxiv-cs-2611-34920v1"));

  it("matches the approved μ-Bench brief", () => {
    expect(bench.title).toBe(
      "μ-Bench: Benchmarking Multi-User Task Completion in Shared Interaction Voice Agents",
    );
    expect(bench.crumb).toBe("μ-Bench");
    expect(bench.kickerTime).toBe("11月26日 02:58 · 上海时间");
    expect(bench.kickerTime).not.toContain("11月29日");
    expect(bench.publicId).toBe("arXiv:2611.34920v1");
    expect(bench.subline).toBe("预印本 · 语言 · 人工智能 · arXiv:2611.34920v1");
    expect(bench.host).toBe("arxiv.org");
    expect(sourceHost(bench.sourceUrl)).toBe("arxiv.org");
    expect(bench.evidenceGrade).toBe("观察记录，证明弱");
    expect(evidenceGrade("P2")).toBe("观察记录，证明弱");
    expect(bench.facts.map((fact) => fact.label)).toEqual(["作者", "出处", "来源时间", "许可", "核验范围"]);
    expect(bench.facts.map((fact) => fact.value)).toEqual([
      "Qihao Lin, Guanxu Chen, Shuhang Zheng, Xiaoya Lu, Jingyi Yang, Terumi Chiba, Wenyi Yu, Chao Zhang",
      "arXiv 预印本，编号 2611.34920，版本 v1",
      "2026-11-26 02:58 上海时间（原文 11月25日 18:58 UTC）",
      "条目元数据来自 arXiv 公开记录；论文全文版权仍归作者或出版方",
      "只核验过这一条来源记录，未读取全文，也未对照其他来源",
    ]);
    expect(bench.inferences).toEqual([
      "从标题与主题看，这是面向共享交互语音代理的多用户任务完成基准，评测对象是语音交互代理，而不是通用文本模型榜单。",
      "元数据中未见任务规模、数据许可或官方代码仓，因此还不能判断能否复现，也不能作为采购或选型依据。",
      "在只有一条来源、证据等级为观察记录的情况下，优先级保持 P2。",
    ]);
    expect(bench.analysis).toEqual([
      "语音代理评测如果从单用户指令转向共享场景中的多用户任务完成，说明交互评测口径在扩展，值得作为一条研究信号记下。",
      "建议先打开原文，核对摘要、数据与代码是否公开，再决定是否跟进。",
    ]);
    expect(bench.coverageNote).toBe("覆盖：完成 1 / 检视 1。只核过这一条来源记录，没有对照其他来源。");
    expect(bench.timeDatetime).toBe("2026-11-25T18:58:42Z");
  });

  it("keeps date precision and does not rewrite a date-only source into Shanghai time", () => {
    const brief = buildDetailBrief(published("origin-be0aed2f51056a6d"));
    const fact = brief.facts.find((entry) => entry.label === "来源时间");
    expect(brief.kickerTime).toBe("11月18日 · 仅日期");
    expect(brief.kickerTime).not.toContain("上海时间");
    expect(fact?.value).toContain("2026-11-18");
    expect(fact?.value).toContain("仅日期");
    expect(fact?.value).not.toMatch(/\d{2}:\d{2}/);
    expect(fact?.value).not.toContain("上海时间");
  });

  it("does not fill a missing year or an unknown time", () => {
    const base = published("arxiv-cs-2611-34920v1");
    const missing = buildDetailBrief(
      withDate(
        base,
        {
          raw: "3月2日",
          year: null,
          month: 3,
          day: 2,
          time: null,
          timezone: null,
          certainty: "year-missing",
        },
        "synthetic-year-missing",
      ),
    );
    const unknown = buildDetailBrief(
      withDate(
        base,
        {
          raw: null,
          year: null,
          month: null,
          day: null,
          time: null,
          timezone: null,
          certainty: "unknown",
        },
        "synthetic-unknown",
      ),
    );
    const missingTime = missing.facts.find((fact) => fact.label === "来源时间")?.value ?? "";
    const unknownTime = unknown.facts.find((fact) => fact.label === "来源时间")?.value ?? "";
    expect(missing.kickerTime).toBe("缺少年份 · 未补全");
    expect(missingTime).toContain("缺少年份，未补全");
    expect(missing.kickerTime).not.toMatch(/\d{4}/);
    expect(missingTime).not.toMatch(/\d{4}/);
    expect(unknown.kickerTime).toBe("来源时间未知");
    expect(unknownTime).toBe("来源未提供时间（未知，未推测）");
    expect(unknownTime).not.toMatch(/\d/);
  });

  it("keeps facts, inferences, and analysis inside the writing rules for every published item", () => {
    const items = getPublishedItems();
    expect(items.length).toBeGreaterThan(10);
    for (const item of items) {
      const before = JSON.stringify(item);
      const brief = buildDetailBrief(item);
      expect(JSON.stringify(item)).toBe(before);
      expect(brief.title).not.toContain("$");
      expect(brief.facts.map((fact) => fact.label)).toEqual(["作者", "出处", "来源时间", "许可", "核验范围"]);
      const rendered = [
        brief.title,
        brief.subline,
        brief.kickerTime,
        ...brief.facts.map((fact) => fact.value),
        ...brief.inferences,
        ...brief.analysis,
        brief.coverageNote,
      ].join("\n");
      expect(rendered).not.toMatch(POLICY);
      expect(brief.inferences.join("\n")).not.toContain(OLD_INFERENCE);
      expect(brief.facts.every((fact) => !fact.value.includes(brief.title))).toBe(true);
      expect(brief.facts.every((fact) => !fact.value.includes(item.sourceUrl))).toBe(true);
      expect(brief.facts.every((fact) => !/https?:\/\//.test(fact.value))).toBe(true);
      expect(brief.inferences.length).toBeGreaterThan(0);
      expect(brief.inferences.every((line) => line.length > 12)).toBe(true);
      if (!item.id.startsWith("origin-")) {
        const inferenceText = brief.inferences.join("\n");
        expect(inferenceText).not.toContain(`「${brief.title}」`);
        expect(inferenceText).not.toContain("从标题看，");
        expect(inferenceText.includes(brief.title)).toBe(false);
      }
      expect(brief.host).not.toContain("/");
      expect(brief.coverageNote.startsWith("覆盖：")).toBe(true);
      if (item.id === "arxiv-cs-2611-34920v1") {
        expect(brief.analysis).not.toContain(NO_ANALYSIS);
      } else if (item.analysis.startsWith("规则说明：") || item.analysis.includes("生财")) {
        expect(brief.analysis).toEqual([NO_ANALYSIS]);
      }
      if (item.sourcePublishedAt.certainty === "complete") {
        expect(brief.kickerTime).toContain("上海时间");
        expect(brief.kickerTime).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
      }
      expect(brief.subline).not.toContain(item.id);
      expect(brief.subline).not.toContain("http");
    }
  });

  it("does not call an official Hugging Face org post a community post", () => {
    const official = liveHuggingFace("org");
    const community = liveHuggingFace("community");
    const flat = liveHuggingFace("flat");
    if (!official) throw new Error("missing live Hugging Face org post");
    if (!community) throw new Error("missing live Hugging Face community post");
    const communityPost = huggingfacePost(community.sourceUrl);
    if (communityPost?.kind !== "community") throw new Error("missing community org");
    const officialBrief = buildDetailBrief(official);
    const communityBrief = buildDetailBrief(community);
    const flatBrief = flat ? buildDetailBrief(flat) : undefined;
    const officialText = [
      officialBrief.sourceName,
      ...officialBrief.facts.map((fact) => fact.value),
      ...officialBrief.inferences,
    ].join("\n");
    const topic = official.topics.find((entry) => entry !== "公开来源");

    expect(official.sourceUrl).toContain("/blog/huggingface/");
    expect(officialBrief.sourceName).toBe("Hugging Face");
    if (flatBrief) expect(officialBrief.sourceName).toBe(flatBrief.sourceName);
    expect(officialText).not.toContain("社区");
    expect(officialText).not.toContain("不是平台官方公告");
    expect(officialBrief.facts.find((fact) => fact.label === "出处")?.value).toBe(
      topic ? `Hugging Face（${topic}）` : "Hugging Face",
    );
    expect(official.facts[0]).toBe(`标题：${official.title}`);
    expect(official.facts).toContain(`来源页：${official.sourceUrl}`);

    expect(community.sourceUrl).toContain(`/blog/${communityPost.org}/`);
    expect(communityBrief.sourceName).toBe("Hugging Face 社区");
    expect(communityBrief.sourceName).not.toBe(officialBrief.sourceName);
    expect(communityBrief.facts.find((fact) => fact.label === "作者")?.value).toBe(
      `社区标识 ${communityPost.org}（来自网址，不是官方实名）`,
    );
    expect(communityBrief.facts.find((fact) => fact.label === "出处")?.value).toBe(
      `Hugging Face 博客社区帖，标识 ${communityPost.org}`,
    );
    expect(communityBrief.inferences.join("\n")).toContain("不是平台官方公告");
    if (flatBrief) expect(flatBrief.inferences.join("\n")).not.toContain("不是平台官方公告");
  });

  it("keeps a real editorial note and drops policy padding", () => {
    const base = getPublishedItems()[0];
    if (!base) throw new Error("missing published item");
    const brief = buildDetailBrief({
      ...base,
      id: "synthetic-editorial",
      analysis: "这份征求意见值得在截止日期前读原文。会员内容不在这里讨论。",
    });
    expect(brief.analysis).toEqual(["这份征求意见值得在截止日期前读原文。"]);
  });

  it("does not restate a collected title inside 推断", () => {
    const paper = getPublishedItems().find(
      (item) =>
        (item.id.startsWith("arxiv-cs-") || item.id.startsWith("huggingface-daily-papers-")) &&
        item.sourceUrl.includes("arxiv.org"),
    );
    if (paper) {
      const preprint = buildDetailBrief(paper);
      const topics = paper.topics.filter((topic) => topic !== "预印本" && topic !== "公开来源");
      const where = topics.length > 0 ? `，主题落在${topics.join("、")}` : "";
      expect(preprint.inferences[0]).toBe(
        `从已保存的元数据看，只能确认这是一篇预印本${where}。标题里的方法或结果还没有被这条记录核实。`,
      );
      expect(preprint.inferences).toContain(
        "元数据中未见任务规模、数据许可或官方代码仓，因此还不能判断能否复现，也不能作为采购或选型依据。",
      );
      expect(preprint.inferences.at(-1)).toBe("在只有一条来源、证据等级为观察记录的情况下，优先级保持 P2。");
      expect(preprint.inferences.join("\n")).not.toContain(preprint.title);
    }

    const notes = getPublishedItems().filter((item) => item.id.startsWith("claude-platform-notes-"));
    expect(notes.length).toBeGreaterThan(0);
    const titled = notes.find((item) => {
      const section = releaseNoteSectionTitle(item);
      const shown = itemTitleForDisplay(item);
      return Boolean(section) && shown !== section && shown !== item.title;
    });
    const untitled = notes.find((item) => {
      const section = releaseNoteSectionTitle(item);
      return Boolean(section) && itemTitleForDisplay(item) === section;
    });
    expect(titled ?? untitled).toBeTruthy();
    if (titled) {
      const note = buildDetailBrief(titled);
      expect(note.inferences[0]).toBe(
        "这条记录的可见标题是按原文小节锚点写的中文题，不是整月说明的总题。说明正文没有入库，因此不能据此判断具体变更。",
      );
      expect(note.inferences.join("\n")).not.toContain(note.title);
      expect(note.inferences.join("\n")).not.toContain("Claude Platform release notes");
      expect(note.inferences.at(-1)).toContain("优先级保持 P2");
    }
    if (untitled) {
      const note = buildDetailBrief(untitled);
      expect(note.inferences[0]).toBe(
        "这条记录的可见标题是原文里的小节锚点，不是整月说明的总题。说明正文没有入库，因此不能据此判断具体变更。",
      );
      expect(note.inferences.join("\n")).not.toContain(note.title);
      expect(note.inferences.join("\n")).not.toContain("Claude Platform release notes");
    }

    const communityItem = communityPost();
    const post = huggingfacePost(communityItem.sourceUrl);
    if (!post || post.kind !== "community") throw new Error("missing community org");
    const community = buildDetailBrief(communityItem);
    expect(community.inferences[0]).toContain(post.org);
    expect(community.inferences[0]).not.toContain("「");
    expect(community.inferences.join("\n")).not.toContain(communityItem.title);
    expect(community.inferences.join("\n")).not.toContain(community.title);
  });
});

describe("detail page shell", () => {
  const source = readFileSync(new URL("../../src/pages/items/[id].astro", import.meta.url), "utf8");

  it("marks 归档 as current and does not restyle shared chrome", () => {
    expect(source).toContain('current="archive"');
    expect(source).not.toContain('current="detail"');
    expect(source).toContain("打开原文");
    expect(source).toContain("已核事实");
    expect(source).toContain("推断");
    expect(source).toContain("原分析");
    expect(source).toContain("证据等级：");
    expect(source).not.toContain("pages.css");
    expect(source).not.toContain("set:html");
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    expect(source).toContain("var(--accent)");
    expect(source).toContain("var(--on-accent)");
    expect(source).toContain("var(--max)");
    expect(source).toContain("2.15rem");
    expect(source).toContain("1.55rem");
    expect(source).toContain("22em");
    expect(source).toContain("max-width: 720px");
  });
});
