import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isImportOnlyPath, pushNeedsFullCollect } from "../../scripts/publish-scope.mjs";

const script = join(import.meta.dirname, "../../scripts/publish-scope.mjs");

describe("publish collect scope", () => {
  it("skips a full collect only when every path is reviewed inbound or published data", () => {
    expect(pushNeedsFullCollect(["inbound/verified/2026-12-01.json"])).toBe(false);
    expect(pushNeedsFullCollect(["src/data/published/items.json", "src/data/published/history.json"])).toBe(false);
    expect(
      pushNeedsFullCollect(["inbound/verified/2026-12-01.json", "src/data/published/site.json"]),
    ).toBe(false);
    expect(pushNeedsFullCollect(["inbound/verified/2026-12-01.json", "README.md"])).toBe(true);
    expect(pushNeedsFullCollect(["src/collect/run.ts"])).toBe(true);
    expect(pushNeedsFullCollect(["inbound/other.json"])).toBe(true);
    expect(pushNeedsFullCollect([])).toBe(true);
    expect(pushNeedsFullCollect(["", "  "])).toBe(true);
    expect(isImportOnlyPath("../inbound/verified/2026-12-01.json")).toBe(false);
    expect(isImportOnlyPath("/inbound/verified/2026-12-01.json")).toBe(false);
  });

  it("reads a diff from stdin without collecting", () => {
    const skipped = spawnSync(process.execPath, [script], {
      input: "inbound/verified/2026-12-01.json\nsrc/data/published/items.json\n",
      encoding: "utf8",
    });
    expect(skipped.status).toBe(0);
    expect(skipped.stdout).toBe("false\n");
    const needed = spawnSync(process.execPath, [script], {
      input: "src/pages/index.astro\n",
      encoding: "utf8",
    });
    expect(needed.status).toBe(0);
    expect(needed.stdout).toBe("true\n");
  });
});
