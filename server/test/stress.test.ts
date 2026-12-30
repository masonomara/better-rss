import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MAX_ITEMS_PER_INGEST, normalizeFeed } from '@better-rss/server/normalize.ts';
import { parseFeedBody } from '@better-rss/server/parse.ts';

const fetchedAt = new Date('2026-11-20T12:00:00Z');
const FEED_URL = 'https://stress.example/feed';

const rssWith = (items: string) =>
  `<?xml version="1.0"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>Stress</title><link>https://stress.example</link><description>d</description>${items}</channel></rss>`;

async function run(xml: string) {
  const started = performance.now();
  const normalized = await normalizeFeed(parseFeedBody(xml), { feedUrl: FEED_URL, fetchedAt });
  return { ...normalized, ms: performance.now() - started };
}

describe('stress', () => {
  it('caps a 1,000-item feed at the newest items and stays fast', async () => {
    const items = Array.from(
      { length: 1000 },
      (_, i) =>
        `<item><title>Item ${i}</title><link>https://stress.example/${i}</link><guid>g${i}</guid><pubDate>${new Date(Date.UTC(2026, 0, 1, 0, i)).toUTCString()}</pubDate><description>Summary ${i}</description></item>`,
    ).join('');
    const { items: rows, ms } = await run(rssWith(items));
    assert.strictEqual(rows.length, MAX_ITEMS_PER_INGEST);
    assert.strictEqual(rows[0]?.title, 'Item 999');
    assert.ok(ms < 2000);
  });

  it('handles very large content:encoded bodies', async () => {
    const paragraph = '<p>' + 'lorem ipsum dolor sit amet '.repeat(40) + '<a href="/x">link</a></p>';
    const body = paragraph.repeat(200);
    const items = Array.from(
      { length: 40 },
      (_, i) =>
        `<item><title>Big ${i}</title><guid>b${i}</guid><content:encoded><![CDATA[${body}]]></content:encoded></item>`,
    ).join('');
    const xml = rssWith(items);
    assert.ok(xml.length > 8_000_000);
    const { items: rows, ms } = await run(xml);
    assert.strictEqual(rows.length, 40);
    assert.ok((rows[0]?.summary.length ?? Infinity) <= 301);
    assert.ok(ms < 15_000);
  });
});
