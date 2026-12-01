import { sanitizeText } from "../contract/sanitize";
import { dateFromIso, emptyDate, type RawSignal } from "./map";

const ARXIV_ID = /^\d{4}\.\d{4,5}$/;
const PAPER_SLUG = /^[A-Za-z0-9._-]{4,80}$/;

/**
 * First-page JSON from the Hugging Face daily papers API.
 * Maps title, authors, the official arXiv or papers link, and the paper date.
 * Abstracts, generated summaries, and media are ignored. No further pages are read.
 */
export function parseDailyPapers(body: string): RawSignal[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw new Error("invalid-json");
  }
  if (!Array.isArray(parsed)) return [];
  const rows: { signal: RawSignal; listing: number }[] = [];
  for (const entry of parsed) {
    const row = toRow(entry);
    if (row) rows.push(row);
  }
  rows.sort((a, b) => b.listing - a.listing || a.signal.externalId.localeCompare(b.signal.externalId));
  return rows.map((row) => row.signal);
}

function toRow(entry: unknown): { signal: RawSignal; listing: number } | null {
  if (!isRecord(entry)) return null;
  const paper = isRecord(entry.paper) ? entry.paper : null;
  const id = stringValue(paper?.id);
  const title = sanitizeText(stringValue(paper?.title) || stringValue(entry.title), 180);
  const url = paperUrl(id);
  if (title.length < 4 || !url) return null;
  const paperDate = stringValue(paper?.publishedAt);
  const listingDate = stringValue(entry.publishedAt);
  const dated = paperDate || listingDate;
  return {
    listing: millis(listingDate) || millis(paperDate),
    signal: {
      externalId: id,
      title,
      url,
      authors: authorNames(paper?.authors),
      categories: [],
      publishedAt: dated ? dateFromIso(dated) : emptyDate(),
    },
  };
}

function paperUrl(id: string): string {
  if (ARXIV_ID.test(id)) return `https://arxiv.org/abs/${id}`;
  if (PAPER_SLUG.test(id) && !id.includes("..")) return `https://huggingface.co/papers/${id}`;
  return "";
}

function authorNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const names: string[] = [];
  for (const author of value) {
    if (!isRecord(author)) continue;
    if (author.hidden === true) continue;
    const name = sanitizeText(stringValue(author.name), 80);
    if (name) names.push(name);
  }
  return names;
}

function millis(value: string): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
