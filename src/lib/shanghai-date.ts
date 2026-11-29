import type { SourcePublishedAt } from "../contract/types";

export const SHANGHAI_TIME_ZONE = "Asia/Shanghai";

const WEEKDAYS = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"] as const;
const UNKNOWN_TEXT = "来源未提供时间（未知，未推测）";

export interface ShanghaiStamp {
  /** 11月26日 02:58 */
  text: string;
  /** 11月26日 02:58 · 上海时间 */
  detail: string;
  /** 11月26日 星期四 */
  day: string;
  /** 2026-11-26T02:58:00+08:00 */
  dateTime: string;
  year: number;
  month: number;
  dayNumber: number;
  hour: number;
  minute: number;
  weekday: string;
}

export interface ShanghaiUpdated {
  /** 11月29日 08:34 更新 · 上海时间 */
  text: string;
  dateTime: string;
}

interface CivilTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

/** Site `updatedAt` as a Shanghai clock. Does not rewrite the instant. */
export function formatShanghaiUpdatedAt(iso: string): ShanghaiUpdated | null {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return null;
  const stamp = stampFromInstant(parsed);
  const text = `${stamp.month}月${stamp.dayNumber}日 ${pad(stamp.hour)}:${pad(stamp.minute)} 更新 · 上海时间`;
  return { text, dateTime: stamp.dateTime };
}

/**
 * Shanghai display for a source date.
 * A complete instant is converted. Date-only, time-unknown, year-missing,
 * and unknown stay at the recorded precision and never gain a clock or year.
 */
export function formatShanghaiSourceDate(
  input: SourcePublishedAt,
  style: "list" | "detail" | "day" = "list",
): string {
  const stamp = shanghaiStampFromSource(input);
  if (!stamp) return sourceDateFallback(input);
  if (style === "detail") return stamp.detail;
  if (style === "day") return stamp.day;
  return stamp.text;
}

/** Null unless the source date is a complete instant we can place on a clock. */
export function shanghaiStampFromSource(input: SourcePublishedAt): ShanghaiStamp | null {
  if (input.certainty !== "complete") return null;
  const instant = sourceInstant(input);
  if (instant === null) return null;
  return stampFromInstant(instant);
}

function sourceInstant(input: SourcePublishedAt): number | null {
  if (
    input.year === null ||
    input.month === null ||
    input.day === null ||
    input.time === null ||
    input.timezone === null
  ) {
    return null;
  }
  const clock = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(input.time);
  if (!clock) return null;
  const hour = Number(clock[1]);
  const minute = Number(clock[2]);
  const offset = offsetMinutes(input.timezone);
  if (offset !== null) {
    return Date.UTC(input.year, input.month - 1, input.day, hour, minute, 0) - offset * 60_000;
  }
  return wallTimeToUtc(input.year, input.month, input.day, hour, minute, 0, input.timezone);
}

function sourceDateFallback(input: SourcePublishedAt): string {
  const date = calendarDate(input);
  switch (input.certainty) {
    case "date-only":
      return date ? `${date}（仅日期，时刻与时区未知）` : UNKNOWN_TEXT;
    case "time-unknown": {
      if (!date) return UNKNOWN_TEXT;
      const zone = input.timezone ? `时区 ${input.timezone}` : "时区未知";
      return `${date}（时刻未知，${zone}）`;
    }
    case "year-missing":
      return `原始记录「${input.raw ?? "未提供原文"}」（缺少年份，未补全）`;
    case "complete":
      if (date && input.time) return `${date} ${input.time}（${input.timezone ?? "时区未知"}）`;
      return UNKNOWN_TEXT;
    case "unknown":
    default:
      return UNKNOWN_TEXT;
  }
}

function calendarDate(input: SourcePublishedAt): string | null {
  if (input.year === null || input.month === null || input.day === null) return null;
  return `${input.year}年${input.month}月${input.day}日`;
}

function stampFromInstant(ms: number): ShanghaiStamp {
  const civil = readParts(ms, SHANGHAI_TIME_ZONE);
  const weekday = WEEKDAYS[weekdayIndex(civil.year, civil.month, civil.day)] ?? "星期日";
  const text = `${civil.month}月${civil.day}日 ${pad(civil.hour)}:${pad(civil.minute)}`;
  return {
    text,
    detail: `${text} · 上海时间`,
    day: `${civil.month}月${civil.day}日 ${weekday}`,
    dateTime: `${civil.year}-${pad(civil.month)}-${pad(civil.day)}T${pad(civil.hour)}:${pad(civil.minute)}:${pad(civil.second)}+08:00`,
    year: civil.year,
    month: civil.month,
    dayNumber: civil.day,
    hour: civil.hour,
    minute: civil.minute,
    weekday,
  };
}

function offsetMinutes(zone: string): number | null {
  if (zone === "Z" || zone === "UTC") return 0;
  const match = /^([+-])(\d{2}):(\d{2})$/.exec(zone);
  if (!match) return null;
  const sign = match[1] === "+" ? 1 : -1;
  return sign * (Number(match[2]) * 60 + Number(match[3]));
}

function wallTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
): number | null {
  let utc = Date.UTC(year, month - 1, day, hour, minute, second);
  try {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const seen = readParts(utc, timeZone);
      const seenAsUtc = Date.UTC(seen.year, seen.month - 1, seen.day, seen.hour, seen.minute, seen.second);
      const want = Date.UTC(year, month - 1, day, hour, minute, second);
      const delta = want - seenAsUtc;
      utc += delta;
      if (delta === 0) return utc;
    }
  } catch {
    return null;
  }
  return null;
}

function readParts(ms: number, timeZone: string): CivilTime {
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
  const bag: Record<string, string> = {};
  for (const part of fmt.formatToParts(new Date(ms))) {
    if (part.type !== "literal") bag[part.type] = part.value;
  }
  let hour = Number(bag.hour);
  if (hour === 24) hour = 0;
  return {
    year: Number(bag.year),
    month: Number(bag.month),
    day: Number(bag.day),
    hour,
    minute: Number(bag.minute),
    second: Number(bag.second),
  };
}

function weekdayIndex(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}
