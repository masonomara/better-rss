import type { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { ingestUrl } from '@better-rss/server/ingest.ts';
import { fixture, fixtureFetcher } from '../support.ts';
import { createDb } from './harness.ts';
import { pgliteStore } from './pglite-store.ts';

const rss = 'application/rss+xml';
const now = () => new Date('2026-11-20T12:00:00Z');

let db: PGlite;

before(async () => {
  db = await createDb();
});

describe('ingestUrl against the real schema', () => {
  it('discovers once, then finds with nothing new', async () => {
    const store = pgliteStore(db);
    const routes = {
      'https://blog.test/': { body: '<link rel="alternate" type="application/rss+xml" href="https://blog.test/feed/">' },
      'https://blog.test/feed/': { body: fixture('cases/nyt-pipes.xml'), type: rss, etag: '"v1"' },
    };

    const first = await ingestUrl('blog.test', { store, fetcher: fixtureFetcher(routes), now });
    assert.partialDeepStrictEqual(first, { result: 'discovered', inputKind: 'page', inserted: 2 });

    const second = await ingestUrl('https://blog.test/?utm_source=x', { store, fetcher: fixtureFetcher(routes), now });
    assert.partialDeepStrictEqual(second, { result: 'found', inserted: 0 });

    const later = () => new Date(Date.now() + 3600_000);
    const revalidated = fixtureFetcher(routes);
    const third = await ingestUrl('https://blog.test/feed/', { store, fetcher: revalidated, now: later });
    assert.partialDeepStrictEqual(third, { result: 'found', inserted: 0 });
    assert.partialDeepStrictEqual(revalidated.validators[0], { etag: '"v1"' });

    const rows = await db.query<{ title: string; section: string; items: number; status: number; next: string }>(
      `select f.title, f.section, (select count(*)::int from public.items i where i.feed_id = f.id) as items,
              f.last_status as status, f.next_fetch_at::text as next from public.feeds f`,
    );
    assert.strictEqual(rows.rows.length, 1);
    assert.partialDeepStrictEqual(rows.rows[0], { title: 'New York Times', section: 'Most Popular', items: 2, status: 304 });
  });

  it('stores every hand-written case without violating a constraint', async () => {
    const store = pgliteStore(db);
    const cases = [
      ['bad-dates.xml', 'application/rss+xml'],
      ['entities.xml', 'application/rss+xml'],
      ['duplicate-guids.xml', 'application/rss+xml'],
      ['no-guid-no-link.xml', 'application/rss+xml'],
      ['relative-urls.xml', 'application/rss+xml'],
      ['tracking-pixel.xml', 'application/rss+xml'],
      ['script-and-handlers.xml', 'application/rss+xml'],
      ['atom-xhtml.xml', 'application/atom+xml'],
      ['json-feed.json', 'application/feed+json'],
      ['rdf.xml', 'application/rdf+xml'],
      ['podcast.xml', 'application/rss+xml'],
    ] as const;
    for (const [name, type] of cases) {
      const url = `https://cases.test/${name}`;
      const result = await ingestUrl(url, { store, fetcher: fixtureFetcher({ [url]: { body: fixture(`cases/${name}`), type } }), now });
      assert.partialDeepStrictEqual(result, { result: 'discovered' }, name);
    }
    const future = await db.query<{ n: number }>(`select count(*)::int as n from public.items where sort_at > '2026-11-20T12:00:00Z'`);
    assert.strictEqual(future.rows[0]?.n, 0);
  });
});
