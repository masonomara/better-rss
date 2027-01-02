import { useSyncExternalStore } from 'react';
import { createMMKV, deleteMMKV } from 'react-native-mmkv';
import NativeAudio, { type AudioStatus } from '../../specs/NativeAudio.ts';
import type { ItemCard } from './api.ts';
import { nextRate, resumeAt, shouldSave } from './podcast-rules.ts';

// One source of truth for the current episode. Native owns the audio; this owns which card is loaded.
// `loaded` is false after a relaunch: the last episode shows paused, and native loads it on first play.
// `durations` remembers each episode's real length from native, since feeds often get it wrong.
export type PlayerState = {
  card: ItemCard | null;
  status: AudioStatus;
  rate: number;
  loaded: boolean;
  durations: ReadonlyMap<number, number>;
};

/** False where the native player isn't built yet (Android); episodes then show as plain cards. */
export const audioAvailable = NativeAudio !== null;

const STORE = 'player';
let storage = createMMKV({ id: STORE });
const listeners = new Set<() => void>();
const IDLE: AudioStatus = {
  position: 0,
  duration: 0,
  playing: false,
  buffering: false,
  ended: false,
  rate: 1,
  error: null,
  token: 0,
};
const MAX_DURATIONS = 300;
// Counts loads. Native tags each status with the token of its load; events from an older load are dropped.
let loadToken = 0;

function restoreDurations(): Map<number, number> {
  try {
    const raw = storage.getString('durations');
    return new Map(raw ? (JSON.parse(raw) as [number, number][]) : []);
  } catch {
    return new Map();
  }
}

function restore(): PlayerState {
  const rate = storage.getNumber('rate') ?? 1;
  let card: ItemCard | null = null;
  try {
    const raw = storage.getString('card');
    card = raw ? (JSON.parse(raw) as ItemCard) : null;
  } catch {
    card = null;
  }
  const position = storage.getNumber('position') ?? 0;
  const durations = restoreDurations();
  const duration = card ? (durations.get(card.id) ?? card.duration_s ?? 0) : 0;
  return { card, rate, loaded: false, durations, status: { ...IDLE, position, duration, rate } };
}

let state = restore();

/** The episode's length: what native measured if it has played here, else the feed's. */
export const lengthOf = (card: ItemCard, durations: ReadonlyMap<number, number> = state.durations): number | null =>
  durations.get(card.id) ?? card.duration_s;

function remember(id: number, seconds: number): void {
  const durations = new Map(state.durations);
  durations.delete(id);
  durations.set(id, seconds);
  // Oldest first, so the cap drops the episodes heard longest ago.
  while (durations.size > MAX_DURATIONS) durations.delete(durations.keys().next().value as number);
  storage.set('durations', JSON.stringify([...durations]));
  set({ durations });
}

