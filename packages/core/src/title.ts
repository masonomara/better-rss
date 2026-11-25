import { plainText } from './text.ts';
import { hostLabel } from './url.ts';

const SPLIT = /\s*[|–—»]\s*|\s+-{1,2}\s+|\s+>\s+|:\s+/;
const NOISE = /^(rss|atom|xml|feeds?)(\s+(rss|atom|xml|feeds?))*$/i;
const BARE_DOMAIN = /^[\w-]+(\.[\w-]+)+$/;
const compact = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

export function cleanFeedTitle(raw: string, siteUrl: string): { publication: string; section: string | null } {
  const text = plainText(raw);
  const host = hostLabel(siteUrl);
  const namesSite = (segment: string) => {
    const c = compact(segment);
    return c.length > 2 && (c === host || host.includes(c) || c.includes(host));
  };

  const segments = text
    .split(SPLIT)
    .map((s) => s.trim())
    .filter(Boolean);
  const kept = segments.filter((s) => !NOISE.test(s) && !BARE_DOMAIN.test(s));

  if (kept.length === 0) {
    return { publication: new URL(siteUrl).hostname.replace(/^www\./, ''), section: null };
  }

  const named = kept.findIndex(namesSite);
  if (named === -1) {
    const domain = segments.find((s) => BARE_DOMAIN.test(s) && namesSite(s));
    if (domain) return { publication: domain, section: kept.join(' · ') };
  }

  const pubIndex = named === -1 ? 0 : named;
  const section = kept.filter((_, i) => i !== pubIndex).join(' · ') || null;
  return { publication: kept[pubIndex] ?? text, section };
}

export const MAX_SECTION_WORDS = 4;

export function displaySection(section: string | null): string | null {
  if (!section) return null;
  return section.trim().split(/\s+/).length <= MAX_SECTION_WORDS ? section : null;
}
