import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

function read(path: string): string {
  return readFileSync(join(root, path), "utf8");
}

describe("本刊说明", () => {
  const page = read("src/pages/about.astro");
  const footer = read("src/components/chrome/SiteFooter.astro");
  const header = read("src/components/chrome/SiteHeader.astro");

  it("states the public-source rules in Simplified Chinese", () => {
    expect(page).toContain("本刊说明");
    expect(page).toContain("面向公众的公开来源期刊");
    expect(page).toContain("官方公开的元数据");
    expect(page).toContain("另行核实的公开原文");
    expect(page).toContain("新写的中文短句");
    expect(page).toContain("链回官方页面");
    expect(page).toContain("生财（scys）");
    expect(page).toContain("不转载会员内容");
    expect(page).toContain("没有买方或收入证据时，优先级保持 P2");
    expect(page).toContain("来源日期保留原文给出的精度");
    expect(page).toContain('current="about"');
    expect(page).not.toContain("set:html");
  });

  it("is linked from the footer and stays out of the primary nav", () => {
    expect(footer).toContain('withBase("about/")');
    expect(footer).toContain(">本刊说明</a>");
    const nav = header.match(/<nav aria-label="目录">[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(nav).toContain(">最新</a>");
    expect(nav).toContain(">归档</a>");
    expect(nav).toContain(">RSS</a>");
    expect(nav.match(/<a\b/g)).toHaveLength(3);
    expect(header).not.toContain("本刊说明");
    expect(header).not.toContain("about/");
  });
});

describe("docs match the sources enabled on main", () => {
  const readme = read("README.md");
  const contract = read("CONTRACT.md");
  const handoff = read("docs/verified-public-handoff.md");
  const description = (JSON.parse(read("package.json")) as { description: string }).description;

  it("lists the scheduled collectors and keeps PyTorch off", () => {
    for (const name of ["arXiv", "NIST", "OpenAI", "Google DeepMind", "Hugging Face", "Mistral"]) {
      expect(readme).toContain(name);
      expect(contract).toContain(name);
    }
    expect(readme).toContain("Claude 平台");
    expect(contract).toContain("Claude platform release notes");
    expect(readme).toContain("PyTorch GitHub Atom 保持关闭");
    expect(contract).toContain("PyTorch GitHub Atom stays disabled");
    expect(contract).not.toContain("Scheduled collectors are arXiv and NIST only");
    expect(description).toContain("PyTorch 关闭");
    expect(description).toContain("生财桥未接入");
    expect(description).not.toContain("arXiv 与 NIST 的公开来源");
    for (const doc of [readme, contract, handoff]) {
      expect(doc).not.toContain("github.blog");
      expect(doc).not.toContain("Daily Papers");
      expect(doc).not.toContain("nvidia.com");
    }
  });

  it("distinguishes official and community Hugging Face labels", () => {
    expect(readme).toContain("/blog/huggingface/<一篇>");
    expect(readme).toContain("Hugging Face 社区");
    expect(contract).toContain("/blog/huggingface/<slug>");
    expect(contract).toContain("Hugging Face 社区");
    expect(contract).toContain("still accepts only `/blog/<slug>`");
    expect(handoff).toContain("本交接只接受 `/blog/<一篇>`");
    expect(handoff).toContain("标为「Hugging Face 社区」");
    expect(readme).toContain("定时采集不抓它");
    expect(contract).toContain("`code.claude.com` is a verified-citation host only, not a scheduled collector");
  });
});
