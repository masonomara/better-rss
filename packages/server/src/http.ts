export function maxAgeSeconds(cacheControl: string | null): number | null {
  const match = cacheControl?.match(/(?:^|,)\s*max-age=(\d+)/i);
  return match?.[1] ? Number(match[1]) : null;
}

export function retryAfterSeconds(value: string | null, now: Date): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const at = Date.parse(trimmed);
  return Number.isNaN(at) ? null : Math.max(0, Math.round((at - now.getTime()) / 1000));
}
