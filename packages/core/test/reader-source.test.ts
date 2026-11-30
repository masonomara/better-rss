import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { hasEnoughText, pickReaderSource, readerBody, shouldExtract, siteMode } from '../src/reader-source.ts';

describe('pickReaderSource', () => {
  const good = { ok: true, words: 900, score: 0.95 };

  it('obeys a browser rule', () => expect(pickReaderSource('browser', 1000, good)).toBe('browser'));
  it('keeps long feed text', () => expect(pickReaderSource('auto', 150, good)).toBe('feed'));
  it('uses a good extraction for short feed text', () => expect(pickReaderSource('auto', 20, good)).toBe('extracted'));
  it('ignores a poor extraction', () => expect(pickReaderSource('auto', 60, { ok: true, words: 900, score: 0.3 })).toBe('feed'));
  it('ignores an extraction shorter than the feed', () => {
    expect(pickReaderSource('auto', 100, { ok: true, words: 90, score: 0.9 })).toBe('feed');
  });
  it('never extracts under a feed rule', () => expect(pickReaderSource('feed', 60, good)).toBe('feed'));
  it('opens the browser when there is too little text', () => {
    expect(pickReaderSource('auto', 39, { ok: false, words: 0, score: 0 })).toBe('browser');
    expect(pickReaderSource('auto', 0, null)).toBe('browser');
  });
});

describe('shouldExtract', () => {
  it('only extracts short feed text under auto', () => {
    expect(shouldExtract('auto', 149)).toBe(true);
    expect(shouldExtract('auto', 150)).toBe(false);
    expect(shouldExtract('feed', 10)).toBe(false);
    expect(shouldExtract('browser', 10)).toBe(false);
  });
});

describe('siteMode', () => {
  it('falls back to auto', () => {
    expect(siteMode('browser')).toBe('browser');
    expect(siteMode('nonsense')).toBe('auto');
    expect(siteMode(null)).toBe('auto');
  });
});

describe('spike B labels', () => {
  type Result = { id: string; ok: boolean; words: number; score: number };
  const results: Result[] = JSON.parse(readFileSync(new URL('../../../docs/spikes/B-results.json', import.meta.url), 'utf8'));
  const labels: Record<string, string> = JSON.parse(readFileSync(new URL('../../../docs/spikes/B-labels.json', import.meta.url), 'utf8'));
  const choose = (result: Result) => pickReaderSource('auto', 0, result);

  it('keeps every bad page out of the reader except dancarlin.com, which needs a site rule', () => {
    const extracted = results.filter((result) => labels[result.id] === 'bad' && choose(result) === 'extracted').map((r) => r.id);
    expect(extracted).toEqual(['08']);
  });

  it('extracts every good page over 300 words', () => {
    const missed = results.filter((r) => labels[r.id] === 'good' && r.words > 300 && choose(r) !== 'extracted').map((r) => r.id);
    expect(missed).toEqual([]);
  });
});

describe('hasEnoughText', () => {
  it('counts words outside tags', () => {
    expect(hasEnoughText(`<p>${Array.from({ length: 150 }, () => 'w').join(' ')}</p>`)).toBe(true);
    expect(hasEnoughText(`<p>${Array.from({ length: 149 }, () => 'w').join(' ')}</p>`)).toBe(false);
    expect(hasEnoughText(`<a href="${'x '.repeat(200)}">short</a>`)).toBe(false);
    expect(hasEnoughText(null)).toBe(false);
  });
});

describe('readerBody', () => {
  const long = `<p>${'word '.repeat(200)}</p>`;
  const short = '<p>A short summary from the feed.</p>';

  it('shows the article once it loads', () => expect(readerBody({ source: 'extracted', html: '<p>full</p>' }, false, short)).toEqual({ html: '<p>full</p>' }));
  it('shows long feed text while the article loads', () => expect(readerBody(undefined, false, long)).toEqual({ html: long }));
  it('waits for the article when the feed text is short', () => expect(readerBody(undefined, false, short)).toBe('loading'));
  it('hands off to the browser when the article says so', () => expect(readerBody({ source: 'browser' }, false, short)).toBe('browser'));
  it('falls back to short feed text when the article fails', () => expect(readerBody(undefined, true, short)).toEqual({ html: short }));
  it('opens the browser when the article fails and the feed has no text', () => expect(readerBody(undefined, true, '<p> </p>')).toBe('browser'));
});
