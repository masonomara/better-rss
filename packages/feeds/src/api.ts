// The JSON contract between the `api` Edge Function and the app. Both import these types, so a change here fails
// typecheck on whichever side hasn't caught up. Types only: the app must not pull server code into its bundle.
import type { FeedKind } from './feed-types.ts';

/** What the user typed: a feed URL, a page that links to one, or a platform URL (YouTube, Reddit, Substack). */
export type InputKind = 'feed' | 'page' | 'platform';

/** POST /api/add-feed */
export type AddFeedRequest = { url: string; private?: boolean };

export type AddFeedError = 'invalid_url' | 'rate_limited' | 'unreachable' | 'blocked';

export type AddFeedResponse =
  | {
      result: 'found' | 'discovered';
      input_kind: InputKind;
      feed: {
        id: string;
        title: string;
        section: string | null;
        description: string | null;
        image_url: string | null;
        kind: FeedKind;
        is_private: boolean;
      };
    }
  | { result: 'no_feed'; input_kind: InputKind; domain: string }
  | { result: 'error'; reason: AddFeedError; domain: string | null };

/** POST /api/article */
export type ArticleRequest = { item_id: number };

export type ArticleResponse =
  | { source: 'feed' | 'extracted'; html: string; score: number | null }
  | { source: 'browser'; reason: 'site_rule' | 'no_content' | 'unreachable' | 'rate_limited' };
