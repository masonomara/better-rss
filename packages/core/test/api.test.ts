import { describe, expect, it } from 'vitest';
import type { Database } from '@better-rss/core/database.types.ts';
import {
  asFeedCards,
  asFeedPage,
  asItemCards,
  asSavedCards,
  asTagRows,
  asTopics,
  type FeedCard,
  type ItemCard,
} from '@better-rss/core/api.ts';

type Fn = Database['public']['Functions'];

const feedCards = (rows: Fn['explore_popular']['Returns'] | Fn['explore_random']['Returns'] | Fn['topic_feeds']['Returns'] | Fn['search_feeds']['Returns']): FeedCard[] =>
  asFeedCards(rows);
const itemCards = (rows: Fn['get_timeline']['Returns'] | Fn['get_feed_items']['Returns']): ItemCard[] => asItemCards(rows);

describe('api row types', () => {
  it('maps every feed-card RPC with the same row shape', () => {
    const row = { id: 'f', title: 'T', section: 'S', description: 'D', image_url: 'https://e.com/i.png', kind: 'article' } as const;
    expect(feedCards([row])).toEqual([row]);
  });

  it('maps the timeline and the feed page items with the same row shape', () => {
    expect(itemCards([])).toEqual([]);
    expect(asSavedCards([])).toEqual([]);
  });

  it('keeps the feed page header, the topics and the tags as the RPCs return them', () => {
    const page = {
      id: 'f',
      title: 'T',
      section: 'S',
      description: 'D',
      image_url: 'https://e.com/i.png',
      kind: 'article',
      site_url: 'https://e.com',
      health: 'ok',
      last_success_at: '2026-11-20T00:00:00Z',
    } as const;
    expect(asFeedPage(page)).toEqual(page);
    expect(asTopics([{ id: 't', slug: 's', name: 'S' }])).toHaveLength(1);
    expect(asTagRows([{ id: 'a', name: 'News', feed_ids: ['f'] }])[0]?.feed_ids).toEqual(['f']);
  });
});
