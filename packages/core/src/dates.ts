export function parseDate(raw: string | Date | undefined | null): Date | null {
  if (!raw) return null;
  const time = raw instanceof Date ? raw.getTime() : Date.parse(String(raw).trim());
  if (Number.isNaN(time)) return null;
  const date = new Date(time);
  return date.getUTCFullYear() < 1995 ? null : date;
}

export const BACKFILL_WINDOW_MS = 48 * 60 * 60 * 1000;

export function sortAt(publishedAt: Date | null, firstSeenAt: Date, windowMs = BACKFILL_WINDOW_MS): Date {
  if (publishedAt && publishedAt.getTime() < firstSeenAt.getTime() - windowMs) return publishedAt;
  return firstSeenAt;
}
