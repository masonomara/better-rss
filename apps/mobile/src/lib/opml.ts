import { escapeUTF8 } from 'entities';
import { parseOpml } from 'feedsmith';

export const MAX_OPML_FEEDS = 1000;

export type OpmlFeed = { url: string; title: string | null; group: string | null };
export type OpmlOut = { title: string; url: string; site_url: string | null; tags: readonly string[] };

type Outline = NonNullable<NonNullable<ReturnType<typeof parseOpml>['body']>['outlines']>[number];

const isWebUrl = (url: string) => /^https?:\/\//i.test(url.trim());

function walk(outlines: Outline[] | undefined, group: string | null, out: OpmlFeed[]): void {
  for (const outline of outlines ?? []) {
    if (out.length >= MAX_OPML_FEEDS) return;
    if (outline.xmlUrl) {
      if (isWebUrl(outline.xmlUrl))
        out.push({ url: outline.xmlUrl.trim(), title: outline.title ?? outline.text ?? null, group });
    } else {
      walk(outline.outlines, outline.title ?? outline.text ?? group, out);
    }
  }
}

export function readOpml(xml: string): OpmlFeed[] {
  const out: OpmlFeed[] = [];
  walk(parseOpml(xml).body?.outlines, null, out);
  return out;
}

const attr = (value: string) => escapeUTF8(value);

function outline(feed: OpmlOut): string {
  const site = feed.site_url ? ` htmlUrl="${attr(feed.site_url)}"` : '';
  return `<outline type="rss" text="${attr(feed.title)}" title="${attr(feed.title)}" xmlUrl="${attr(feed.url)}"${site}/>`;
}

export function writeOpml(feeds: readonly OpmlOut[], now: Date): string {
  const groups = new Map<string, OpmlOut[]>();
  const loose: OpmlOut[] = [];
  for (const feed of feeds) {
    const first = [...feed.tags].sort((a, b) => a.localeCompare(b))[0];
    if (first === undefined) loose.push(feed);
    else groups.set(first, [...(groups.get(first) ?? []), feed]);
  }
  const body = [
    ...[...groups]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(
        ([tag, list]) =>
          `<outline text="${attr(tag)}" title="${attr(tag)}">\n${list.map((feed) => `  ${outline(feed)}`).join('\n')}\n</outline>`,
      ),
    ...loose.map(outline),
  ].join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
<head><title>Better RSS</title><dateCreated>${now.toUTCString()}</dateCreated></head>
<body>
${body}
</body>
</opml>
`;
}
