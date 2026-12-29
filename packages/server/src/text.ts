import { READER_MIN_WORDS } from '@better-rss/core/reader-source.ts';
import { decodeHTML } from 'entities';
// @ts-types="npm:@types/sanitize-html@2.16.0"
import sanitizeHtml from 'sanitize-html';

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
