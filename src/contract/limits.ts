/** Latest feed length. Not a live-source page size. */
export const LATEST_FEED_LIMIT = 4;
/**
 * Live rows written to items.json.
 * Reviewed origin-* rows stay. Other seats follow ingest time, then id.
 * Each official news family also keeps up to OFFICIAL_SOURCE_FLOOR of its
 * newest source-time rows inside this cap. Seats that family does not use
 * return to the general pool. The floor is not a per-source maximum.
 */
export const PUBLIC_FEED_CAP = 80;
/** Newest source-time rows reserved for one official news family inside PUBLIC_FEED_CAP. */
export const OFFICIAL_SOURCE_FLOOR = 2;

export const PAGINATION_AVAILABLE = false as const;

export const STRING_MAX = 500;
