import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  GONE_AFTER_MS,
  NEW_FEED,
  entryInterval,
  healthOf,
  nextUpdate,
  type FetchOutcome,
  type ScheduleState,
} from '@better-rss/server/schedule.ts';

const now = new Date('2026-11-23T12:00:00.000Z');
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3600_000).toISOString();
const state = (overrides: Partial<ScheduleState> = {}): ScheduleState => ({ ...NEW_FEED, ...overrides });
const context = (random = 0.5, followers = 10) => ({ now, random, followers });
const fetched = (overrides: Partial<Extract<FetchOutcome, { kind: 'fetched' }>> = {}): FetchOutcome => ({
  kind: 'fetched',
  status: 200,
  ms: 100,
  published: [],
  ttlMinutes: null,
  maxAgeS: null,
  movedTo: null,
  ...overrides,
});
const failed = (status: number | null = 500, ms = 100): FetchOutcome => ({ kind: 'failed', status, reason: 'http', ms });

describe('entryInterval', () => {
  const published = (count: number) => Array.from({ length: count }, (_, i) => hoursAgo(1 + (i * 160) / Math.max(count, 1)));

  it('is a day for a silent feed', () => assert.strictEqual(entryInterval([], now, 10), 86_400));
  it('is a day for one item a week', () => assert.strictEqual(entryInterval(published(1), now, 10), 86_400));
  it('is an hour for 168 items a week', () => assert.strictEqual(entryInterval(published(168), now, 10), 3600));
  it('never goes under five minutes', () => assert.strictEqual(entryInterval(published(10_000), now, 10), 300));
  it('floors at 15 minutes under three followers', () => {
    assert.strictEqual(entryInterval(published(10_000), now, 2), 900);
    assert.strictEqual(entryInterval(published(10_000), now, 3), 300);
  });
  it('ignores future, old and missing dates', () => {
    const dates = [hoursAgo(-5), hoursAgo(24 * 8), null, hoursAgo(2)];
    assert.strictEqual(entryInterval(dates, now, 10), 86_400);
  });
});

describe('healthOf', () => {
  it('is ok by default', () => assert.strictEqual(healthOf(state(), now), 'ok'));
  it('is slow over ten seconds on average', () => assert.strictEqual(healthOf(state({ fetch_ms_avg: 10_001 }), now), 'slow'));
  it('is failing at three errors', () => {
    assert.strictEqual(healthOf(state({ consecutive_errors: 2 }), now), 'ok');
    assert.strictEqual(healthOf(state({ consecutive_errors: 3 }), now), 'failing');
  });
  it('is gone after seven days of 404', () => {
    const since = new Date(now.getTime() - GONE_AFTER_MS).toISOString();
    assert.strictEqual(healthOf(state({ gone_since: since }), now), 'gone');
    assert.strictEqual(healthOf(state({ gone_since: new Date(now.getTime() - GONE_AFTER_MS + 1).toISOString() }), now), 'ok');
  });
  it('ranks gone over failing over slow', () => {
    const all = state({ gone_since: hoursAgo(24 * 8), consecutive_errors: 9, fetch_ms_avg: 20_000 });
    assert.strictEqual(healthOf(all, now), 'gone');
    assert.strictEqual(healthOf({ ...all, gone_since: null }, now), 'failing');
    assert.strictEqual(healthOf({ ...all, gone_since: null, consecutive_errors: 0 }, now), 'slow');
  });
});

