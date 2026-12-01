import { describe, expect, it } from "vitest";
import { canonicalPublicEvidenceUrl, evidenceHost, PUBLIC_EVIDENCE_HOSTS } from "../../src/bridge/evidence";
import { acceptVerified } from "../../src/bridge/verified";
import { enabledSources } from "../../src/data/sources/registry";

const ACCEPTED_AT = "2026-11-22T11:20:00Z";

describe("verified public evidence urls", () => {
  it("keeps an exact host list and schedules only the registered collectors", () => {
    expect(PUBLIC_EVIDENCE_HOSTS).toEqual([
      "x.com",
      "blog.google",
      "arxiv.org",
      "www.nist.gov",
      "openai.com",
      "deepmind.google",
      "huggingface.co",
      "platform.claude.com",
      "code.claude.com",
      "mistral.ai",
      "www.anthropic.com",
      "careersatdoordash.com",
      "geohot.github.io",
    ]);
    expect(PUBLIC_EVIDENCE_HOSTS).not.toContain("news.ycombinator.com");
    expect(PUBLIC_EVIDENCE_HOSTS).not.toContain("github.io");
    expect(PUBLIC_EVIDENCE_HOSTS).not.toContain("rjcorwin.github.io");
    expect(PUBLIC_EVIDENCE_HOSTS.every((host) => !host.includes("*") && !host.startsWith("."))).toBe(true);
    const hosts: readonly string[] = PUBLIC_EVIDENCE_HOSTS;
    expect(hosts.filter((host) => host === "github.io" || host.endsWith(".github.io"))).toEqual(["geohot.github.io"]);
    expect(new Set(PUBLIC_EVIDENCE_HOSTS).size).toBe(PUBLIC_EVIDENCE_HOSTS.length);
    expect(enabledSources().map((source) => source.id)).toEqual([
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
    const claudeCode = enabledSources().filter((source) => source.allowedHosts.includes("code.claude.com"));
    expect(claudeCode.map((source) => source.id)).toEqual(["claude-code-changelog"]);
    expect(claudeCode[0]?.allowedHosts).toEqual(["code.claude.com"]);
    expect(enabledSources().every((source) => !source.allowedHosts.includes("www.anthropic.com"))).toBe(true);
    expect(enabledSources().every((source) => !source.allowedHosts.includes("careersatdoordash.com"))).toBe(true);
    expect(enabledSources().every((source) => !source.allowedHosts.includes("geohot.github.io"))).toBe(true);
    expect(enabledSources().every((source) => !source.allowedHosts.includes("news.ycombinator.com"))).toBe(true);
    expect(enabledSources().some((source) => source.id.includes("pytorch") || source.feedUrl?.includes("scys"))).toBe(
      false,
    );
  });

  it("accepts official pages and canonicalizes tracking, slashes, and section ids", () => {
    const accepted = [
      ["https://x.com/Example/status/1000000000000000001", "https://x.com/Example/status/1000000000000000001"],
      [
        "https://blog.google/innovation-and-ai/synthetic-public-note/",
        "https://blog.google/innovation-and-ai/synthetic-public-note",
      ],
      ["https://OpenAI.com/index/synthetic-public-note", "https://openai.com/index/synthetic-public-note"],
      ["https://openai.com/research/synthetic-public-note", "https://openai.com/research/synthetic-public-note"],
      ["https://deepmind.google/blog/synthetic-public-note/", "https://deepmind.google/blog/synthetic-public-note"],
      ["https://huggingface.co/blog/synthetic-official-note", "https://huggingface.co/blog/synthetic-official-note"],
      [
        "https://platform.claude.com/docs/en/release-notes/overview#note-one",
        "https://platform.claude.com/docs/en/release-notes/overview#note-one",
      ],
      ["https://code.claude.com/docs/en/overview", "https://code.claude.com/docs/en/overview"],
      ["https://mistral.ai/news/synthetic-public-note/", "https://mistral.ai/news/synthetic-public-note"],
      ["https://arxiv.org/abs/2611.00001v1", "https://arxiv.org/abs/2611.00001v1"],
      ["https://arxiv.org/abs/2611.00001", "https://arxiv.org/abs/2611.00001"],
      [
        "https://www.nist.gov/news-events/news/2026/11/synthetic-public-note",
        "https://www.nist.gov/news-events/news/2026/11/synthetic-public-note",
      ],
      [
        "https://www.nist.gov/news-events/events/2026/11/synthetic-public-note",
        "https://www.nist.gov/news-events/events/2026/11/synthetic-public-note",
      ],
      ["https://www.anthropic.com/news/synthetic-public-note", "https://www.anthropic.com/news/synthetic-public-note"],
      [
        "https://www.anthropic.com/research/synthetic-public-note",
        "https://www.anthropic.com/research/synthetic-public-note",
      ],
      ["https://openai.com./index/synthetic-public-note", "https://openai.com/index/synthetic-public-note"],
      ["https://openai.com:443/index/synthetic-public-note", "https://openai.com/index/synthetic-public-note"],
      [
        "https://careersatdoordash.com/blog/synthetic-public-note/",
        "https://careersatdoordash.com/blog/synthetic-public-note",
      ],
      [
        "https://CareersAtDoorDash.com/blog/synthetic-public-note?utm_source=a",
        "https://careersatdoordash.com/blog/synthetic-public-note",
      ],
      [
        "https://geohot.github.io/blog/synthetic-public-note",
        "https://geohot.github.io/blog/synthetic-public-note",
      ],
      [
        "https://geohot.github.io/blog/jekyll/update/2026/12/01/synthetic-public-note.html",
        "https://geohot.github.io/blog/jekyll/update/2026/12/01/synthetic-public-note.html",
      ],
    ] as const;
    for (const [raw, canonical] of accepted) {
      expect(canonicalPublicEvidenceUrl(raw), raw).toBe(canonical);
      expect(evidenceHost(raw), raw).toBe(new URL(canonical).hostname);
    }
    expect(canonicalPublicEvidenceUrl("https://openai.com/index/synthetic-public-note?utm_source=a&fbclid=b")).toBe(
      "https://openai.com/index/synthetic-public-note",
    );
  });

  it("refuses query identity, redirects, short links, cdns, and non-official paths", () => {
    const refused = [
      "http://openai.com/index/synthetic-public-note",
      "https://user:pass@openai.com/index/synthetic-public-note",
      "https://openai.com:8443/index/synthetic-public-note",
      "https://127.0.0.1/index/synthetic-public-note",
      "https://169.254.169.254/latest/meta-data",
      "https://localhost/index/synthetic-public-note",
      "https://news.openai.com/index/synthetic-public-note",
      "https://openai.com.evil.example/index/synthetic-public-note",
      "https://www.openai.com/index/synthetic-public-note",
      "https://t.co/abc123",
      "https://bit.ly/abc123",
      "https://lh3.googleusercontent.com/a/b",
      "https://cdn.openai.com/index/synthetic-public-note",
      "https://openai.com/index/synthetic-public-note?id=1",
      "https://openai.com/index/synthetic-public-note?utm_source=a&id=1",
      "https://openai.com/business/customer-stories/example",
      "https://openai.com/business/learn/demo",
      "https://openai.com/ads/customers/example",
      "https://openai.com/index",
      "https://deepmind.google/blog",
      "https://deepmind.google/discover/synthetic-public-note",
      "https://huggingface.co/blog/SomeOrg/synthetic-post",
      "https://huggingface.co/some-org/synthetic-model",
      "https://huggingface.co/blog/feed.xml",
      "https://platform.claude.com/docs",
      "https://platform.claude.com/docs/en",
      "https://code.claude.com/login",
      "https://mistral.ai/about",
      "https://mistral.ai/news",
      "https://arxiv.org/pdf/2611.00001",
      "https://arxiv.org/abs/2611.00001.pdf",
      "https://export.arxiv.org/abs/2611.00001v1",
      "https://export.arxiv.org/api/query?id_list=2611.00001",
      "https://www.arxiv.org/abs/2611.00001v1",
      "https://nist.gov/news-events/news/2026/11/synthetic-public-note",
      "https://www.nist.gov/news/synthetic-public-note",
      "https://www.nist.gov/news-events/information%20technology/rss.xml",
      "https://anthropic.com/news/synthetic-public-note",
      "https://www.anthropic.com/research/team/alignment",
      "https://www.anthropic.com/news",
      "https://blog.google/only-one",
      "https://x.com/Example/status/1000000000000000001/photo/1",
      "https://x.com/i/web/status/1000000000000000001",
      "https://x.com/Example/status/1234",
      "https://x.com/A/status/123456789",
      "https://openai.com/index/synthetic-public-note#not a section",
      "https://openai.com/index/%2e%2e/research/synthetic-public-note",
      "https://openai.com/index/../research/synthetic-public-note",
      "https://example.org/post/1",
      "https://news.ycombinator.com/item?id=10000001",
      "https://news.ycombinator.com/item",
      "https://rjcorwin.github.io/blog/synthetic-public-note",
      "https://example.github.io/blog/jekyll/update/2026/12/01/synthetic-public-note.html",
      "https://github.io/blog/synthetic-public-note",
      "https://www.geohot.github.io/blog/synthetic-public-note",
      "https://geohot.github.io/blog",
      "https://geohot.github.io/blog/feed.xml",
      "https://geohot.github.io/blog/assets/main.css",
      "https://geohot.github.io/about/synthetic-public-note",
      "https://www.careersatdoordash.com/blog/synthetic-public-note",
      "https://careersatdoordash.com/blog",
      "https://careersatdoordash.com/jobs/synthetic-public-note",
      "https://careersatdoordash.com/blog/synthetic-public-note.html",
      "https://careersatdoordash.com/blog/synthetic-public-note?id=1",
      "https://example.org/blog/synthetic-public-note",
    ];
    for (const raw of refused) {
      expect(canonicalPublicEvidenceUrl(raw), raw).toBeNull();
      expect(evidenceHost(raw), raw).toBeNull();
    }
  });

  it("does not publish a refused url or copy connector text into the public record", () => {
    const decision = acceptVerified(
      JSON.stringify({
        kind: "verified-public-origins",
        schemaVersion: 1,
        items: [
          {
            evidenceUrl: "https://huggingface.co/blog/SomeOrg/synthetic-post",
            title: "合成公开标题一二",
            facts: ["这条事实是为测试新写的。"],
            sourceLabel: "合成来源",
            discoveredVia: "scys-private-bridge",
            verified: true,
            endorsement: false,
            sourcePublishedAt: {
              raw: null,
              year: null,
              month: null,
              day: null,
              time: null,
              timezone: null,
              certainty: "unknown",
            },
          },
        ],
      }),
      ACCEPTED_AT,
    );
    expect(decision.ok).toBe(true);
    if (!decision.ok) return;
    expect(decision.value.items).toEqual([]);
    expect(decision.value.refusals).toEqual([{ index: 0, reasons: ["evidence-url-refused"] }]);
    expect(decision.value.scheduled).toBe(false);
  });
});
