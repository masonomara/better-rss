import { sha256Hex } from './hash.ts';
import type { RawItem } from '@better-rss/core/types.ts';
import { normalizeUrl } from '@better-rss/core/url.ts';

function tally(values: (string | null | undefined)[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const value of values) {
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

function resolveLink(link: string | undefined, baseUrl: string): string | null {
  if (!link) return null;
  try {
    return normalizeUrl(new URL(link, baseUrl).toString());
  } catch {
    return null;
  }
}

export async function assignItemKeys(items: RawItem[], baseUrl: string): Promise<string[]> {
  const links = items.map((item) => resolveLink(item.link, baseUrl));
  const guidCounts = tally(items.map((item) => item.guid?.trim()));
  const linkCounts = tally(links);
  return Promise.all(
    items.map(async (item, index) => {
      const guid = item.guid?.trim();
      if (guid && guidCounts.get(guid) === 1) return `g:${guid}`;
      const link = links[index];
      if (link && linkCounts.get(link) === 1) return `l:${link}`;
      const material = [item.title ?? '', item.published ?? '', item.summaryHtml ?? ''].join('\u0000');
      return `h:${await sha256Hex(material)}`;
    }),
  );
}
