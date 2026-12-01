import type { SourcePublishedAt } from "../../contract/types";

/** Locked archive page size. The published window stays the current window. */
export const ARCHIVE_PAGE_SIZE = 20;

const WEEKDAYS = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"] as const;
const OFFSET = /^[+-](?:0\d|1[0-4]):[0-5]\d$/;
const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;

const TOPIC_ORDER = [
  "预印本",
  "语言",
  "人工智能",
  "机器学习",
  "发布说明",
  "研究",
  "模型",
  "新闻",
  "标准",
  "公开帖",
  "官方博客",
] as const;

const TOPIC_RANK = new Map<string, number>(TOPIC_ORDER.map((topic, index) => [topic, index]));

const MATH_COMMANDS: Record<string, string> = {
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  epsilon: "ε",
  theta: "θ",
  lambda: "λ",
  mu: "μ",
  pi: "π",
  sigma: "σ",
  phi: "φ",
  omega: "ω",
  times: "×",
  cdot: "·",
  ldots: "…",
  leq: "≤",
  geq: "≥",
  neq: "≠",
  pm: "±",
  infty: "∞",
};

export interface ArchiveItem {
  id: string;
  sourcePublishedAt: SourcePublishedAt;
}

export interface ArchiveStamp {
  dayKey: string;
  year: number | null;
  month: number | null;
  day: number | null;
  timeLabel: string;
  timeNote: string;
  sortMs: number;
  dated: boolean;
}

export interface ArchiveGroup<T extends ArchiveItem> {
  dayKey: string;
  label: string;
  entries: Array<{ item: T; stamp: ArchiveStamp }>;
}

/** Turn inline TeX into the characters a reader would search for. */
export function displayTitle(title: string): string {
  return title.replace(/\$([^$]+)\$/g, (_match, inner: string) => decodeMath(inner));
}

export function searchableTitle(title: string): string {
  const display = displayTitle(title);
  return display === title ? title : `${display} ${title}`;
}

/** Search text for a card. Keeps the source title and adds a different display title. */
export function searchableCardTitle(shown: string, sourceTitle: string): string {
  const original = searchableTitle(sourceTitle);
  if (shown === original) return original;
  return `${shown} ${original}`;
}

export function orderedTopics(topics: Iterable<string>): string[] {
  return [...new Set(topics)].sort((left, right) => {
    const leftRank = TOPIC_RANK.get(left);
    const rightRank = TOPIC_RANK.get(right);
    if (leftRank !== undefined && rightRank !== undefined) return leftRank - rightRank;
    if (leftRank !== undefined) return -1;
    if (rightRank !== undefined) return 1;
    return left.localeCompare(right, "zh-CN");
  });
}

/**
 * Display stamp for one source date.
 * A complete instant is shown in Asia/Shanghai. Missing year, clock, or zone stays blank.
 */
export function archiveStamp(date: SourcePublishedAt): ArchiveStamp {
  if (date.certainty === "complete" && hasYmd(date)) {
    const instant = completeInstant(date);
    if (instant !== null) {
      const civil = shanghaiCivil(instant);
      return {
        dayKey: dayKey(civil.year, civil.month, civil.day),
        year: civil.year,
        month: civil.month,
        day: civil.day,
        timeLabel: `${pad(civil.hour)}:${pad(civil.minute)}`,
        timeNote: "",
        sortMs: instant,
        dated: true,
      };
    }
  }

  if (hasYmd(date) && date.certainty !== "year-missing" && date.certainty !== "unknown") {
    return {
      dayKey: dayKey(date.year, date.month, date.day),
      year: date.year,
      month: date.month,
      day: date.day,
      timeLabel: "",
      timeNote: "时刻未知",
      sortMs: Date.UTC(date.year, date.month - 1, date.day),
      dated: true,
    };
  }

  if (date.certainty === "year-missing") {
    return {
      dayKey: "year-missing",
      year: null,
      month: null,
      day: null,
      timeLabel: "",
      timeNote: "",
      sortMs: Number.NEGATIVE_INFINITY,
      dated: false,
    };
  }

  return {
    dayKey: "unknown",
    year: null,
    month: null,
    day: null,
    timeLabel: "",
    timeNote: "",
    sortMs: Number.NEGATIVE_INFINITY,
    dated: false,
  };
}

export function groupForArchive<T extends ArchiveItem>(items: readonly T[]): ArchiveGroup<T>[] {
  const buckets = new Map<string, Array<{ item: T; stamp: ArchiveStamp }>>();
  for (const item of items) {
    const stamp = archiveStamp(item.sourcePublishedAt);
    const bucket = buckets.get(stamp.dayKey);
    if (bucket) bucket.push({ item, stamp });
    else buckets.set(stamp.dayKey, [{ item, stamp }]);
  }

  const groups: ArchiveGroup<T>[] = [];
  for (const [key, entries] of buckets) {
    const sorted = [...entries].sort(compareEntries);
    const stamp = sorted[0]?.stamp;
    groups.push({
      dayKey: key,
      label: stamp?.dated ? "" : undatedLabel(key),
      entries: sorted,
    });
  }

  const dated = groups.filter((group) => group.entries[0]?.stamp.dated);
  const undated = groups.filter((group) => !group.entries[0]?.stamp.dated);
  dated.sort((left, right) => right.dayKey.localeCompare(left.dayKey));
  undated.sort((left, right) => undatedRank(left.dayKey) - undatedRank(right.dayKey));

  const years = dated.map((group) => group.entries[0]?.stamp.year ?? 0);
  const newestYear = years.length > 0 ? Math.max(...years) : null;
  for (const group of dated) {
    const stamp = group.entries[0]?.stamp;
    if (!stamp || stamp.year === null || stamp.month === null || stamp.day === null) continue;
    group.label = formatDayLabel(stamp.year, stamp.month, stamp.day, newestYear !== null && stamp.year !== newestYear);
  }

  return [...dated, ...undated];
}

