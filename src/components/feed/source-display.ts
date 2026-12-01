import type { SourcePublishedAt } from "../../contract/types";
import { huggingfacePost } from "../../collect/select";

const HF_OFFICIAL_LINE = "Hugging Face";
const HF_COMMUNITY_LINE = "Hugging Face 社区";

const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;

const TEX_SYMBOLS: Record<string, string> = {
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
  Gamma: "Γ",
  Delta: "Δ",
  Theta: "Θ",
  Lambda: "Λ",
  Sigma: "Σ",
  Phi: "Φ",
  Omega: "Ω",
};

/**
 * Source line for a card or detail kicker.
 * Official Hugging Face org posts (`/blog/huggingface/…`) use the same line as other official posts.
 * Personal org posts stay on the community line. Other sources are left as stored.
 */
export function displaySourceLine(sourceName: string, sourceUrl: string): string {
  const post = huggingfacePost(sourceUrl);
  if (!post) return sourceName;
  const generic = sourceName === HF_OFFICIAL_LINE || sourceName === HF_COMMUNITY_LINE;
  if (!generic) return sourceName;
  return post.kind === "official" ? HF_OFFICIAL_LINE : HF_COMMUNITY_LINE;
}

/** Build-time title display. `$μ$-Bench` and `$\mu$-Bench` both become μ-Bench. */
export function displayTitle(title: string): string {
  return title.replace(/\$([^$]+)\$/g, (_match, inner: string) => texFragment(inner));
}

function texFragment(inner: string): string {
  const token = inner.trim().replace(/^\\/, "");
  return TEX_SYMBOLS[token] ?? token;
}

export interface DisplayedSourceTime {
  text: string;
  /** Machine value for `<time datetime>`. Null when the source did not provide that precision. */
  dateTime: string | null;
}

/**
 * Shanghai display for a source time. Missing year, clock, or zone stays missing.
 * This does not read `updatedAt` and does not substitute the current time.
 */
export function displaySourceTime(input: SourcePublishedAt): DisplayedSourceTime {
  switch (input.certainty) {
    case "complete":
      return displayComplete(input);
    case "date-only":
    case "time-unknown":
      if (input.year !== null && input.month !== null && input.day !== null) {
        return {
          text: monthDay(input.month, input.day),
          dateTime: ymd(input.year, input.month, input.day),
        };
      }
      return { text: "时间未知", dateTime: null };
    case "year-missing":
      return { text: yearMissing(input), dateTime: null };
    case "unknown":
    default:
      return { text: "时间未知", dateTime: null };
  }
}

function displayComplete(input: SourcePublishedAt): DisplayedSourceTime {
  const instant = sourceInstant(input);
  if (!instant) {
    const clock = input.time ?? "";
    const text =
      input.month !== null && input.day !== null && clock
        ? `${monthDay(input.month, input.day)} ${clock}`
        : "时间未知";
    return { text, dateTime: input.raw };
  }
  const shanghai = new Date(instant.getTime() + SHANGHAI_OFFSET_MS);
  const hour = pad(shanghai.getUTCHours());
  const minute = pad(shanghai.getUTCMinutes());
  return {
    text: `${monthDay(shanghai.getUTCMonth() + 1, shanghai.getUTCDate())} ${hour}:${minute}`,
    dateTime: instant.toISOString(),
  };
}

function yearMissing(input: SourcePublishedAt): string {
  if (input.month !== null && input.day !== null) {
    return `${monthDay(input.month, input.day)}（年份未提供）`;
  }
  if (input.raw) return `${input.raw}（年份未提供）`;
  return "年份未提供";
}

function sourceInstant(input: SourcePublishedAt): Date | null {
  if (
    input.year === null ||
    input.month === null ||
    input.day === null ||
    input.time === null ||
    input.timezone === null
  ) {
    return null;
  }
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(input.time);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const zone = input.timezone;
  if (zone === "Z" || zone === "UTC") {
    return new Date(Date.UTC(input.year, input.month - 1, input.day, hour, minute));
  }
  if (/^[+-]\d{2}:\d{2}$/.test(zone)) {
    const parsed = new Date(`${ymd(input.year, input.month, input.day)}T${input.time}:00${zone}`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  if (zone.includes("/")) return zonedWallTime(input.year, input.month, input.day, hour, minute, zone);
  return null;
}

function zonedWallTime(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date | null {
  try {
    const utcGuess = Date.UTC(year, month - 1, day, hour, minute);
    const offset = zoneOffset(new Date(utcGuess), timeZone);
    if (offset === null) return null;
    let instant = utcGuess - offset;
    const offsetAtInstant = zoneOffset(new Date(instant), timeZone);
    if (offsetAtInstant === null) return null;
    if (offsetAtInstant !== offset) instant = utcGuess - offsetAtInstant;
    return new Date(instant);
  } catch {
    return null;
  }
}

function zoneOffset(date: Date, timeZone: string): number | null {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
  const year = read("year");
  const month = read("month");
  const day = read("day");
  const hour = read("hour");
  const minute = read("minute");
  const second = read("second");
  if ([year, month, day, hour, minute, second].some((part) => Number.isNaN(part))) return null;
  const asUTC = Date.UTC(year, month - 1, day, hour === 24 ? 0 : hour, minute, second);
  return asUTC - date.getTime();
}

function monthDay(month: number, day: number): string {
  return `${month}月${day}日`;
}

function ymd(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}
