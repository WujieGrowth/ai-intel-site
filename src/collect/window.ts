import { OFFICIAL_SOURCE_FLOOR, PUBLIC_FEED_CAP } from "../contract/limits";
import { visibleOnSite, type PublicItem } from "../contract/index";
import { compareSourceTime } from "../data/source-order";
import { officialSourceFamily } from "../lib/official-display-title";

/**
 * Live window of at most `cap` rows. `origin-*` rows stay even when that exceeds the cap.
 * Each official news family with eligible rows keeps up to OFFICIAL_SOURCE_FLOOR of its
 * newest rows by source time. A family with fewer rows keeps all of them. Seats that
 * floor does not use are filled in the existing ingest order (`updatedAt`, then id).
 * A family may keep more than the floor when those rows already rank in that order.
 * Pass the post-quarantine set. This does not rewrite source dates.
 */
export function capPublished(items: readonly PublicItem[], cap: number = PUBLIC_FEED_CAP): PublicItem[] {
  const sorted = [...items].sort(compareUpdatedAt);
  const limit = Math.max(cap, sorted.reduce((count, item) => count + (isOrigin(item) ? 1 : 0), 0));
  const kept = new Set<string>();
  for (const item of sorted) {
    if (isOrigin(item)) kept.add(item.id);
  }
  for (const item of reservedOfficialItems(items)) {
    if (kept.size >= limit) break;
    kept.add(item.id);
  }
  for (const item of sorted) {
    if (kept.size >= limit) break;
    kept.add(item.id);
  }
  return sorted.filter((item) => kept.has(item.id));
}

/**
 * Floor rows, first seat of every family before any second seat.
 * Within a seat, newer source time comes first. Ineligible and non-official rows are absent.
 */
function reservedOfficialItems(items: readonly PublicItem[]): PublicItem[] {
  const groups = new Map<string, PublicItem[]>();
  for (const item of items) {
    if (!visibleOnSite(item)) continue;
    const family = officialSourceFamily(item);
    if (!family) continue;
    const group = groups.get(family);
    if (group) group.push(item);
    else groups.set(family, [item]);
  }
  const ranked = [...groups.values()].map((group) => [...group].sort(compareSourceTime));
  const reserved: PublicItem[] = [];
  for (let seat = 0; seat < OFFICIAL_SOURCE_FLOOR; seat += 1) {
    const wave: PublicItem[] = [];
    for (const group of ranked) {
      const item = group[seat];
      if (item) wave.push(item);
    }
    wave.sort(compareSourceTime);
    reserved.push(...wave);
  }
  return reserved;
}

function compareUpdatedAt(left: PublicItem, right: PublicItem): number {
  return Date.parse(right.updatedAt) - Date.parse(left.updatedAt) || left.id.localeCompare(right.id);
}

function isOrigin(item: PublicItem): boolean {
  return item.id.startsWith("origin-");
}
