import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { mapPool } from '../packages/server/src/pool.ts';
import { FetchError, safeFetch } from '../packages/server/src/safe-fetch.ts';

const dir = 'packages/core/fixtures/feeds';
const MAX_FIXTURE_BYTES = 400_000;
mkdirSync(dir, { recursive: true });

const urls = readFileSync('packages/core/fixtures/feeds.txt', 'utf8')
  .split('\n')
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith('#'));

const slug = (url: string) => url.replace(/^https?:\/\//, '').replace(/[^a-z0-9]+/gi, '-').slice(0, 80);

const outcomes = await mapPool(urls, 6, async (url) => {
  try {
    const res = await safeFetch(url);
    if (res.bytes.byteLength > MAX_FIXTURE_BYTES) {
      console.log('SKIP', url, `${res.bytes.byteLength} bytes`);
      return false;
    }
    writeFileSync(`${dir}/${slug(url)}.body`, res.bytes);
    writeFileSync(
      `${dir}/${slug(url)}.meta.json`,
      JSON.stringify(
        {
          url,
          finalUrl: res.canonicalUrl,
          status: res.status,
          contentType: res.headers.get('content-type'),
          bytes: res.bytes.byteLength,
        },
        null,
        2,
      ) + '\n',
    );
    console.log('ok  ', url);
    return true;
  } catch (error) {
    const reason = error instanceof FetchError ? `${error.reason}${error.status ? ` ${error.status}` : ''}` : String(error);
    console.log('FAIL', url, reason);
    return false;
  }
});

console.log(`${outcomes.filter(Boolean).length}/${urls.length} snapshotted`);
