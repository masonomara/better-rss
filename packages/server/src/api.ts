import type { FeedKind } from './types.ts';

export type FeedCard = {
  id: string;
  title: string;
  section: string | null;
  description: string | null;
  image_url: string | null;
  kind: FeedKind;
};

export type InputKind = 'feed' | 'page' | 'platform';

export type AddFeedResponse =
  | { result: 'found' | 'discovered'; input_kind: InputKind; feed: FeedCard }
  | { result: 'no_feed'; input_kind: InputKind; domain: string }
  | {
      result: 'error';
      reason: 'invalid_url' | 'rate_limited' | 'unreachable' | 'blocked';
      domain: string | null;
    };

export type ArticleResponse =
  | { source: 'feed' | 'extracted'; html: string; score: number | null }
  | { source: 'browser'; reason: 'site_rule' | 'no_content' | 'unreachable' | 'rate_limited' };