export function pageCount(total: number, pageSize = ARCHIVE_PAGE_SIZE): number {
  if (total <= 0) return 1;
  const size = pageSize > 0 ? pageSize : ARCHIVE_PAGE_SIZE;
  return Math.ceil(total / size);
}

export function pageBounds(
  page: number,
  total: number,
  pageSize = ARCHIVE_PAGE_SIZE,
): { page: number; pages: number; start: number; end: number } {
  const size = pageSize > 0 ? pageSize : ARCHIVE_PAGE_SIZE;
  const pages = pageCount(total, size);
  const safe = Number.isFinite(page) ? Math.trunc(page) : 1;
  const current = total <= 0 ? 1 : Math.min(Math.max(safe, 1), pages);
  const start = total <= 0 ? 0 : (current - 1) * size;
  const end = Math.min(total, start + size);
  return { page: current, pages, start, end };
}

export function pageStatus(page: number, pages: number, pageSize = ARCHIVE_PAGE_SIZE): string {
  return `第 ${page} 页，共 ${pages} 页 · 每页 ${pageSize} 条`;
}

export function archiveCountText(input: {
  page: number;
  filtered: number;
  windowTotal: number;
  query: string;
  pageSize?: number;
}): string {
  const pageSize = input.pageSize ?? ARCHIVE_PAGE_SIZE;
  if (input.filtered <= 0) return `0 / ${input.windowTotal} 条`;
  if (input.query.trim()) return `找到 ${input.filtered} 条，共 ${input.windowTotal} 条`;
  const { start, end } = pageBounds(input.page, input.filtered, pageSize);
  return `${start + 1}–${end} / ${input.filtered} 条`;
}

export function emptyCopy(query: string, windowTotal: number): string {
  const trimmed = query.trim();
  if (trimmed) {
    return `没有与「${trimmed}」匹配的结果。试试其他关键词，或清除搜索，查看本窗全部 ${windowTotal} 条。`;
  }
  return `没有与当前优先级或主题匹配的条目。清除筛选，查看本窗全部 ${windowTotal} 条。`;
}

function decodeMath(inner: string): string {
  return inner.replace(/\\([A-Za-z]+)/g, (command, name: string) => MATH_COMMANDS[name] ?? command).replace(/[{}]/g, "");
}

function hasYmd(date: SourcePublishedAt): date is SourcePublishedAt & { year: number; month: number; day: number } {
  return date.year !== null && date.month !== null && date.day !== null;
}

function completeInstant(date: SourcePublishedAt & { year: number; month: number; day: number }): number | null {
  if (date.time === null || date.timezone === null) return null;
  const match = CLOCK.exec(date.time);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const zone = date.timezone === "UTC" ? "Z" : date.timezone;
  if (zone === "Z" || zone === "z" || OFFSET.test(zone)) {
    const parsed = Date.parse(`${date.year}-${pad(date.month)}-${pad(date.day)}T${date.time}:00${zone === "z" ? "Z" : zone}`);
    return Number.isNaN(parsed) ? null : parsed;
  }
  if (zone.includes("/")) {
    try {
      return zonedCivilToUtc(date.year, date.month, date.day, hour, minute, zone);
    } catch {
      return null;
    }
  }
  return null;
}

function shanghaiCivil(instant: number): { year: number; month: number; day: number; hour: number; minute: number } {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = fmt.formatToParts(new Date(instant));
  const pick = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
  let hour = pick("hour");
  if (hour === 24) hour = 0;
  return { year: pick("year"), month: pick("month"), day: pick("day"), hour, minute: pick("minute") };
}

function zoneOffsetMs(instant: number, timeZone: string): number {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const parts = fmt.formatToParts(new Date(instant));
  const pick = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
  let hour = pick("hour");
  if (hour === 24) hour = 0;
  const asUtc = Date.UTC(pick("year"), pick("month") - 1, pick("day"), hour, pick("minute"), pick("second"));
  return asUtc - instant;
}

function zonedCivilToUtc(year: number, month: number, day: number, hour: number, minute: number, timeZone: string): number {
  const guess = Date.UTC(year, month - 1, day, hour, minute, 0);
  const adjusted = guess - zoneOffsetMs(guess, timeZone);
  return guess - zoneOffsetMs(adjusted, timeZone);
}

function compareEntries<T extends ArchiveItem>(
  left: { item: T; stamp: ArchiveStamp },
  right: { item: T; stamp: ArchiveStamp },
): number {
  const leftClock = left.stamp.timeLabel !== "";
  const rightClock = right.stamp.timeLabel !== "";
  if (leftClock && rightClock) {
    return right.stamp.sortMs - left.stamp.sortMs || left.item.id.localeCompare(right.item.id);
  }
  if (leftClock) return -1;
  if (rightClock) return 1;
  return left.item.id.localeCompare(right.item.id);
}

function formatDayLabel(year: number, month: number, day: number, includeYear: boolean): string {
  const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()] ?? "";
  const body = `${month}月${day}日 ${weekday}`;
  return includeYear ? `${year}年${body}` : body;
}

function undatedLabel(key: string): string {
  return key === "year-missing" ? "缺少年份" : "来源未提供时间";
}

function undatedRank(key: string): number {
  if (key === "year-missing") return 0;
  if (key === "unknown") return 1;
  return 2;
}

function dayKey(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}
