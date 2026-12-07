/**
 * The dedicated `/someone` mini-site configuration.
 *
 * This page is not a category listing: it is a small personal site for one person — her profile, the
 * days counter, the photo shelf, and the memorial dates. Everything on it comes from the
 * `someoneSite:` section of `config/site.yaml`, so adding a photo or a milestone is a YAML edit, not a
 * component change.
 *
 * The counters ("在一起 第 N 天", anniversary distances) are computed in the browser from `since`, so
 * they stay live on a static site instead of freezing at build time.
 */

export interface SomeonePhoto {
  src: string;
  caption: string;
}

export interface SomeoneMilestone {
  /** ISO date `YYYY-MM-DD`. */
  date: string;
  title: string;
}

export interface SomeoneSiteConfig {
  enabled: boolean;
  name: string;
  avatar: string;
  /** ISO date `YYYY-MM-DD` — the day the two became a pair. */
  since: string;
  /** ISO date or empty when not set. */
  birthday: string;
  bio: string[];
  photos: SomeonePhoto[];
  milestones: SomeoneMilestone[];
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Accept both strings and Date objects.
 *
 * `@rollup/plugin-yaml` parses an unquoted `2026-01-01` as a Date, so a frontmatter-style date in
 * site.yaml arrives as a Date, not a string. Stringifying it gives the ISO date the counters expect
 * without forcing the author to quote every date.
 */
function normalizeDate(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return ISO_DATE.test(trimmed) ? trimmed : '';
}

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeTextList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map(normalizeText).filter(Boolean);
}

function normalizePhotos(value: unknown): SomeonePhoto[] {
  if (!Array.isArray(value)) return [];
  const out: SomeonePhoto[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null) continue;
    const record = item as Record<string, unknown>;
    const src = normalizeText(record.src);
    if (!src) continue;
    out.push({ src, caption: normalizeText(record.caption) });
  }
  return out;
}

function normalizeMilestones(value: unknown): SomeoneMilestone[] {
  if (!Array.isArray(value)) return [];
  const out: SomeoneMilestone[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null) continue;
    const record = item as Record<string, unknown>;
    const date = normalizeDate(record.date);
    const title = normalizeText(record.title);
    if (date && title) out.push({ date, title });
  }
  // Chronological order, so the timeline reads as a story regardless of how the YAML lists them.
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export function normalizeSomeoneSiteConfig(raw: unknown): SomeoneSiteConfig {
  const source = (raw ?? {}) as Record<string, unknown>;
  const enabled = source.enabled !== false;
  const name = normalizeText(source.name);
  return {
    enabled,
    name: name || '某人',
    avatar: normalizeText(source.avatar) || '/img/avatar.webp',
    since: normalizeDate(source.since),
    birthday: normalizeDate(source.birthday),
    bio: normalizeTextList(source.bio),
    photos: normalizePhotos(source.photos),
    milestones: normalizeMilestones(source.milestones),
  };
}
