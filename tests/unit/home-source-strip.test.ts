import { describe, expect, it } from "vitest";
import { homeSourceChips } from "../../src/home/source-strip";
import { sourceStripHidden } from "../../src/home/search-visibility";
import { SOURCE_REGISTRY } from "../../src/data/sources/registry";

describe("homepage source strip", () => {
  it("puts collecting sources first and uses the compact status words", () => {
    const chips = homeSourceChips();
    expect(chips.map((chip) => `${chip.name} ${chip.state}`)).toEqual([
      "arXiv 定时采集",
      "NIST 定时采集",
      "OpenAI 定时采集",
      "Google DeepMind 定时采集",
      "Hugging Face 定时采集",
      "Claude 平台 定时采集",
      "Mistral 定时采集",
      "GitHub 定时采集",
      "Claude Code 定时采集",
      "HF 每日论文 定时采集",
      "NVIDIA 定时采集",
      "生财AI情报 未接入",
      "PyTorch Atom 不采集",
    ]);
    const collecting = SOURCE_REGISTRY.filter(
      (source) => source.channel === "native-public" && source.scheduled && source.enabled,
    );
    expect(chips.filter((chip) => chip.live).map((chip) => chip.id)).toEqual(collecting.map((source) => source.id));
    expect(chips.find((chip) => chip.id === "scys-private")?.live).toBe(false);
    expect(chips.find((chip) => chip.id === "github-pytorch-atom")?.live).toBe(false);
  });

  it("hides the strip only while a search query has text", () => {
    expect(sourceStripHidden("")).toBe(false);
    expect(sourceStripHidden("   ")).toBe(false);
    expect(sourceStripHidden("μ-Bench")).toBe(true);
  });
});
