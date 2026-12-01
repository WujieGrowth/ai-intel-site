import { huggingfacePost } from "../../collect/select";
import { formatSourceDate } from "../../contract/dates";
import { formatPriority } from "../../contract/format";
import type { Priority, PublicItem, SourcePublishedAt } from "../../contract/types";
import { displaySourceLine } from "../feed/source-display";
import { releaseNoteSectionTitle } from "../../lib/release-note-title";

/** Used when a record has no editorial judgment of its own. */
export const NO_ANALYSIS = "本站未对该条做交叉核验";

const MUBENCH_ID = "arxiv-cs-2611-34920v1";

/** Approved editorial note for the locked detail mockup. Not a template. */
const MUBENCH_INFERENCES = [
  "从标题与主题看，这是面向共享交互语音代理的多用户任务完成基准，评测对象是语音交互代理，而不是通用文本模型榜单。",
  "元数据中未见任务规模、数据许可或官方代码仓，因此还不能判断能否复现，也不能作为采购或选型依据。",
  "在只有一条来源、证据等级为观察记录的情况下，优先级保持 P2。",
];

const MUBENCH_ANALYSIS = [
  "语音代理评测如果从单用户指令转向共享场景中的多用户任务完成，说明交互评测口径在扩展，值得作为一条研究信号记下。",
  "建议先打开原文，核对摘要、数据与代码是否公开，再决定是否跟进。",
];

const FACT_LABELS = ["作者", "出处", "来源时间", "许可", "核验范围"] as const;

export type FactLabel = (typeof FACT_LABELS)[number];

export interface DetailFact {
  label: FactLabel;
  value: string;
}

export interface DetailModel {
  title: string;
  titleLang?: "en";
  crumb: string;
  sourceName: string;
  kickerTime: string;
  timeDatetime: string | null;
  publicId: string;
  subline: string;
  sourceUrl: string;
  host: string;
  priority: Priority;
  evidenceGrade: string;
  facts: DetailFact[];
  inferences: string[];
  analysis: string[];
  coverageNote: string;
}

const SHANGHAI_OFFSET_MINUTES = 8 * 60;

const TEX_MACROS: Record<string, string> = {
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  epsilon: "ε",
  varepsilon: "ε",
  zeta: "ζ",
  eta: "η",
  theta: "θ",
  iota: "ι",
  kappa: "κ",
  lambda: "λ",
  mu: "μ",
  nu: "ν",
  xi: "ξ",
  pi: "π",
  rho: "ρ",
  sigma: "σ",
  tau: "τ",
  phi: "φ",
  varphi: "φ",
  chi: "χ",
  psi: "ψ",
  omega: "ω",
  Gamma: "Γ",
  Delta: "Δ",
  Theta: "Θ",
  Lambda: "Λ",
  Xi: "Ξ",
  Pi: "Π",
  Sigma: "Σ",
  Phi: "Φ",
  Psi: "Ψ",
  Omega: "Ω",
  infty: "∞",
  cdot: "·",
  times: "×",
  leq: "≤",
  geq: "≥",
  neq: "≠",
  ldots: "…",
  dots: "…",
  pm: "±",
  to: "→",
  rightarrow: "→",
};

export interface ShanghaiClock {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

/**
 * Convert a complete source clock to Asia/Shanghai.
 * Date-only, missing-year, and unknown values stay null so the display cannot invent a time.
 */
export function shanghaiClock(date: SourcePublishedAt): ShanghaiClock | null {
  if (date.certainty !== "complete") return null;
  if (
    date.year === null ||
    date.month === null ||
    date.day === null ||
    date.time === null ||
    date.timezone === null
  ) {
    return null;
  }
  const offset = offsetMinutes(date.timezone);
  if (offset === null) return null;
  const [hourText, minuteText] = date.time.split(":");
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return null;
  const utc = Date.UTC(date.year, date.month - 1, date.day, hour, minute) - offset * 60_000;
  const shifted = new Date(utc + SHANGHAI_OFFSET_MINUTES * 60_000);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
}

/** Build-time TeX to Unicode for this page. Leaves titles without math untouched. */
export function texToUnicode(input: string): string {
  let text = input;
  text = text.replace(/\\(?:text|mathrm|mathbf|mathit|operatorname)\{([^}]*)\}/g, "$1");
  text = text.replace(/\\[,:; ]/g, " ");
  text = text.replace(/\\!/g, "");
  text = text.replace(/\\([A-Za-z]+)/g, (full, name: string) => TEX_MACROS[name] ?? full);
  text = text.replace(/\$\$([\s\S]+?)\$\$/g, "$1");
  text = text.replace(/\$([^$]+)\$/g, "$1");
  text = text.replace(/\\\(([^)]*)\\\)/g, "$1");
  text = text.replace(/\\\[([\s\S]*?)\\\]/g, "$1");
  text = text.replace(/[$]/g, "");
  text = text.replace(/[{}]/g, "");
  return text.replace(/[ \t]+/g, " ").trim();
}