describe('nextUpdate', () => {
  it('keeps the interval when content is unchanged', () => {
    const update = nextUpdate(state({ fetch_interval_s: 7200 }), { kind: 'unchanged', status: 304, ms: 50, movedTo: null }, context());
    assert.strictEqual(update.fetch_interval_s, 7200);
    assert.strictEqual(update.success, true);
    assert.strictEqual(update.last_status, 304);
  });

  it('lets ttl and max-age raise the interval', () => {
    const busy = Array.from({ length: 1000 }, () => hoursAgo(1));
    assert.strictEqual(nextUpdate(state(), fetched({ published: busy }), context()).fetch_interval_s, 605);
    assert.strictEqual(nextUpdate(state(), fetched({ published: busy, ttlMinutes: 60 }), context()).fetch_interval_s, 3600);
    assert.strictEqual(nextUpdate(state(), fetched({ published: busy, maxAgeS: 7200 }), context()).fetch_interval_s, 7200);
    assert.strictEqual(nextUpdate(state(), fetched({ published: busy, ttlMinutes: 99_999 }), context()).fetch_interval_s, 86_400);
  });

  it('doubles the backoff on failures and caps at a day', () => {
    const base = state({ fetch_interval_s: 3600 });
    const first = nextUpdate(base, failed(), context());
    assert.strictEqual(first.consecutive_errors, 1);
    assert.strictEqual(Date.parse(first.next_fetch_at) - now.getTime(), 3600_000);
    const second = nextUpdate({ ...base, consecutive_errors: 1 }, failed(), context());
    assert.strictEqual(Date.parse(second.next_fetch_at) - now.getTime(), 7200_000);
    const late = nextUpdate({ ...base, consecutive_errors: 9 }, failed(), context());
    assert.strictEqual(Date.parse(late.next_fetch_at) - now.getTime(), 86_400_000);
  });

  it('does not count a 429 as an error and honors Retry-After, at least 15 minutes', () => {
    const base = state({ consecutive_errors: 1 });
    const short = nextUpdate(base, { kind: 'throttled', status: 429, retryAfterS: 30 }, context());
    assert.strictEqual(short.consecutive_errors, 1);
    assert.strictEqual(short.success, false);
    assert.strictEqual(Date.parse(short.next_fetch_at) - now.getTime(), 900_000);
    const long = nextUpdate(base, { kind: 'throttled', status: 429, retryAfterS: 7200 }, context());
    assert.strictEqual(Date.parse(long.next_fetch_at) - now.getTime(), 7200_000);
    const none = nextUpdate(base, { kind: 'throttled', status: 503, retryAfterS: null }, context());
    assert.strictEqual(Date.parse(none.next_fetch_at) - now.getTime(), 900_000);
  });

  it('tracks gone_since across 404s and clears it on any other result', () => {
    const first = nextUpdate(state(), failed(404), context());
    assert.strictEqual(first.gone_since, now.toISOString());
    const later = new Date(now.getTime() + 86_400_000);
    const second = nextUpdate({ ...state(), gone_since: first.gone_since, consecutive_errors: 1 }, failed(410), { ...context(), now: later });
    assert.strictEqual(second.gone_since, now.toISOString());
    const other = nextUpdate({ ...state(), gone_since: first.gone_since }, failed(500), context());
    assert.strictEqual(other.gone_since, null);
    assert.strictEqual(nextUpdate({ ...state(), gone_since: first.gone_since }, fetched(), context()).gone_since, null);
  });

  it('turns gone after exactly seven days of 404', () => {
    const since = new Date(now.getTime() - GONE_AFTER_MS).toISOString();
    assert.strictEqual(nextUpdate(state({ gone_since: since, consecutive_errors: 5 }), failed(404), context()).health, 'gone');
    const almost = new Date(now.getTime() - GONE_AFTER_MS + 60_000).toISOString();
    assert.strictEqual(nextUpdate(state({ gone_since: almost, consecutive_errors: 5 }), failed(404), context()).health, 'failing');
  });

  it('flags slow from the moving average, not from one slow fetch', () => {
    const one = nextUpdate(state({ fetch_ms_avg: 500 }), fetched({ ms: 15_000 }), context());
    assert.strictEqual(one.health, 'ok');
    let current: ScheduleState = state({ fetch_ms_avg: 500 });
    let health: ReturnType<typeof nextUpdate>['health'] = one.health;
    for (let i = 0; i < 6; i++) {
      const update = nextUpdate(current, fetched({ ms: 15_000 }), context());
      current = { ...current, fetch_ms_avg: update.fetch_ms_avg };
      health = update.health;
    }
    assert.strictEqual(health, 'slow');
  });

  it('counts redirect hits only for the same target and moves on the third', () => {
    const outcome = (movedTo: string | null): FetchOutcome => ({ kind: 'unchanged', status: 200, ms: 10, movedTo });
    const a = nextUpdate(state(), outcome('https://new.test/feed'), context());
    assert.deepStrictEqual([a.redirect_hits, a.move_to], [1, null]);
    const b = nextUpdate({ ...state(), ...a }, outcome('https://new.test/feed'), context());
    assert.deepStrictEqual([b.redirect_hits, b.move_to], [2, null]);
    const other = nextUpdate({ ...state(), ...b }, outcome('https://other.test/feed'), context());
    assert.deepStrictEqual([other.redirect_hits, other.move_to], [1, null]);
    const c = nextUpdate({ ...state(), ...b }, outcome('https://new.test/feed'), context());
    assert.deepStrictEqual([c.redirect_hits, c.move_to], [3, 'https://new.test/feed']);
    const cleared = nextUpdate({ ...state(), ...b }, outcome(null), context());
    assert.deepStrictEqual([cleared.redirect_hits, cleared.redirect_url], [0, null]);
  });

  it('keeps jitter within ten percent', () => {
    const base = state({ fetch_interval_s: 1000 });
    const outcome: FetchOutcome = { kind: 'unchanged', status: 304, ms: 1, movedTo: null };
    const at = (random: number) => Date.parse(nextUpdate(base, outcome, context(random)).next_fetch_at) - now.getTime();
    assert.strictEqual(at(0), 900_000);
    assert.strictEqual(at(0.5), 1_000_000);
    assert.strictEqual(at(1), 1_100_000);
  });

  it('writes only schedule fields, never the feed identity', () => {
    const due = { ...state(), id: 'x', url: 'https://a.test', etag: 'e', followers: 5 };
    const update = nextUpdate(due, fetched(), context());
    assert.deepStrictEqual(Object.keys(update).sort(), [
        'consecutive_errors', 'fetch_interval_s', 'fetch_ms_avg', 'gone_since', 'health', 'last_error',
        'last_status', 'move_to', 'next_fetch_at', 'redirect_hits', 'redirect_url', 'success',
      ].sort());
  });
});
