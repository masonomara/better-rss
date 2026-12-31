import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type { ItemCard } from '../src/lib/api.ts';
import { fromNative, nativeCalls } from './fake-player-deps.ts';

const { playEpisode, resetPlayer, watchPlayback } = await import('../src/lib/player.ts');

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

describe('saving playback positions', () => {
  it('saves every 15 s of play', () => {
    playEpisode(episode(1), undefined);
    fromNative({ position: 10, duration: 3600, playing: true });
    assert.deepStrictEqual(saves, []);
    fromNative({ position: 15, duration: 3600, playing: true });
    assert.deepStrictEqual(saves, [[1, 15]]);
  });

  it('saves the old episode when switching to another', () => {
    playEpisode(episode(1), undefined);
    fromNative({ position: 10, duration: 3600, playing: true });
    playEpisode(episode(2), undefined);
    assert.deepStrictEqual(saves, [[1, 10]]);
  });

  it('saves nothing when the player is reset on sign-out', () => {
    playEpisode(episode(1), undefined);
    fromNative({ position: 10, duration: 3600, playing: true });
    resetPlayer();
    assert.deepStrictEqual(saves, []);
  });
});