export function sourceHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

export function evidenceGrade(priority: Priority): string {
  return formatPriority(priority).replace(/^P[012]\s·\s/, "");
}

export function crumbLabel(title: string): string {
  const head = title.split(/\s*(?:[:：]|—|–)\s*/)[0]?.trim() ?? title;
  if (head.length > 0 && head.length <= 48 && head.length < title.length) return head;
  return title;
}

export function buildDetailBrief(item: PublicItem): DetailModel {
  const title = texToUnicode(releaseNoteSectionTitle(item) ?? item.title);
  const clock = shanghaiClock(item.sourcePublishedAt);
  const arxiv = arxivIdentity(item);
  const documentId = arxiv?.display ?? urlAnchor(item.sourceUrl);
  const publicId = documentId ?? item.id;
  const topics = item.topics.filter((topic) => topic !== publicId);
  return {
    title,
    titleLang: /[\u4e00-\u9fff]/.test(title) ? undefined : "en",
    crumb: crumbLabel(title),
    sourceName: displaySourceLine(item.sourceName, item.sourceUrl),
    kickerTime: kickerTime(item.sourcePublishedAt, clock),
    timeDatetime: timeDatetime(item.sourcePublishedAt, clock),
    publicId,
    subline: [...topics, ...(documentId && documentId !== title ? [documentId] : [])].join(" · "),
    sourceUrl: item.sourceUrl,
    host: sourceHost(item.sourceUrl),
    priority: item.priority,
    evidenceGrade: evidenceGrade(item.priority),
    facts: [
      { label: "作者", value: authorsOf(item) },
      { label: "出处", value: venueOf(item, arxiv) },
      { label: "来源时间", value: factTime(item.sourcePublishedAt, clock) },
      { label: "许可", value: licenseOf(item) },
      { label: "核验范围", value: verificationOf(item) },
    ],
    inferences: inferencesOf(item, title),
    analysis: analysisOf(item),
    coverageNote: coverageNote(item),
  };
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function offsetMinutes(timezone: string): number | null {
  if (timezone === "Z" || timezone === "UTC" || timezone === "GMT") return 0;
  if (timezone === "Asia/Shanghai" || timezone === "Asia/Chongqing" || timezone === "Asia/Harbin") {
    return SHANGHAI_OFFSET_MINUTES;
  }
  const match = timezone.match(/^([+-])(\d{2}):(\d{2})$/);
  if (!match) return null;
  const sign = match[1] === "-" ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3]));
}

function zoneLabel(timezone: string | null): string {
  if (timezone === null) return "时区未知";
  if (timezone === "Z" || timezone === "UTC" || timezone === "GMT" || timezone === "+00:00") return "UTC";
  if (timezone === "Asia/Shanghai") return "上海时间";
  const match = timezone.match(/^([+-])(\d{2}):(\d{2})$/);
  if (!match) return timezone;
  const hours = Number(match[2]);
  const minutes = Number(match[3]);
  const minuteText = minutes === 0 ? "" : `:${pad(minutes)}`;
  return `UTC${match[1]}${hours}${minuteText}`;
}

function kickerTime(date: SourcePublishedAt, clock: ShanghaiClock | null): string {
  if (date.certainty === "complete" && clock) {
    return `${clock.month}月${clock.day}日 ${pad(clock.hour)}:${pad(clock.minute)} · 上海时间`;
  }
  if ((date.certainty === "date-only" || date.certainty === "time-unknown") && date.month !== null && date.day !== null) {
    const note = date.certainty === "date-only" ? "仅日期" : "时刻未知";
    return `${date.month}月${date.day}日 · ${note}`;
  }
  if (date.certainty === "year-missing") return "缺少年份 · 未补全";
  if (date.certainty === "complete") return "来源时刻未能换算到上海时间";
  return "来源时间未知";
}

