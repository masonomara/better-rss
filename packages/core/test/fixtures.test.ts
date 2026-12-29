import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decodeBody } from '@better-rss/core/encoding.ts';
import { readHtmlHead } from '@better-rss/core/html-head.ts';
import { normalizeFeed } from '@better-rss/core/normalize.ts';
import { NotAFeedError, parseFeedBody } from '@better-rss/core/parse.ts';

type Meta = { url: string; finalUrl: string; contentType: string | null };

const dir = new URL('../fixtures/feeds/', import.meta.url);
const goldenDir = new URL('./__golden__/', import.meta.url);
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

function matchGolden(name: string, actual: string) {
  const file = new URL(`${name}.json`, goldenDir);
  if (process.env.UPDATE_SNAPSHOTS) {
    writeFileSync(file, actual);
    return;
  }
  assert.strictEqual(actual, readFileSync(file, 'utf8'));
}

describe('snapshotted fixtures', () => {
  it('has enough fixtures to be meaningful', () => {
    assert.ok(metaFiles.length >= 60);
  });

  for (const metaFile of metaFiles) {
    describe(`${metaFile}`, () => {
    const { meta, text } = load(metaFile);
    const name = metaFile.replace('.meta.json', '');

    it('normalizes to the golden output and holds the invariants', async () => {
      let raw;
      try {
        raw = parseFeedBody(text);
      } catch (error) {
        if (!(error instanceof NotAFeedError)) throw error;
        const head = readHtmlHead(text, meta.finalUrl);
        for (const feed of head.feeds) assert.match(feed, HTTP_URL);
        matchGolden(name, JSON.stringify(head, null, 2));
        return;
      }

      const { feed, items } = await normalizeFeed(raw, { feedUrl: meta.finalUrl, fetchedAt });

      assert.strictEqual(feed.url, meta.finalUrl);
      assert.ok(feed.title.length > 0);
      assert.doesNotMatch(feed.title, LEFTOVER_MARKUP);
      assert.ok(!feed.title.includes('|'));
      assert.doesNotMatch(feed.section ?? '', LEFTOVER_MARKUP);
      for (const url of [feed.site_url, feed.image_url]) if (url) assert.match(url, HTTP_URL);

      assert.ok(items.length > 0);
      assert.strictEqual(new Set(items.map((item) => item.item_key)).size, items.length);
      for (const item of items) {
        assert.ok(Date.parse(item.sort_at) <= fetchedAt.getTime());
        assert.ok(!Number.isNaN(Date.parse(item.sort_at)));
        assert.doesNotMatch(item.title, LEFTOVER_MARKUP);
        assert.doesNotMatch(item.summary, LEFTOVER_MARKUP);
        assert.ok(item.summary.length <= 301);
        assert.doesNotMatch(item.content_html ?? '', ACTIVE_CONTENT);
        for (const url of [item.url, item.image_url]) if (url) assert.match(url, HTTP_URL);
      }

      const sample = items.slice(0, 3).map((item) => ({
        ...item,
        content_html: item.content_html ? `${item.content_html.slice(0, 160)} (${item.content_html.length} chars)` : null,
      }));
      matchGolden(name, JSON.stringify({ feed, itemCount: items.length, sample }, null, 2));
    });
  });
  }
});
