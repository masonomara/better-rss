// @ts-types="npm:@types/sanitize-html@2.16.0"
import sanitizeHtml from 'sanitize-html';
import { absoluteUrl } from '@better-rss/core/url.ts';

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
