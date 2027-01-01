import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { FeedCard, ItemCard } from './api.ts';
import { buildRows, markerRowIndex, type Row } from './timeline-rows.ts';

const card = (id: number): ItemCard => ({
  id,
  feed_id: 'f',
  url: null,
  title: `Item ${id}`,
  summary: '',
  image_url: null,
  published_at: null,
  sort_at: '2026-03-01T10:00:00Z',
  reader_ready: false,
  feed_title: 'Feed',
  feed_image_url: null,
  feed_kind: 'article',
  duration_s: null,
  media_url: null,
});
const feed = (id: string): FeedCard => ({
  id,
  title: id,
  section: null,
  description: null,
  image_url: null,
  kind: 'article',
});
const cards = (n: number) => Array.from({ length: n }, (_, i) => card(i + 1));

// One letter per row: i = item, m = marker, s = suggestion.
const shape = (rows: Row[]) => rows.map((row) => row.type[0]).join('');

describe('buildRows', () => {
  it('lists the items in order', () => {
    const rows = buildRows(cards(3), null, null);
    assert.strictEqual(shape(rows), 'iii');
    assert.deepStrictEqual(
      rows.map((row) => row.type === 'item' && row.card.id),
      [1, 2, 3],
    );
  });

  it('puts the marker before the item at its index', () => {
    const rows = buildRows(cards(3), 2, '2026-03-01T09:00:00Z');
    assert.strictEqual(shape(rows), 'iimi');
    assert.deepStrictEqual(rows[2], { type: 'marker', readAt: '2026-03-01T09:00:00Z' });
  });

  it('puts suggestions after the 3rd, 8th and 14th items', () => {
    const rows = buildRows(cards(15), null, null, [feed('a'), feed('b'), feed('c'), feed('d')]);
    assert.strictEqual(shape(rows), 'iiisiiiiisiiiiiisi');
    assert.deepStrictEqual(
      rows.flatMap((row) => (row.type === 'suggestion' ? [[row.feed.id, row.slot]] : [])),
      [
        ['a', 1],
        ['b', 2],
        ['c', 3],
      ],
    );
  });

  it('skips slots with no suggestion or no item', () => {
    assert.strictEqual(shape(buildRows(cards(9), null, null, [feed('a')])), 'iiisiiiiii');
    assert.strictEqual(shape(buildRows(cards(2), null, null, [feed('a')])), 'ii');
  });
});

describe('markerRowIndex', () => {
  it('finds the marker row, or -1', () => {
    assert.strictEqual(markerRowIndex(buildRows(cards(5), 3, null, [feed('a')])), 4);
    assert.strictEqual(markerRowIndex(buildRows(cards(5), null, null)), -1);
  });
});