function set(next: Partial<PlayerState>): void {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

export const getPlayer = (): PlayerState => state;

function subscribePlayer(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const usePlayer = (): PlayerState => useSyncExternalStore(subscribePlayer, getPlayer);

/** Subscribes to one slice; return a primitive or a stable object so idle rows skip the 1 s ticks. */
export const usePlayerSelect = <T>(select: (player: PlayerState) => T): T =>
  useSyncExternalStore(subscribePlayer, () => select(state));

NativeAudio?.onStatus((status) => {
  // A tick from the previous episode can arrive after JS has switched cards; it must not be credited to the new one.
  if (!state.loaded || status.token !== loadToken) return;
  // The native duration wins once known; until then show the feed's.
  const card = state.card;
  if (card && status.duration > 0 && Math.round(status.duration) !== state.durations.get(card.id))
    remember(card.id, Math.round(status.duration));
  const duration = status.duration > 0 ? status.duration : card ? (lengthOf(card) ?? 0) : 0;
  storage.set('position', status.position);
  if (status.rate !== state.rate) storage.set('rate', status.rate);
  set({ status: { ...status, duration }, rate: status.rate });
});

function load(card: ItemCard, startAt: number): void {
  if (!card.media_url) return;
  loadToken += 1;
  NativeAudio?.load(
    card.media_url,
    card.title,
    card.feed_title,
    card.image_url ?? card.feed_image_url,
    startAt,
    state.rate,
    loadToken,
  );
  storage.set('card', JSON.stringify(card));
  storage.set('position', startAt);
  set({ card, loaded: true, status: { ...IDLE, position: startAt, duration: lengthOf(card) ?? 0, rate: state.rate } });
}

/** Plays a card, resuming from its saved position. Returns whether it resumed mid-episode. */
export function playEpisode(card: ItemCard, saved: number | undefined): boolean {
  if (!card.media_url) return false;
  // A failed load can't resume; load it again instead.
  if (state.loaded && state.card?.id === card.id && !state.status.error) {
    NativeAudio?.play();
    return false;
  }
  const startAt = resumeAt(saved, lengthOf(card));
  load(card, startAt);
  NativeAudio?.play();
  set({ status: { ...state.status, playing: true, buffering: true } });
  return startAt > 0;
}

/** Plays or pauses the current episode. Returns whether it resumed when this had to load it, or null when it didn't. */
export function toggle(saved?: number): boolean | null {
  const { card, loaded, status } = state;
  if (!card) return null;
  if (!loaded || status.error) return playEpisode(card, saved ?? status.position);
  if (status.playing) NativeAudio?.pause();
  else NativeAudio?.play();
  return null;
}

/** Pauses the episode if it's playing, and does nothing otherwise. A video uses this so only one thing plays. */
export function pauseAudio(): void {
  if (state.status.playing) NativeAudio?.pause();
}

/** Stops audio and forgets the episode, so the next person on this phone doesn't see it. */
export function resetPlayer(): void {
  NativeAudio?.stop();
  // MMKV never zeroes removed values, so delete the whole file. It holds the episode, its position, and
  // which episodes were played: the last person's history. Only the speed preference carries over.
  deleteMMKV(STORE);
  storage = createMMKV({ id: STORE });
  if (state.rate !== 1) storage.set('rate', state.rate);
  set({ card: null, loaded: false, durations: new Map(), status: { ...IDLE, rate: state.rate } });
}

export function seekTo(seconds: number): void {
  const { card, loaded, status } = state;
  if (!card) return;
  const target = Math.max(0, status.duration > 0 ? Math.min(seconds, status.duration) : seconds);
  if (!loaded) load(card, target);
  else NativeAudio?.seekTo(target);
  set({ status: { ...state.status, position: target, ended: false } });
}

export const seekBy = (delta: number): void => seekTo(state.status.position + delta);

export function cycleRate(): void {
  const rate = nextRate(state.rate);
  storage.set('rate', rate);
  if (state.loaded) NativeAudio?.setRate(rate);
  set({ rate, status: { ...state.status, rate } });
}

/** Calls `save` when the current episode's position should be stored: on pause, seek, end, and every 15 s of play. */
export function watchPlayback(save: (itemId: number, position: number) => void): {
  flush: () => void;
  stop: () => void;
} {
  let { card, status, loaded } = state;
  let lastSaved: number | null = status.position;

  const store = (itemId: number, position: number) => {
    lastSaved = position;
    save(itemId, position);
  };
  const flush = () => {
    if (card && loaded && (lastSaved === null || Math.abs(status.position - lastSaved) >= 1))
      store(card.id, status.position);
  };

  const stop = subscribePlayer(() => {
    const next = state;
    if (next.card?.id !== card?.id) {
      // No card means resetPlayer ran on sign-out: the position belongs to the last user, so drop it.
      if (next.card) flush();
      // A freshly loaded episode starts at its resume point, which is already stored.
      lastSaved = next.status.position;
    }
    ({ card, status, loaded } = next);
    if (card && loaded && shouldSave(lastSaved, status)) store(card.id, status.position);
  });
  return { flush, stop };
}