function timeDatetime(date: SourcePublishedAt, clock: ShanghaiClock | null): string | null {
  if (date.certainty === "complete" && date.raw && /^\d{4}-\d{2}-\d{2}T/.test(date.raw)) return date.raw;
  if (date.certainty === "complete" && clock) {
    return `${clock.year}-${pad(clock.month)}-${pad(clock.day)}T${pad(clock.hour)}:${pad(clock.minute)}:00+08:00`;
  }
  if (
    (date.certainty === "date-only" || date.certainty === "time-unknown") &&
    date.year !== null &&
    date.month !== null &&
    date.day !== null
  ) {
    return `${date.year}-${pad(date.month)}-${pad(date.day)}`;
  }
  return null;
}

function factTime(date: SourcePublishedAt, clock: ShanghaiClock | null): string {
  if (date.certainty === "complete" && clock && date.month !== null && date.day !== null && date.time !== null) {
    const shanghai = `${clock.year}-${pad(clock.month)}-${pad(clock.day)} ${pad(clock.hour)}:${pad(clock.minute)} 上海时间`;
    const original = `${date.month}月${date.day}日 ${date.time} ${zoneLabel(date.timezone)}`;
    return `${shanghai}（原文 ${original}）`;
  }
  return formatSourceDate(date);
}

interface ArxivIdentity {
  display: string;
  number: string;
  version: string | null;
}

function arxivIdentity(item: PublicItem): ArxivIdentity | null {
  const fromUrl = item.sourceUrl.match(/arxiv\.org\/(?:abs|pdf|html)\/(\d{4}\.\d{4,5})(v\d+)?/i);
  if (fromUrl) return arxivParts(fromUrl[1] ?? "", fromUrl[2] ?? null);
  const fromId = item.id.match(/(\d{4})-(\d{4,5})(v\d+)?/);
  if (!fromId || !item.sourceUrl.includes("arxiv.org")) return null;
  return arxivParts(`${fromId[1]}.${fromId[2]}`, fromId[3] ?? null);
}

function arxivParts(number: string, version: string | null): ArxivIdentity | null {
  if (!number) return null;
  return { display: `arXiv:${number}${version ?? ""}`, number, version };
}

