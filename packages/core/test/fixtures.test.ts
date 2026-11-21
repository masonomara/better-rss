import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeBody } from '@better-rss/core/encoding.ts';
import { readHtmlHead } from '@better-rss/core/html-head.ts';
import { normalizeFeed } from '@better-rss/core/normalize.ts';
import { NotAFeedError, parseFeedBody } from '@better-rss/core/parse.ts';

type Meta = { url: string; finalUrl: string; contentType: string | null };

const dir = new URL('../fixtures/feeds/', import.meta.url);
const metaFiles = readdirSync(dir).filter((name) => name.endsWith('.meta.json')).sort();
const fetchedAt = new Date('2026-11-20T12:00:00Z');
const HTTP_URL = /^https?:\/\/\S+$/;
const LEFTOVER_MARKUP = /<\/?(p|div|span|a|b|i|em|strong|br|img|ul|ol|li|h[1-6]|code|pre|table|script|style)\b|&(amp|lt|gt|quot|apos|nbsp|#\d+|#x[0-9a-f]+);/i;
const ACTIVE_CONTENT = /<script|\son\w+\s*=|javascript:|<style|<iframe\s[^>]*src="(?!https:\/\/(www\.youtube(-nocookie)?\.com|player\.vimeo\.com)\/)/i;

function load(metaFile: string) {
  const meta: Meta = JSON.parse(readFileSync(new URL(metaFile, dir), 'utf8'));
  const bytes = new Uint8Array(readFileSync(new URL(metaFile.replace('.meta.json', '.body'), dir)));
  return { meta, text: decodeBody(bytes, meta.contentType) };
}

describe('snapshotted fixtures', () => {
  it('has enough fixtures to be meaningful', () => {
    expect(metaFiles.length).toBeGreaterThanOrEqual(60);
  });

  describe.each(metaFiles)('%s', (metaFile) => {
    const { meta, text } = load(metaFile);
    const name = metaFile.replace('.meta.json', '');

    it('normalizes to the golden output and holds the invariants', async () => {
      let raw;
      try {
        raw = parseFeedBody(text);
      } catch (error) {
        if (!(error instanceof NotAFeedError)) throw error;
        const head = readHtmlHead(text, meta.finalUrl);
        for (const feed of head.feeds) expect(feed).toMatch(HTTP_URL);
        await expect(JSON.stringify(head, null, 2)).toMatchFileSnapshot(`./__golden__/${name}.json`);
        return;
      }

      const { feed, items } = await normalizeFeed(raw, { feedUrl: meta.finalUrl, fetchedAt });

      expect(feed.url).toBe(meta.finalUrl);
      expect(feed.title.length).toBeGreaterThan(0);
      expect(feed.title).not.toMatch(LEFTOVER_MARKUP);
      expect(feed.title).not.toContain('|');
      expect(feed.section ?? '').not.toMatch(LEFTOVER_MARKUP);
      for (const url of [feed.site_url, feed.image_url]) if (url) expect(url).toMatch(HTTP_URL);

      expect(items.length).toBeGreaterThan(0);
      expect(new Set(items.map((item) => item.item_key)).size).toBe(items.length);
      for (const item of items) {
        expect(Date.parse(item.sort_at)).toBeLessThanOrEqual(fetchedAt.getTime());
        expect(Date.parse(item.sort_at)).not.toBeNaN();
        expect(item.title).not.toMatch(LEFTOVER_MARKUP);
        expect(item.summary).not.toMatch(LEFTOVER_MARKUP);
        expect(item.summary.length).toBeLessThanOrEqual(301);
        expect(item.content_html ?? '').not.toMatch(ACTIVE_CONTENT);
        for (const url of [item.url, item.image_url]) if (url) expect(url).toMatch(HTTP_URL);
      }

      const sample = items.slice(0, 3).map((item) => ({
        ...item,
        content_html: item.content_html ? `${item.content_html.slice(0, 160)} (${item.content_html.length} chars)` : null,
      }));
      await expect(JSON.stringify({ feed, itemCount: items.length, sample }, null, 2)).toMatchFileSnapshot(
        `./__golden__/${name}.json`,
      );
    });
  });
});
