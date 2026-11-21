import { sanitizeContent } from '@better-rss/core/sanitize.ts';
import { plainText, wordCount } from '@better-rss/core/text.ts';
import { Defuddle } from 'defuddle/node';
import { parseHTML } from 'linkedom';

export type Extraction = {
  html: string;
  title: string;
  words: number;
  linkDensity: number;
  score: number;
  ms: number;
};

const FULL_ARTICLE_WORDS = 300;

function linkDensityOf(html: string): number {
  const text = plainText(html);
  if (!text) return 1;
  const linked = [...html.matchAll(/<a\b[^>]*>(.*?)<\/a>/gis)].map((match) => plainText(match[1])).join(' ');
  return Math.min(linked.length / text.length, 1);
}

export async function extract(html: string, url: string): Promise<Extraction> {
  const started = performance.now();
  const { document } = parseHTML(html);
  const result = await Defuddle(document, url);
  const clean = sanitizeContent(result.content ?? '', url);
  const words = wordCount(clean.html);
  const linkDensity = linkDensityOf(clean.html);
  const score = Math.min(1, words / FULL_ARTICLE_WORDS) * (1 - linkDensity);
  return { html: clean.html, title: result.title ?? '', words, linkDensity, score, ms: performance.now() - started };
}
