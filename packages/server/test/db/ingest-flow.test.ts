import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { ingestUrl } from '@better-rss/server/ingest.ts';
import { fixture, fixtureFetcher } from '../support.ts';
import { createDb } from './harness.ts';
import { pgliteStore } from './pglite-store.ts';

const rss = 'application/rss+xml';
const now = () => new Date('2026-11-20T12:00:00Z');

let db: PGlite;

beforeAll(async () => {
  db = await createDb();
});

describe('ingestUrl against the real schema', () => {
  it('discovers once, then finds with nothing new', async () => {
    const store = pgliteStore(db);
    const routes = {
      'https://blog.test/': { body: fixture('pages/wordpress.html') },
      'https://blog.test/feed/': { body: fixture('cases/nyt-pipes.xml'), type: rss, etag: '"v1"' },
    };

    const first = await ingestUrl('blog.test', { store, fetcher: fixtureFetcher(routes), now });
    expect(first).toMatchObject({ result: 'discovered', inputKind: 'page', inserted: 2 });

    const second = await ingestUrl('https://blog.test/?utm_source=x', { store, fetcher: fixtureFetcher(routes), now });
    expect(second).toMatchObject({ result: 'found', inserted: 0 });

    const later = () => new Date(Date.now() + 3600_000);
    const revalidated = fixtureFetcher(routes);
    const third = await ingestUrl('https://blog.test/feed/', { store, fetcher: revalidated, now: later });
    expect(third).toMatchObject({ result: 'found', inserted: 0 });
    expect(revalidated.validators[0]).toMatchObject({ etag: '"v1"' });

    const rows = await db.query<{ title: string; section: string; items: number; status: number; next: string }>(
      `select f.title, f.section, (select count(*)::int from public.items i where i.feed_id = f.id) as items,
              f.last_status as status, f.next_fetch_at::text as next from public.feeds f`,
    );
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]).toMatchObject({ title: 'New York Times', section: 'Most Popular', items: 2, status: 304 });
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
      expect(result, name).toMatchObject({ result: 'discovered' });
    }
    const future = await db.query<{ n: number }>(`select count(*)::int as n from public.items where sort_at > '2026-11-20T12:00:00Z'`);
    expect(future.rows[0]?.n).toBe(0);
  });
});
