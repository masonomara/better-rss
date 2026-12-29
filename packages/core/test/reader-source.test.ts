import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hasEnoughText, pickReaderSource, readerBody, shouldExtract, siteMode } from '../src/reader-source.ts';

describe('pickReaderSource', () => {
  const good = { ok: true, words: 900, score: 0.95 };

  it('obeys a browser rule', () => assert.strictEqual(pickReaderSource('browser', 1000, good), 'browser'));
  it('keeps long feed text', () => assert.strictEqual(pickReaderSource('auto', 150, good), 'feed'));
  it('uses a good extraction for short feed text', () => assert.strictEqual(pickReaderSource('auto', 20, good), 'extracted'));
  it('ignores a poor extraction', () => assert.strictEqual(pickReaderSource('auto', 60, { ok: true, words: 900, score: 0.3 }), 'feed'));
  it('ignores an extraction shorter than the feed', () => {
    assert.strictEqual(pickReaderSource('auto', 100, { ok: true, words: 90, score: 0.9 }), 'feed');
  });
  it('never extracts under a feed rule', () => assert.strictEqual(pickReaderSource('feed', 60, good), 'feed'));
  it('opens the browser when there is too little text', () => {
    assert.strictEqual(pickReaderSource('auto', 39, { ok: false, words: 0, score: 0 }), 'browser');
    assert.strictEqual(pickReaderSource('auto', 0, null), 'browser');
  });
});

describe('shouldExtract', () => {
  it('only extracts short feed text under auto', () => {
    assert.strictEqual(shouldExtract('auto', 149), true);
    assert.strictEqual(shouldExtract('auto', 150), false);
    assert.strictEqual(shouldExtract('feed', 10), false);
    assert.strictEqual(shouldExtract('browser', 10), false);
  });
});

describe('siteMode', () => {
  it('falls back to auto', () => {
    assert.strictEqual(siteMode('browser'), 'browser');
    assert.strictEqual(siteMode('nonsense'), 'auto');
    assert.strictEqual(siteMode(null), 'auto');
  });
});

describe('spike B labels', () => {
  type Result = { id: string; ok: boolean; words: number; score: number };
  const results: Result[] = JSON.parse(readFileSync(new URL('./fixtures/B-results.json', import.meta.url), 'utf8'));
  const labels: Record<string, string> = JSON.parse(readFileSync(new URL('./fixtures/B-labels.json', import.meta.url), 'utf8'));
  const choose = (result: Result) => pickReaderSource('auto', 0, result);

  it('keeps every bad page out of the reader except dancarlin.com, which needs a site rule', () => {
    const extracted = results.filter((result) => labels[result.id] === 'bad' && choose(result) === 'extracted').map((r) => r.id);
    assert.deepStrictEqual(extracted, ['08']);
  });

  it('extracts every good page over 300 words', () => {
    const missed = results.filter((r) => labels[r.id] === 'good' && r.words > 300 && choose(r) !== 'extracted').map((r) => r.id);
    assert.deepStrictEqual(missed, []);
  });
});

describe('hasEnoughText', () => {
  it('counts words outside tags', () => {
    assert.strictEqual(hasEnoughText(`<p>${Array.from({ length: 150 }, () => 'w').join(' ')}</p>`), true);
    assert.strictEqual(hasEnoughText(`<p>${Array.from({ length: 149 }, () => 'w').join(' ')}</p>`), false);
    assert.strictEqual(hasEnoughText(`<a href="${'x '.repeat(200)}">short</a>`), false);
    assert.strictEqual(hasEnoughText(null), false);
  });
});

describe('readerBody', () => {
  const long = `<p>${'word '.repeat(200)}</p>`;
  const short = '<p>A short summary from the feed.</p>';

  it('shows the article once it loads', () => assert.deepStrictEqual(readerBody({ source: 'extracted', html: '<p>full</p>' }, false, short), { html: '<p>full</p>' }));
  it('shows long feed text while the article loads', () => assert.deepStrictEqual(readerBody(undefined, false, long), { html: long }));
  it('waits for the article when the feed text is short', () => assert.strictEqual(readerBody(undefined, false, short), 'loading'));
  it('hands off to the browser when the article says so', () => assert.strictEqual(readerBody({ source: 'browser' }, false, short), 'browser'));
  it('falls back to short feed text when the article fails', () => assert.deepStrictEqual(readerBody(undefined, true, short), { html: short }));
  it('opens the browser when the article fails and the feed has no text', () => assert.strictEqual(readerBody(undefined, true, '<p> </p>'), 'browser'));
});