function urlAnchor(url: string): string | null {
  try {
    const hash = new URL(url).hash.replace(/^#/, "");
    if (!hash) return null;
    return decodeURIComponent(hash);
  } catch {
    return null;
  }
}

function huggingfaceOrg(url: string): string | null {
  const match = url.match(/^https:\/\/huggingface\.co\/blog\/([^/?#]+)\/[^/?#]+\/?$/);
  return match?.[1] ?? null;
}

/** Personal Hugging Face blog posts. The official `huggingface` org path is not one of them. */
function communityOrgOf(item: PublicItem): string | null {
  const post = huggingfacePost(item.sourceUrl);
  if (post?.kind === "official") return null;
  if (post?.kind === "community") return post.org;
  if (!item.sourceName.includes("社区")) return null;
  return huggingfaceOrg(item.sourceUrl);
}

function shownSource(item: PublicItem): string {
  return displaySourceLine(item.sourceName, item.sourceUrl);
}

function authorsOf(item: PublicItem): string {
  const line = item.facts.find((fact) => /^作者[:：]/.test(fact));
  const names = line?.replace(/^作者[:：]\s*/, "").trim() ?? "";
  if (names && names !== "来源未提供") return names.replace(/、/g, ", ");
  const org = communityOrgOf(item);
  if (org) return `社区标识 ${org}（来自网址，不是官方实名）`;
  return "来源未提供";
}

function venueOf(item: PublicItem, arxiv: ArxivIdentity | null): string {
  if (arxiv) {
    const version = arxiv.version ? `，版本 ${arxiv.version}` : "";
    return `arXiv 预印本，编号 ${arxiv.number}${version}`;
  }
  const host = sourceHost(item.sourceUrl);
  if (host === "nist.gov" || host.endsWith(".nist.gov")) return "NIST 公开供稿";
  if (host === "platform.claude.com") {
    if (releaseNoteSectionTitle(item)) return "Claude 平台发布说明";
    const anchor = urlAnchor(item.sourceUrl);
    return anchor ? `Claude 平台发布说明，锚点 ${anchor}` : "Claude 平台发布说明";
  }
  if (host === "x.com") return `${shownSource(item)} 官方账号上的公开帖`;
  if (host === "blog.google") return "Google 官方博客";
  const org = communityOrgOf(item);
  if (org) return `Hugging Face 博客社区帖，标识 ${org}`;
  const name = shownSource(item);
  const topic = item.topics.find((entry) => entry !== "公开来源");
  return topic ? `${name}（${topic}）` : name;
}

function licenseOf(item: PublicItem): string {
  const host = sourceHost(item.sourceUrl);
  if (host === "arxiv.org") return "条目元数据来自 arXiv 公开记录；论文全文版权仍归作者或出版方";
  if (host === "nist.gov" || host.endsWith(".nist.gov")) {
    return "条目元数据来自 NIST 公开供稿。由美国联邦政府雇员完成的作品通常属于公有领域。";
  }
  if (host === "x.com" || host === "blog.google") return "只保存已核实的公开原文的标题与链接；全文版权仍归原发布方。";
  if (host === "platform.claude.com") {
    return "条目来自 Claude 平台公开的产品与 API 发布说明。说明正文未转载，版权归原发布方。";
  }
  return `只保存 ${shownSource(item)} 的标题、时间和官方链接。全文未转载，版权归原发布方。`;
}

function verificationOf(item: PublicItem): string {
  const warnings = item.coverage.warnings;
  if (warnings.length === 1 && warnings[0] === "只核过这一条来源记录，没有对照其他来源。") {
    return "只核验过这一条来源记录，未读取全文，也未对照其他来源";
  }
  if (warnings.some((warning) => warning.includes("公开原文"))) {
    return "只核验过这一条公开原文，未对照其他来源";
  }
  if (item.coverage.examinedCount === 1) return "只核验过这一条来源记录，未对照其他来源";
  return `检视 ${item.coverage.examinedCount} 条，其中 ${item.coverage.completeCount} 条有完整来源。`;
}

function coverageNote(item: PublicItem): string {
  const warning = item.coverage.warnings
    .map((line) => line.replace(/没有把会员摘要当作事实。?/g, "没有把未公开摘要当作事实。"))
    .map((line) => line.replace(/生财AI情报|生财/g, ""))
    .filter((line) => line.trim().length > 0 && !/会员/.test(line))
    .join("");
  return `覆盖：完成 ${item.coverage.completeCount} / 检视 ${item.coverage.examinedCount}。${warning}`;
}

function isGenericDisclaimer(line: string): boolean {
  return /仅凭这条元数据|仅凭公开原文，不能判断买方|买方、付款、交付或可复现性|没有买方或付款/.test(line);
}

function isPolicyPad(line: string): boolean {
  return /会员|生财|收入预测|规则说明/.test(line);
}

function isCollectorAnalysis(text: string): boolean {
  return text.startsWith("规则说明：") || text.includes("不是会员内容") || text.includes("生财");
}

function subjectOf(title: string): string {
  const parts = title.split(/\s*[:：]\s*/);
  const rest = parts.slice(1).join("：").trim();
  if (parts.length > 1 && rest.length >= 8) return rest;
  return title;
}

function readingLine(item: PublicItem, title: string): string {
  const host = sourceHost(item.sourceUrl);
  const topics = item.topics.filter((topic) => topic !== "预印本" && topic !== "公开来源");
  const subject = subjectOf(title);
  if (host === "arxiv.org") {
    const where = topics.length > 0 ? `，主题落在${topics.join("、")}` : "";
    return `从标题与主题看，这篇预印本处理的是「${subject}」${where}。仅凭标题不能确认方法或结果是否成立。`;
  }
  if (host === "platform.claude.com") {
    const section = releaseNoteSectionTitle(item);
    if (section) {
      return `从标题看，「${section}」是原文里的小节锚点，不是整月说明的总题。说明正文没有入库，因此不能据此判断具体变更。`;
    }
    return `从标题看，「${title}」只标出发布说明的日期，没有写出具体变更。不能据此判断哪个接口发生了变化。`;
  }
  if (host === "nist.gov" || host.endsWith(".nist.gov")) {
    return `从标题看，这是 NIST 公开供稿中的「${title}」。供稿没有收录正文，因此不能判断文件是征求意见、草案还是已经发布。`;
  }
  const org = communityOrgOf(item);
  if (org) {
    return `从标题看，这是社区帖「${title}」，网址里的作者标识是 ${org}。它不是平台官方公告，标题里的做法也不能当成平台推荐。`;
  }
  if (host === "x.com") {
    return `从标题看，这是 ${shownSource(item)} 发出的公开帖「${title}」。没有核对帖内视频或后续回复，不能把标题写成已经证实的主张。`;
  }
  if (host === "blog.google") {
    return `从标题看，这是 Google 官方博客的「${title}」。博客正文里的能力和价格没有记进这条记录，不能外推。`;
  }
  const where = topics.length > 0 ? `主题为${topics.join("、")}。` : "";
  return `从标题看，这是 ${shownSource(item)} 的公开条目「${title}」。${where}正文没有入库，不能确认标题里的主张是否已经落地。`;
}

function gapLine(item: PublicItem, title: string): string {
  const host = sourceHost(item.sourceUrl);
  const name = crumbLabel(title);
  if (host === "arxiv.org") {
    return `「${name}」的元数据中未见任务规模、数据许可或官方代码仓，因此还不能判断能否复现，也不能作为采购或选型依据。`;
  }
  if (host === "platform.claude.com") {
    const anchor = urlAnchor(item.sourceUrl);
    return anchor
      ? `原文锚点「${anchor}」只标明位置。没有第二份记录可以对照，因此不能判断这个锚点对应的行为是否值得跟进。`
      : "没有第二份记录可以对照，因此不能判断这条发布说明是否值得跟进。";
  }
  return `目前公开记录里只有这一条 ${shownSource(item)} 来源，没有另一处可以对照，因此不能把标题中的主张当成已经核实的结论。`;
}

function specificStatements(item: PublicItem): string[] {
  const fromInferences = item.inferences
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !isGenericDisclaimer(line) && !isPolicyPad(line));
  if (fromInferences.length > 0) return fromInferences;
  return item.facts
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && isUsefulLooseFact(line, item) && !isPolicyPad(line));
}

function isUsefulLooseFact(line: string, item: PublicItem): boolean {
  if (/^标题[:：]/.test(line) || /^作者[:：]/.test(line) || /^来源页[:：]/.test(line)) return false;
  if (line.includes(item.sourceUrl) || line.includes("https://") || line.includes("http://")) return false;
  if (line === item.title || line === texToUnicode(item.title)) return false;
  return true;
}

function shortGrade(priority: Priority): string {
  if (priority === "P0") return "有具体交付和验证路径";
  if (priority === "P1") return "可检验路径仍有缺口";
  return "观察记录";
}

function unique(lines: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

function inferencesOf(item: PublicItem, title: string): string[] {
  if (item.id === MUBENCH_ID) return [...MUBENCH_INFERENCES];
  const signals = specificStatements(item);
  const lines: string[] = [];
  const titleKey = title.slice(0, Math.min(12, title.length));
  const mentionsItem = signals.some((line) => titleKey.length > 0 && line.includes(titleKey));
  if (!mentionsItem) lines.push(readingLine(item, title));
  if (signals.length > 0) lines.push(...signals);
  else lines.push(gapLine(item, title));
  if (item.coverage.examinedCount <= 1) {
    lines.push(`在只有一条来源、证据等级为${shortGrade(item.priority)}的情况下，优先级保持 ${item.priority}。`);
  }
  return unique(lines);
}

function analysisOf(item: PublicItem): string[] {
  if (item.id === MUBENCH_ID) return [...MUBENCH_ANALYSIS];
  if (isCollectorAnalysis(item.analysis)) return [NO_ANALYSIS];
  const kept = item.analysis
    .split(/(?<=。)/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && !isPolicyPad(part));
  if (kept.length === 0) return [NO_ANALYSIS];
  return kept;
}
