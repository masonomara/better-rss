import { READER_MIN_WORDS } from '@better-rss/core/reader-source.ts';
import { absoluteUrl } from '@better-rss/core/url.ts';
import { decodeHTML } from 'entities';
// @ts-types="npm:@types/sanitize-html@2.16.0"
import sanitizeHtml from 'sanitize-html';

const isPixel = (attribs: Record<string, string>) => attribs.width === '1' || attribs.height === '1';

export function sanitizeContent(html: string, baseUrl: string): { html: string; firstImage: string | null } {
  let firstImage: string | null = null;
  const out = sanitizeHtml(html, {
    allowedTags: [
      ...sanitizeHtml.defaults.allowedTags,
      'img',
      'figure',
      'figcaption',
      'picture',
      'source',
      'video',
      'audio',
      'iframe',
      'details',
      'summary',
    ],
    allowedAttributes: {
      a: ['href', 'title'],
      img: ['src', 'alt', 'title', 'width', 'height'],
      source: ['src', 'srcset', 'type', 'media'],
      video: ['src', 'poster', 'controls'],
      audio: ['src', 'controls'],
      iframe: ['src', 'allowfullscreen'],
      td: ['colspan', 'rowspan'],
      th: ['colspan', 'rowspan', 'scope'],
      '*': ['id'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedIframeHostnames: ['www.youtube.com', 'www.youtube-nocookie.com', 'player.vimeo.com'],
    transformTags: {
      a: (tagName, attribs) => ({
        tagName,
        attribs: { ...attribs, href: absoluteUrl(attribs.href, baseUrl) ?? '' },
      }),
      img: (tagName, attribs) => {
        const src = absoluteUrl(attribs.src ?? attribs['data-src'], baseUrl) ?? '';
        if (src && !firstImage && !isPixel(attribs)) firstImage = src;
        return { tagName, attribs: { ...attribs, src } };
      },
    },
    exclusiveFilter: (frame) => frame.tag === 'img' && (!frame.attribs.src || isPixel(frame.attribs)),
  });
  return { html: out.trim(), firstImage };
}

export function plainText(html: string | undefined | null): string {
  if (!html) return '';
  const spaced = html.replace(/<(br|\/p|\/div|\/li|\/h[1-6])\b[^>]*>/gi, ' $&');
  const stripped = sanitizeHtml(spaced, { allowedTags: [], allowedAttributes: {} });
  return decodeHTML(stripped).replace(/\s+/g, ' ').trim();
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), max * 0.6)).trimEnd() + '…';
}

const CJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/g;

export function wordCount(html: string | null | undefined): number {
  const text = plainText(html);
  const cjk = text.match(CJK)?.length ?? 0;
  const spaced = text.replace(CJK, ' ').split(' ').filter(Boolean).length;
  return spaced + Math.ceil(cjk / 2);
}

export function needsExtraction(contentHtml: string | null | undefined): boolean {
  return wordCount(contentHtml) < READER_MIN_WORDS;
}
