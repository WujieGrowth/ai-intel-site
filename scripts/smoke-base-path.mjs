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
const aboutPath = path.join(outDir, "about", "index.html");
const backIssuesPath = path.join(outDir, "back-issues", "index.html");
const index = await readFile(indexPath, "utf8");
const archive = await readFile(archivePath, "utf8");
const about = await readFile(aboutPath, "utf8").catch(() => "");
const backIssues = await readFile(backIssuesPath, "utf8").catch(() => "");
const errors = [];

function expectIncludes(text, snippet, label) {
  if (!text.includes(snippet)) errors.push(`${label} missing ${snippet}`);
}

function expectAbsent(text, snippet, label) {
  if (text.includes(snippet)) errors.push(`${label} unexpectedly contains ${snippet}`);
}

function backIssueCatalog(items) {
  const history = JSON.parse(readFileSync("src/data/published/history.json", "utf8"));
  const health = JSON.parse(readFileSync("src/data/published/health.json", "utf8"));
  const window = items.filter(
    (item) => item?.demo === false && item?.status === "published" && item?.publication?.confirmed === true,
  );
  const liveIds = new Set(window.map((item) => item.id));
  const withheld = new Set();
  if (Array.isArray(health.quarantine)) {
    for (const row of health.quarantine) {
      if (row && typeof row.id === "string" && row.id.length > 0) withheld.add(row.id);
    }
  }
  const byId = new Map();
  if (Array.isArray(history.entries)) {
    for (const entry of history.entries) {
      if (entry && typeof entry.id === "string") byId.set(entry.id, entry);
    }
  }
  const rolled = [];
  const seen = new Set();
  for (const id of Array.isArray(history.ids) ? history.ids : []) {
    if (typeof id !== "string" || seen.has(id) || liveIds.has(id) || withheld.has(id)) continue;
    seen.add(id);
    const entry = byId.get(id);
    if (entry && typeof entry.sourceUrl === "string") rolled.push(entry);
  }
  return { window, rolled };
}

