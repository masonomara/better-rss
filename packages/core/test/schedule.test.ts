import { describe, expect, it } from 'vitest';
import {
  GONE_AFTER_MS,
  NEW_FEED,
  entryInterval,
  healthOf,
  nextUpdate,
  type FetchOutcome,
  type ScheduleState,
} from '../src/schedule.ts';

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

  it('is a day for a silent feed', () => expect(entryInterval([], now, 10)).toBe(86_400));
  it('is a day for one item a week', () => expect(entryInterval(published(1), now, 10)).toBe(86_400));
  it('is an hour for 168 items a week', () => expect(entryInterval(published(168), now, 10)).toBe(3600));
  it('never goes under five minutes', () => expect(entryInterval(published(10_000), now, 10)).toBe(300));
  it('floors at 15 minutes under three followers', () => {
    expect(entryInterval(published(10_000), now, 2)).toBe(900);
    expect(entryInterval(published(10_000), now, 3)).toBe(300);
  });
  it('ignores future, old and missing dates', () => {
    const dates = [hoursAgo(-5), hoursAgo(24 * 8), null, hoursAgo(2)];
    expect(entryInterval(dates, now, 10)).toBe(86_400);
  });
});

describe('healthOf', () => {
  it('is ok by default', () => expect(healthOf(state(), now)).toBe('ok'));
  it('is slow over ten seconds on average', () => expect(healthOf(state({ fetch_ms_avg: 10_001 }), now)).toBe('slow'));
  it('is failing at three errors', () => {
    expect(healthOf(state({ consecutive_errors: 2 }), now)).toBe('ok');
    expect(healthOf(state({ consecutive_errors: 3 }), now)).toBe('failing');
  });
  it('is gone after seven days of 404', () => {
    const since = new Date(now.getTime() - GONE_AFTER_MS).toISOString();
    expect(healthOf(state({ gone_since: since }), now)).toBe('gone');
    expect(healthOf(state({ gone_since: new Date(now.getTime() - GONE_AFTER_MS + 1).toISOString() }), now)).toBe('ok');
  });
  it('ranks gone over failing over slow', () => {
    const all = state({ gone_since: hoursAgo(24 * 8), consecutive_errors: 9, fetch_ms_avg: 20_000 });
    expect(healthOf(all, now)).toBe('gone');
    expect(healthOf({ ...all, gone_since: null }, now)).toBe('failing');
    expect(healthOf({ ...all, gone_since: null, consecutive_errors: 0 }, now)).toBe('slow');
  });
});

