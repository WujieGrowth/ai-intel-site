import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const outDir = await mkdtemp(path.join(tmpdir(), "shijie-base-"));
const astroBin = path.join(process.cwd(), "node_modules", ".bin", "astro");
const build = spawnSync(astroBin, ["build", "--outDir", outDir], {
  cwd: process.cwd(),
  env: { ...process.env, PUBLIC_BASE_PATH: "/ai-intel-site/" },
  encoding: "utf8",
});

if (build.status !== 0) {
  console.error(build.stdout);
  console.error(build.stderr);
  await rm(outDir, { recursive: true, force: true });
  process.exit(build.status ?? 1);
}

const indexPath = path.join(outDir, "index.html");
const archivePath = path.join(outDir, "archive", "index.html");
const index = await readFile(indexPath, "utf8");
const archive = await readFile(archivePath, "utf8");
const errors = [];

function expectIncludes(text, snippet, label) {
  if (!text.includes(snippet)) errors.push(`${label} missing ${snippet}`);
}

function expectAbsent(text, snippet, label) {
  if (text.includes(snippet)) errors.push(`${label} unexpectedly contains ${snippet}`);
}

function linkedItemIds(text) {
  const ids = [];
  const seen = new Set();
  for (const match of text.matchAll(/\/ai-intel-site\/items\/([^/]+)\//g)) {
    if (seen.has(match[1])) continue;
    seen.add(match[1]);
    ids.push(match[1]);
  }
  return ids;
}

const published = JSON.parse(readFileSync("src/data/published/items.json", "utf8"));
const live = published.filter((item) => item.demo === false && item.status === "published");
if (live.length === 0) errors.push("published dataset is empty");
expectIncludes(index, "/ai-intel-site/", "index");
expectIncludes(index, "/ai-intel-site/archive/", "index archive link");
expectIncludes(index, "/ai-intel-site/favicon.svg", "favicon");
expectIncludes(index, "生财AI情报未接入", "bridge disclosure");
expectIncludes(index, "查看本窗全部归档", "archive jump");
expectIncludes(index, "data-source-status", "source strip");
expectIncludes(index, "定时采集", "collector status");
expectIncludes(index, "PyTorch Atom", "idle source");
expectAbsent(index, "定时公开采集", "old collector status");
expectAbsent(index, "最新列表只展示 4 条", "homepage limit note");
expectIncludes(index, "application/rss+xml", "rss autodiscovery");
expectIncludes(index, "/ai-intel-site/rss.xml", "rss href");
expectIncludes(index, "/ai-intel-site/sitemap.xml", "sitemap link");
expectIncludes(index, 'rel="canonical" href="https://wujiegrowth.github.io/ai-intel-site/"', "home canonical");
expectIncludes(index, 'property="og:url" content="https://wujiegrowth.github.io/ai-intel-site/"', "home og url");
expectIncludes(index, 'name="twitter:card"', "home twitter card");
expectAbsent(index, "og:see_also", "home official item link");
expectAbsent(index, "https://example.com", "home placeholder origin");
expectIncludes(archive, 'rel="canonical" href="https://wujiegrowth.github.io/ai-intel-site/archive/"', "archive canonical");
expectIncludes(archive, 'property="og:url" content="https://wujiegrowth.github.io/ai-intel-site/archive/"', "archive og url");
expectAbsent(archive, "og:see_also", "archive official item link");
expectAbsent(index, "演示数据", "demo banner");
expectAbsent(index, "合成示例", "synthetic claim");
expectAbsent(index, "示例来源均指向 example.com", "fake source footer");
expectAbsent(index, "demo-retracted-revenue-claim", "index retracted id");
expectAbsent(index, "demo-p0-batch-api", "demo id");
expectAbsent(index, "已撤下的示例", "index retracted title");
expectAbsent(index, 'href="/archive/"', "unprefixed archive href");
expectAbsent(index, 'src="/_astro/', "unprefixed asset");
expectAbsent(index, 'href="/_astro/', "unprefixed stylesheet");
expectIncludes(archive, "没有找到相符的条目", "filter zero copy");
expectAbsent(archive, "没有同时符合当前主题与优先级的示例", "retired filter copy");
expectAbsent(archive, "demo-retracted-revenue-claim", "archive retracted id");

const rssPath = path.join(outDir, "rss.xml");
const rss = await readFile(rssPath, "utf8").catch(() => "");
if (!rss) errors.push("missing rss.xml");
expectIncludes(rss, "<?xml", "rss xml");
expectIncludes(rss, "https://wujiegrowth.github.io/ai-intel-site/", "rss absolute link");
expectAbsent(rss, "demo-p0-batch-api", "rss demo id");
expectAbsent(rss, "demo-retracted-revenue-claim", "rss retracted id");
if (live[0]) expectIncludes(rss, `/ai-intel-site/items/${live[0].id}/`, "rss item link");
const coverIds = linkedItemIds(index);
const feedIds = linkedItemIds(rss);
if (live.length >= 4 && coverIds.length !== 4) errors.push(`homepage cover has ${coverIds.length} items`);
if (coverIds.length === 0 || feedIds.slice(0, coverIds.length).join("\n") !== coverIds.join("\n")) {
  errors.push("homepage cover does not match the leading RSS items");
}
const cover = live.find((item) => item.id === coverIds[0]);
if (cover) expectIncludes(index, cover.title.slice(0, 12), "latest title");

const sitemapPath = path.join(outDir, "sitemap.xml");
const sitemap = await readFile(sitemapPath, "utf8").catch(() => "");
if (!sitemap) errors.push("missing sitemap.xml");
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1] ?? "");
const aboutCandidates = [
  "src/pages/about.astro",
  "src/pages/about/index.astro",
  "src/pages/about.md",
  "src/pages/about/index.md",
];
const includeAbout = aboutCandidates.some((file) => existsSync(file));
const visible = live.filter((item) => item.publication?.confirmed === true);
const expectedLocs = new Set([
  "https://wujiegrowth.github.io/ai-intel-site/",
  "https://wujiegrowth.github.io/ai-intel-site/archive/",
  ...(includeAbout ? ["https://wujiegrowth.github.io/ai-intel-site/about/"] : []),
  ...visible.map((item) => `https://wujiegrowth.github.io/ai-intel-site/items/${item.id}/`),
]);
if (!includeAbout && sitemap.includes("/about/")) errors.push("sitemap lists an about page that is not on this branch");
if (locs.length !== expectedLocs.size) errors.push(`sitemap has ${locs.length} urls, expected ${expectedLocs.size}`);
for (const loc of locs) {
  if (!loc.includes("/ai-intel-site/")) errors.push(`sitemap url missing public base: ${loc}`);
  if (!expectedLocs.has(loc)) errors.push(`unexpected sitemap url ${loc}`);
}
if (sitemap.includes("<priority>") || sitemap.includes("<changefreq>")) {
  errors.push("sitemap invents priority or change frequency");
}
expectAbsent(sitemap, "demo-p0-batch-api", "sitemap demo id");
expectAbsent(sitemap, "demo-retracted-revenue-claim", "sitemap retracted id");
if (visible[0]?.analysis) expectAbsent(sitemap, visible[0].analysis, "sitemap article text");

