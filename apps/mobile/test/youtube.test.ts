import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { allowedInPlayer, EMBED_ORIGIN, parseVideoMessage, videoHtml, youtubeVideoId } from '../src/lib/youtube.ts';

const ID = 'dQw4w9WgXcQ';

describe('youtubeVideoId', () => {
  for (const url of [
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com/watch?v=${ID}&t=30s`,
    `https://m.youtube.com/watch?v=${ID}`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://m.youtube.com/shorts/${ID}?feature=share`,
    `https://youtu.be/${ID}`,
  ]) {
    it(`reads ${url}`, () => assert.strictEqual(youtubeVideoId(url), ID));
  }

  for (const url of [
    null,
    '',
    'not a url',
    `https://www.youtube.com.evil.test/watch?v=${ID}`,
    `https://vimeo.com/watch?v=${ID}`,
    'https://www.youtube.com/watch?v=<script>',
    'https://www.youtube.com/watch?v=dQw4w9WgXc',
    'https://www.youtube.com/watch?v=dQw4w9WgXcQQ',
    'https://www.youtube.com/shorts/</script>',
    'https://youtu.be/',
    'https://www.youtube.com/@mkbhd',
  ]) {
    it(`rejects ${String(url)}`, () => assert.strictEqual(youtubeVideoId(url), null));
  }
});

describe('videoHtml', () => {
  it('embeds the ID and the origin', () => {
    const html = videoHtml(ID);
    assert.ok(html.includes(`videoId: "${ID}"`));
    assert.ok(html.includes(`origin: "${EMBED_ORIGIN}"`));
    assert.ok(html.includes('src="https://www.youtube.com/iframe_api" onerror='));
  });

  it('refuses anything that is not an 11-character ID', () => {
    assert.throws(() => videoHtml('"});alert(1)//'));
    assert.throws(() => videoHtml(''));
  });
});

describe('parseVideoMessage', () => {
  const msg = (value: unknown) => parseVideoMessage(JSON.stringify(value));

  it('maps player states', () => {
    assert.deepStrictEqual(msg({ type: 'state', state: 1 }), { type: 'playing' });
    assert.deepStrictEqual(msg({ type: 'state', state: 2 }), { type: 'paused' });
    assert.deepStrictEqual(msg({ type: 'state', state: 0 }), { type: 'ended' });
    assert.strictEqual(msg({ type: 'state', state: 3 }), null);
    assert.strictEqual(msg({ type: 'state', state: '1' }), null);
  });

  it('reads ready, unavailable, and errors with a numeric code', () => {
    assert.deepStrictEqual(msg({ type: 'ready' }), { type: 'ready' });
    assert.deepStrictEqual(msg({ type: 'unavailable' }), { type: 'unavailable' });
    assert.deepStrictEqual(msg({ type: 'error', code: 150 }), { type: 'error', code: 150 });
    assert.strictEqual(msg({ type: 'error', code: '150' }), null);
    assert.strictEqual(msg({ type: 'error' }), null);
  });

  it('ignores junk, unknown types, and non-JSON', () => {
    assert.strictEqual(parseVideoMessage('not json'), null);
    assert.strictEqual(msg(null), null);
    assert.strictEqual(msg(42), null);
    assert.strictEqual(msg({ type: 'navigate', url: 'https://evil.test' }), null);
  });
});

describe('allowedInPlayer', () => {
  for (const url of [
    EMBED_ORIGIN,
    `${EMBED_ORIGIN}/`,
    `${EMBED_ORIGIN}/index.html`,
    `https://www.youtube.com/embed/${ID}?autoplay=1`,
  ]) {
    it(`allows ${url} as the top frame`, () => assert.strictEqual(allowedInPlayer(url, true), true));
  }

  for (const url of [
    `${EMBED_ORIGIN}.example.com/`,
    `${EMBED_ORIGIN}@example.com/`,
    `${EMBED_ORIGIN}:8443/`,
    `http://com.masonomara.betterrss/`,
    `https://www.youtube.com/watch?v=${ID}`,
    'https://www.youtube.com/embedded/',
    'https://example.com/',
    'not a url',
  ]) {
    it(`sends ${url} out of the player`, () => assert.strictEqual(allowedInPlayer(url, true), false));
  }

  it('allows any subframe', () => assert.strictEqual(allowedInPlayer('https://example.com/', false), true));
});
