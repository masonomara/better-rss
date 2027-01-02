import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readerBody } from './reader-source.ts';

const words = (n: number) => `<p>${Array.from({ length: n }, () => 'word').join(' ')}</p>`;

describe('readerBody', () => {
  it('shows the loaded article', () => {
    assert.deepStrictEqual(readerBody({ source: 'extracted', html: '<p>a</p>' }, false, words(500)), {
      html: '<p>a</p>',
    });
    assert.deepStrictEqual(readerBody({ source: 'feed', html: '<p>b</p>' }, false, null), { html: '<p>b</p>' });
  });

  it('opens the browser when the article says to', () => {
    assert.strictEqual(readerBody({ source: 'browser' }, false, words(500)), 'browser');
  });

  it('shows feed text of 150 words or more while the article loads', () => {
    assert.deepStrictEqual(readerBody(undefined, false, words(150)), { html: words(150) });
  });

  it('spins while the article loads if the feed text is short', () => {
    assert.strictEqual(readerBody(undefined, false, words(149)), 'loading');
    assert.strictEqual(readerBody(undefined, false, null), 'loading');
  });

  it('counts words, not markup', () => {
    const tagHeavy = `<div class="a very long class list"><img src="x"></div>${words(149)}`;
    assert.strictEqual(readerBody(undefined, false, tagHeavy), 'loading');
  });

  it('falls back to any feed text when the article fails', () => {
    assert.deepStrictEqual(readerBody(undefined, true, words(3)), { html: words(3) });
  });

  it('opens the browser when the article fails and the feed has no text', () => {
    assert.strictEqual(readerBody(undefined, true, undefined), 'browser');
    assert.strictEqual(readerBody(undefined, true, '<img src="x">'), 'browser');
  });
});