function escapeHtmlAttr(value) {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/** Same host and path rules as isOfficialNewsItem in src/lib/official-display-title.ts. */
function isOfficialNewsUrl(sourceUrl) {
  let url;
  try {
    url = new URL(sourceUrl.trim());
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  const host = url.hostname.toLowerCase().replace(/\.+$/, "").replace(/^www\./, "");
  const pathName = url.pathname;
  switch (host) {
    case "openai.com":
      if (pathName.includes("/customer-stories/") || pathName.startsWith("/business/learn") || pathName.startsWith("/ads/")) {
        return false;
      }
      return pathName.startsWith("/index/") || pathName.startsWith("/research/");
    case "deepmind.google":
      return pathName === "/blog" || pathName.startsWith("/blog/");
    case "github.blog":
      return pathName.startsWith("/changelog/");
    case "platform.claude.com":
      return pathName.split("/").includes("release-notes");
    case "code.claude.com":
      return pathName.split("/").includes("changelog");
    case "mistral.ai":
      return pathName === "/news" || pathName.startsWith("/news/");
    case "nist.gov":
      return true;
    case "developer.nvidia.com":
      return pathName === "/blog" || pathName.startsWith("/blog/");
    case "huggingface.co": {
      const parts = pathName.split("/").filter(Boolean);
      return parts[0] === "blog" && (parts[1] ?? "").toLowerCase() === "huggingface" && parts.length >= 3;
    }
    default:
      return false;
  }
}

function directoryNav(text) {
  const match = text.match(/<nav[^>]*aria-label="目录"[^>]*>[\s\S]*?<\/nav>/);
  return match?.[0] ?? "";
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
expectIncludes(index, 'href="/ai-intel-site/about/"', "footer about link");
if (!about) errors.push("missing about/index.html");
expectIncludes(about, ">本刊说明</h1>", "about title");
expectIncludes(about, "公开来源", "about public-source");
expectIncludes(about, "官方公开的元数据", "about official metadata");
expectIncludes(about, "另行核实的公开原文", "about verified originals");
expectIncludes(about, "新写的中文短句", "about written facts");
expectIncludes(about, "链回官方页面", "about backlinks");
expectIncludes(about, "scys", "about membership disclaimer");
expectIncludes(about, "不转载会员内容", "about no member republication");
expectIncludes(about, "优先级保持 P2", "about default priority");
expectIncludes(about, "买方或收入证据", "about buyer evidence");
expectIncludes(about, "保留原文给出的精度", "about date precision");
expectIncludes(about, "/ai-intel-site/archive/", "about archive link");
expectIncludes(about, "/ai-intel-site/rss.xml", "about rss link");
expectIncludes(about, "/ai-intel-site/favicon.svg", "about favicon");
expectIncludes(about, 'href="/ai-intel-site/about/"', "about footer link");
expectAbsent(about, 'href="/about/"', "unprefixed about href");
expectAbsent(about, 'href="/archive/"', "unprefixed about archive href");
expectAbsent(about, 'aria-current="page"', "about current nav item");
if (!backIssues) errors.push("missing back-issues/index.html");
expectIncludes(index, 'href="/ai-intel-site/back-issues/"', "footer back-issues link");
expectIncludes(archive, 'href="/ai-intel-site/back-issues/"', "archive back-issues link");
expectIncludes(backIssues, "<title>过刊", "back-issues title");
expectIncludes(backIssues, "已退出本窗的公开来源", "back-issues intro");
const catalog = backIssueCatalog(published);
const officialLinks = catalog.rolled.filter((entry) => isOfficialNewsUrl(entry.sourceUrl));
if (officialLinks.length === 0) errors.push("back-issues has no rolled-off official https link");
for (const entry of officialLinks) {
  expectIncludes(backIssues, `href="${escapeHtmlAttr(entry.sourceUrl)}"`, `back-issues official link ${entry.id}`);
}
if (catalog.rolled.some((entry) => entry.id === "arxiv-cs-2611-34920v1")) {
  expectIncludes(backIssues, "μ-Bench", "rolled-off display title");
}
expectIncludes(backIssues, 'rel="canonical" href="https://wujiegrowth.github.io/ai-intel-site/back-issues/"', "back-issues canonical");
expectAbsent(backIssues, "$μ$", "raw tex title");
expectAbsent(backIssues, "MUBENCH_RECORD", "test fixture name");
expectAbsent(backIssues, "演示数据", "back-issues demo banner");
expectAbsent(backIssues, "论文全文版权仍归作者或出版方", "back-issues analysis");
expectAbsent(backIssues, "nist-it-https-www-nist-gov-node-1923236", "future quarantine id");
expectAbsent(backIssues, "og:see_also", "back-issues single official meta");
expectAbsent(directoryNav(backIssues), "aria-current", "back-issues masthead current");
for (const item of catalog.window) {
  if (backIssues.includes(`data-id="${item.id}"`)) errors.push(`back-issues lists live window id ${item.id}`);
}
for (const [label, html] of [
  ["index", index],
  ["archive", archive],
  ["about", about],
  ["back-issues", backIssues],
]) {
  const nav = directoryNav(html);
  if (!nav) errors.push(`${label} missing directory nav`);
  expectIncludes(nav, ">最新<", `${label} nav latest`);
  expectIncludes(nav, ">归档<", `${label} nav archive`);
  expectIncludes(nav, ">RSS<", `${label} nav rss`);
  expectAbsent(nav, "本刊说明", `${label} nav colophon`);
  expectAbsent(nav, "过刊", `${label} nav back issues`);
  expectAbsent(nav, "/about/", `${label} nav about href`);
  expectAbsent(nav, "/back-issues/", `${label} nav back-issues href`);
  const links = nav.match(/<a\b/g) ?? [];
  if (links.length !== 3) errors.push(`${label} directory nav has ${links.length} links`);
}
expectIncludes(index, "按页查看归档", "paged archive link");
expectIncludes(index, "本窗简报", "digest name");
expectIncludes(index, "按来源日期排列", "digest lede");
expectAbsent(index, "最近 4 条", "retired four-item label");
expectAbsent(index, "查看本窗全部归档", "retired incomplete-window jump");
expectAbsent(index, "最新列表还没有已发布条目。", "retired latest empty copy");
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
if (coverIds.length !== feedIds.length || coverIds.join("\n") !== feedIds.join("\n")) {
  errors.push(`homepage digest (${coverIds.length}) does not match the RSS window (${feedIds.length})`);
}
if (feedIds.length > 0) expectIncludes(index, `本窗 ${feedIds.length} 条`, "window count");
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
const backIssueCandidates = [
  "src/pages/back-issues.astro",
  "src/pages/back-issues/index.astro",
];
const includeBackIssues = backIssueCandidates.some((file) => existsSync(file));
const visible = live.filter((item) => item.publication?.confirmed === true);
const expectedLocs = new Set([
  "https://wujiegrowth.github.io/ai-intel-site/",
  "https://wujiegrowth.github.io/ai-intel-site/archive/",
  ...(includeAbout ? ["https://wujiegrowth.github.io/ai-intel-site/about/"] : []),
  ...(includeBackIssues ? ["https://wujiegrowth.github.io/ai-intel-site/back-issues/"] : []),
  ...visible.map((item) => `https://wujiegrowth.github.io/ai-intel-site/items/${item.id}/`),
]);
if (!includeAbout && sitemap.includes("/about/")) errors.push("sitemap lists an about page that is not on this branch");
if (locs.length !== expectedLocs.size) errors.push(`sitemap has ${locs.length} urls, expected ${expectedLocs.size}`);
for (const loc of locs) {
  if (!loc.includes("/ai-intel-site/")) errors.push(`sitemap url missing public base: ${loc}`);
  if (!expectedLocs.has(loc)) errors.push(`unexpected sitemap url ${loc}`);
}
if (sitemap.includes("<priority>") || sitemap.includes("<changefreq>") || sitemap.includes("<lastmod>")) {
  errors.push("sitemap invents priority, change frequency, or last modified");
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
