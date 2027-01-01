import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type { ItemCard } from '../src/lib/api.ts';
import { fromNative, nativeCalls } from './fake-player-deps.ts';

const { getPlayer, lengthOf, pauseAudio, playEpisode, resetPlayer, watchPlayback } = await import(
  '../src/lib/player.ts'
);

const episode = (id: number): ItemCard => ({
  id,
  feed_id: 'feed',
  url: null,
  title: `Episode ${id}`,
  summary: '',
  image_url: null,
  published_at: null,
  sort_at: '2026-12-01T00:00:00Z',
  reader_ready: false,
  feed_title: 'Show',
  feed_image_url: null,
  feed_kind: 'podcast',
  duration_s: 3600,
  media_url: `https://cdn.test/${id}.mp3`,
});

let saves: [number, number][] = [];
let watch: ReturnType<typeof watchPlayback>;

beforeEach(() => {
  resetPlayer();
  nativeCalls.length = 0;
  saves = [];
  watch = watchPlayback((itemId, position) => saves.push([itemId, position]));
});

afterEach(() => watch.stop());

/** The token native echoes for the most recent load. */
const currentToken = () =>
  Number(
    nativeCalls
      .findLast((call) => call.startsWith('load'))
      ?.split(' ')
      .at(-1),
  );

describe('saving playback positions', () => {
  it('saves every 15 s of play', () => {
    playEpisode(episode(1), undefined);
    fromNative({ position: 10, duration: 3600, playing: true, token: currentToken() });
    assert.deepStrictEqual(saves, []);
    fromNative({ position: 15, duration: 3600, playing: true, token: currentToken() });
    assert.deepStrictEqual(saves, [[1, 15]]);
  });

  it('saves the old episode when switching to another', () => {
    playEpisode(episode(1), undefined);
    fromNative({ position: 10, duration: 3600, playing: true, token: currentToken() });
    playEpisode(episode(2), undefined);
    assert.deepStrictEqual(saves, [[1, 10]]);
  });

  it('saves nothing when the player is reset on sign-out', () => {
    playEpisode(episode(1), undefined);
    fromNative({ position: 10, duration: 3600, playing: true, token: currentToken() });
    resetPlayer();
    assert.deepStrictEqual(saves, []);
  });
});

describe('status events', () => {
  it('drops a late event from the previous episode', () => {
    playEpisode(episode(1), undefined);
    const old = currentToken();
    playEpisode(episode(2), undefined);
    assert.notStrictEqual(currentToken(), old);
    fromNative({ position: 500, duration: 1800, playing: true, token: old });
    assert.strictEqual(getPlayer().status.position, 0);
    assert.strictEqual(lengthOf(episode(2)), 3600);
    assert.deepStrictEqual(saves, []);
  });
});

describe('pauseAudio', () => {
  it('pauses a playing episode', () => {
    playEpisode(episode(1), undefined);
    fromNative({ position: 5, duration: 3600, playing: true, token: currentToken() });
    nativeCalls.length = 0;
    pauseAudio();
    assert.deepStrictEqual(nativeCalls, ['pause']);
  });

  it('does nothing when idle or already paused', () => {
    pauseAudio();
    playEpisode(episode(1), undefined);
    fromNative({ position: 5, duration: 3600, playing: false, token: currentToken() });
    nativeCalls.length = 0;
    pauseAudio();
    assert.deepStrictEqual(nativeCalls, []);
  });
});