const detailDir = path.join(outDir, "items");
let details = [];
try {
  details = await readdir(detailDir);
} catch {
  errors.push("missing detail directory");
}
if (details.includes("demo-retracted-revenue-claim") || details.includes("demo-p0-batch-api")) {
  errors.push("demo detail was built");
}
if (live[0]) {
  const detail = await readFile(path.join(detailDir, live[0].id, "index.html"), "utf8");
  const detailUrl = `https://wujiegrowth.github.io/ai-intel-site/items/${live[0].id}/`;
  expectIncludes(detail, "已核事实", "facts");
  expectIncludes(detail, "推断", "inferences");
  expectIncludes(detail, "原分析", "analysis");
  expectIncludes(detail, live[0].sourceUrl, "source link");
  expectIncludes(detail, `rel="canonical" href="${detailUrl}"`, "detail canonical");
  expectIncludes(detail, `property="og:url" content="${detailUrl}"`, "detail og url");
  expectIncludes(detail, `property="og:see_also" content="${live[0].sourceUrl}"`, "detail official link");
  expectIncludes(detail, 'name="twitter:url"', "detail twitter url");
}

if (errors.length > 0) {
  console.error(errors.join("\n"));
  await rm(outDir, { recursive: true, force: true });
  process.exit(1);
}

await rm(outDir, { recursive: true, force: true });
console.log("smoke-base-path: ok");