describe('nextUpdate', () => {
  it('keeps the interval when content is unchanged', () => {
    const update = nextUpdate(state({ fetch_interval_s: 7200 }), { kind: 'unchanged', status: 304, ms: 50, movedTo: null }, context());
    expect(update.fetch_interval_s).toBe(7200);
    expect(update.success).toBe(true);
    expect(update.last_status).toBe(304);
  });

  it('lets ttl and max-age raise the interval', () => {
    const busy = Array.from({ length: 1000 }, () => hoursAgo(1));
    expect(nextUpdate(state(), fetched({ published: busy }), context()).fetch_interval_s).toBe(605);
    expect(nextUpdate(state(), fetched({ published: busy, ttlMinutes: 60 }), context()).fetch_interval_s).toBe(3600);
    expect(nextUpdate(state(), fetched({ published: busy, maxAgeS: 7200 }), context()).fetch_interval_s).toBe(7200);
    expect(nextUpdate(state(), fetched({ published: busy, ttlMinutes: 99_999 }), context()).fetch_interval_s).toBe(86_400);
  });

  it('doubles the backoff on failures and caps at a day', () => {
    const base = state({ fetch_interval_s: 3600 });
    const first = nextUpdate(base, failed(), context());
    expect(first.consecutive_errors).toBe(1);
    expect(Date.parse(first.next_fetch_at) - now.getTime()).toBe(3600_000);
    const second = nextUpdate({ ...base, consecutive_errors: 1 }, failed(), context());
    expect(Date.parse(second.next_fetch_at) - now.getTime()).toBe(7200_000);
    const late = nextUpdate({ ...base, consecutive_errors: 9 }, failed(), context());
    expect(Date.parse(late.next_fetch_at) - now.getTime()).toBe(86_400_000);
  });

  it('does not count a 429 as an error and honors Retry-After, at least 15 minutes', () => {
    const base = state({ consecutive_errors: 1 });
    const short = nextUpdate(base, { kind: 'throttled', status: 429, retryAfterS: 30 }, context());
    expect(short.consecutive_errors).toBe(1);
    expect(short.success).toBe(false);
    expect(Date.parse(short.next_fetch_at) - now.getTime()).toBe(900_000);
    const long = nextUpdate(base, { kind: 'throttled', status: 429, retryAfterS: 7200 }, context());
    expect(Date.parse(long.next_fetch_at) - now.getTime()).toBe(7200_000);
    const none = nextUpdate(base, { kind: 'throttled', status: 503, retryAfterS: null }, context());
    expect(Date.parse(none.next_fetch_at) - now.getTime()).toBe(900_000);
  });

  it('tracks gone_since across 404s and clears it on any other result', () => {
    const first = nextUpdate(state(), failed(404), context());
    expect(first.gone_since).toBe(now.toISOString());
    const later = new Date(now.getTime() + 86_400_000);
    const second = nextUpdate({ ...state(), gone_since: first.gone_since, consecutive_errors: 1 }, failed(410), { ...context(), now: later });
    expect(second.gone_since).toBe(now.toISOString());
    const other = nextUpdate({ ...state(), gone_since: first.gone_since }, failed(500), context());
    expect(other.gone_since).toBeNull();
    expect(nextUpdate({ ...state(), gone_since: first.gone_since }, fetched(), context()).gone_since).toBeNull();
  });

  it('turns gone after exactly seven days of 404', () => {
    const since = new Date(now.getTime() - GONE_AFTER_MS).toISOString();
    expect(nextUpdate(state({ gone_since: since, consecutive_errors: 5 }), failed(404), context()).health).toBe('gone');
    const almost = new Date(now.getTime() - GONE_AFTER_MS + 60_000).toISOString();
    expect(nextUpdate(state({ gone_since: almost, consecutive_errors: 5 }), failed(404), context()).health).toBe('failing');
  });

  it('flags slow from the moving average, not from one slow fetch', () => {
    const one = nextUpdate(state({ fetch_ms_avg: 500 }), fetched({ ms: 15_000 }), context());
    expect(one.health).toBe('ok');
    let current: ScheduleState = state({ fetch_ms_avg: 500 });
    let health = one.health;
    for (let i = 0; i < 6; i++) {
      const update = nextUpdate(current, fetched({ ms: 15_000 }), context());
      current = { ...current, fetch_ms_avg: update.fetch_ms_avg };
      health = update.health;
    }
    expect(health).toBe('slow');
  });

  it('counts redirect hits only for the same target and moves on the third', () => {
    const outcome = (movedTo: string | null): FetchOutcome => ({ kind: 'unchanged', status: 200, ms: 10, movedTo });
    const a = nextUpdate(state(), outcome('https://new.test/feed'), context());
    expect([a.redirect_hits, a.move_to]).toEqual([1, null]);
    const b = nextUpdate({ ...state(), ...a }, outcome('https://new.test/feed'), context());
    expect([b.redirect_hits, b.move_to]).toEqual([2, null]);
    const other = nextUpdate({ ...state(), ...b }, outcome('https://other.test/feed'), context());
    expect([other.redirect_hits, other.move_to]).toEqual([1, null]);
    const c = nextUpdate({ ...state(), ...b }, outcome('https://new.test/feed'), context());
    expect([c.redirect_hits, c.move_to]).toEqual([3, 'https://new.test/feed']);
    const cleared = nextUpdate({ ...state(), ...b }, outcome(null), context());
    expect([cleared.redirect_hits, cleared.redirect_url]).toEqual([0, null]);
  });

  it('keeps jitter within ten percent', () => {
    const base = state({ fetch_interval_s: 1000 });
    const outcome: FetchOutcome = { kind: 'unchanged', status: 304, ms: 1, movedTo: null };
    const at = (random: number) => Date.parse(nextUpdate(base, outcome, context(random)).next_fetch_at) - now.getTime();
    expect(at(0)).toBe(900_000);
    expect(at(0.5)).toBe(1_000_000);
    expect(at(1)).toBe(1_100_000);
  });

  it('writes only schedule fields, never the feed identity', () => {
    const due = { ...state(), id: 'x', url: 'https://a.test', etag: 'e', followers: 5 };
    const update = nextUpdate(due, fetched(), context());
    expect(Object.keys(update).sort()).toEqual(
      [
        'consecutive_errors', 'fetch_interval_s', 'fetch_ms_avg', 'gone_since', 'health', 'last_error',
        'last_status', 'move_to', 'next_fetch_at', 'redirect_hits', 'redirect_url', 'success',
      ].sort(),
    );
  });
});
