import { Parser } from 'htmlparser2';
import { absoluteUrl } from '@better-rss/core/url.ts';

const FEED_TYPES = new Set([
  'application/rss+xml',
  'application/atom+xml',
  'application/feed+json',
  'application/rdf+xml',
]);

export const FEED_PROBES = ['/feed', '/rss', '/atom.xml', '/index.xml', '/feed.xml', '/rss.xml'];

export type HtmlHead = { feeds: string[]; ogImage: string | null; title: string | null };

const MAX_HEAD_CHARS = 512_000;

export function readHtmlHead(html: string, baseUrl: string): HtmlHead {
  const feeds: string[] = [];
  let ogImage: string | null = null;
  let twitterImage: string | null = null;
  let title = '';
  let inTitle = false;

  const parser = new Parser(
    {
      onopentag(name, attribs) {
        if (
          name === 'link' &&
          /\balternate\b/i.test(attribs.rel ?? '') &&
          FEED_TYPES.has((attribs.type ?? '').toLowerCase())
        ) {
          const href = absoluteUrl(attribs.href, baseUrl);
          if (href && !/\/comments\/feed\/?$/.test(href) && !feeds.includes(href)) feeds.push(href);
        }
        if (name === 'meta') {
          if (!ogImage && attribs.property === 'og:image') ogImage = absoluteUrl(attribs.content, baseUrl);
          if (!twitterImage && attribs.name === 'twitter:image') twitterImage = absoluteUrl(attribs.content, baseUrl);
        }
        if (name === 'title') inTitle = true;
      },
      ontext(text) {
        if (inTitle) title += text;
      },
      onclosetag(name) {
        if (name === 'title') inTitle = false;
      },
    },
    { decodeEntities: true },
  );

  parser.write(html.slice(0, MAX_HEAD_CHARS));
  parser.end();
  return { feeds, ogImage: ogImage ?? twitterImage, title: title.trim() || null };
}
