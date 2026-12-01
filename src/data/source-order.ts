import type { SourcePublishedAt } from "../contract/types";
import { archiveStamp } from "../pages/archive/_present";

export interface SourceTimed {
  id: string;
  sourcePublishedAt: SourcePublishedAt;
}

/**
 * Newest source day first, for 「最新」 and the RSS item order.
 * A complete instant keeps its own clock and is placed on the Shanghai civil day the archive uses.
 * A date-only or time-unknown row stays on the calendar day that was written down and does not gain a clock.
 * On the same day a real clock ranks ahead of a row with no clock. Equal source times tie by id.
 * This does not read `updatedAt` and does not fill in a missing year, clock, or zone.
 */
export function compareSourceTime(left: SourceTimed, right: SourceTimed): number {
  const leftStamp = archiveStamp(left.sourcePublishedAt);
  const rightStamp = archiveStamp(right.sourcePublishedAt);
  if (leftStamp.dated !== rightStamp.dated) return leftStamp.dated ? -1 : 1;
  if (!leftStamp.dated) {
    return undatedRank(leftStamp.dayKey) - undatedRank(rightStamp.dayKey) || left.id.localeCompare(right.id);
  }
  if (leftStamp.dayKey !== rightStamp.dayKey) return rightStamp.dayKey.localeCompare(leftStamp.dayKey);
  const leftClock = leftStamp.timeLabel !== "";
  const rightClock = rightStamp.timeLabel !== "";
  if (leftClock && rightClock) {
    return rightStamp.sortMs - leftStamp.sortMs || left.id.localeCompare(right.id);
  }
  if (leftClock) return -1;
  if (rightClock) return 1;
  return left.id.localeCompare(right.id);
}

function undatedRank(dayKey: string): number {
  if (dayKey === "year-missing") return 0;
  if (dayKey === "unknown") return 1;
  return 2;
}
