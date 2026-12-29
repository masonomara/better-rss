import type { Database } from '@better-rss/core/database.types.ts';

export type FeedHealth = Database['public']['Enums']['feed_health'];

export const MIN_INTERVAL_S = 5 * 60;
export const FEW_FOLLOWERS = 3;
export const FEW_FOLLOWERS_FLOOR_S = 15 * 60;
export const MAX_INTERVAL_S = 24 * 60 * 60;
export const THROTTLE_WAIT_S = 15 * 60;
export const JITTER = 0.1;
export const SLOW_MS = 10_000;
export const FAILING_AFTER = 3;
export const GONE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
export const REDIRECT_HITS_TO_MOVE = 3;

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MS_WEIGHT = 0.3;

export type ScheduleState = {
  fetch_interval_s: number;
  consecutive_errors: number;
  gone_since: string | null;
  fetch_ms_avg: number | null;
  redirect_url: string | null;
  redirect_hits: number;
};

export type FetchOutcome =
  | {
      kind: 'fetched';
      status: number;
      ms: number;
      published: (string | null)[];
      ttlMinutes: number | null;
      maxAgeS: number | null;
      movedTo: string | null;
    }
  | { kind: 'unchanged'; status: number; ms: number; movedTo: string | null }
  | { kind: 'throttled'; status: number | null; retryAfterS: number | null }
  | { kind: 'failed'; status: number | null; reason: string; ms: number };

export type FeedUpdate = ScheduleState & {
  next_fetch_at: string;
  health: FeedHealth;
  last_status: number | null;
  last_error: string | null;
  success: boolean;
  move_to: string | null;
};

export type ScheduleContext = { now: Date; random: number; followers: number };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function entryInterval(published: (string | null)[], now: Date, followers: number): number {
  const since = now.getTime() - WEEK_MS;
  const recent = published.filter((iso) => {
    const time = iso ? Date.parse(iso) : Number.NaN;
    return time > since && time <= now.getTime();
  }).length;
  const raw = recent === 0 ? MAX_INTERVAL_S : WEEK_MS / 1000 / recent;
  const floor = followers < FEW_FOLLOWERS ? FEW_FOLLOWERS_FLOOR_S : MIN_INTERVAL_S;
  return Math.round(clamp(raw, floor, MAX_INTERVAL_S));
}

export function healthOf(state: ScheduleState, now: Date): FeedHealth {
  if (state.gone_since && now.getTime() - Date.parse(state.gone_since) >= GONE_AFTER_MS) return 'gone';
  if (state.consecutive_errors >= FAILING_AFTER) return 'failing';
  if ((state.fetch_ms_avg ?? 0) > SLOW_MS) return 'slow';
  return 'ok';
}

const average = (previous: number | null, ms: number) =>
  Math.round(previous === null ? ms : previous + MS_WEIGHT * (ms - previous));

const jittered = (now: Date, seconds: number, random: number) =>
  new Date(now.getTime() + seconds * 1000 * (1 + JITTER * (2 * random - 1))).toISOString();

const stateOf = (s: ScheduleState): ScheduleState => ({
  fetch_interval_s: s.fetch_interval_s,
  consecutive_errors: s.consecutive_errors,
  gone_since: s.gone_since,
  fetch_ms_avg: s.fetch_ms_avg,
  redirect_url: s.redirect_url,
  redirect_hits: s.redirect_hits,
});

export const NEW_FEED: ScheduleState = {
  fetch_interval_s: 3600,
  consecutive_errors: 0,
  gone_since: null,
  fetch_ms_avg: null,
  redirect_url: null,
  redirect_hits: 0,
};

function trackRedirect(previous: ScheduleState, movedTo: string | null) {
  if (!movedTo) return { redirect_url: null, redirect_hits: 0 };
  return {
    redirect_url: movedTo,
    redirect_hits: previous.redirect_url === movedTo ? previous.redirect_hits + 1 : 1,
  };
}

export function nextUpdate(current: ScheduleState, outcome: FetchOutcome, context: ScheduleContext): FeedUpdate {
  const { now, random, followers } = context;
  const previous = stateOf(current);

  switch (outcome.kind) {
    case 'fetched':
    case 'unchanged': {
      const interval =
        outcome.kind === 'fetched'
          ? Math.min(
              MAX_INTERVAL_S,
              Math.max(
                entryInterval(outcome.published, now, followers),
                (outcome.ttlMinutes ?? 0) * 60,
                outcome.maxAgeS ?? 0,
              ),
            )
          : previous.fetch_interval_s;
      const redirect = trackRedirect(previous, outcome.movedTo);
      const state: ScheduleState = {
        ...redirect,
        fetch_interval_s: interval,
        consecutive_errors: 0,
        gone_since: null,
        fetch_ms_avg: average(previous.fetch_ms_avg, outcome.ms),
      };
      return {
        ...state,
        next_fetch_at: jittered(now, interval, random),
        health: healthOf(state, now),
        last_status: outcome.status,
        last_error: null,
        success: true,
        move_to: redirect.redirect_hits >= REDIRECT_HITS_TO_MOVE ? redirect.redirect_url : null,
      };
    }
    case 'throttled': {
      const wait = clamp(outcome.retryAfterS ?? THROTTLE_WAIT_S, THROTTLE_WAIT_S, MAX_INTERVAL_S);
      return {
        ...previous,
        next_fetch_at: jittered(now, wait, random),
        health: healthOf(previous, now),
        last_status: outcome.status,
        last_error: 'throttled',
        success: false,
        move_to: null,
      };
    }
    case 'failed': {
      const errors = previous.consecutive_errors + 1;
      const gone = outcome.status === 404 || outcome.status === 410;
      const state: ScheduleState = {
        ...previous,
        consecutive_errors: errors,
        gone_since: gone ? (previous.gone_since ?? now.toISOString()) : null,
        fetch_ms_avg: average(previous.fetch_ms_avg, outcome.ms),
      };
      const backoff = Math.min(MAX_INTERVAL_S, previous.fetch_interval_s * 2 ** Math.min(errors - 1, 5));
      return {
        ...state,
        next_fetch_at: jittered(now, backoff, random),
        health: healthOf(state, now),
        last_status: outcome.status,
        last_error: outcome.reason,
        success: false,
        move_to: null,
      };
    }
  }
}
