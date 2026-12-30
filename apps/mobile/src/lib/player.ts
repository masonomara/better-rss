import NativeAudio, { type AudioStatus } from '../../specs/NativeAudio.ts';
import { useSyncExternalStore } from 'react';
import { createMMKV } from 'react-native-mmkv';
import type { ItemCard } from './api.ts';
import { nextRate, resumeAt } from './playback.ts';

// One source of truth for the current episode. Native owns the audio; this owns which card is loaded.
// `loaded` is false after a relaunch: the last episode shows paused, and native loads it on first play.
export type PlayerState = { card: ItemCard | null; status: AudioStatus; rate: number; loaded: boolean };

const storage = createMMKV({ id: 'player' });
const listeners = new Set<() => void>();
const IDLE: AudioStatus = { position: 0, duration: 0, playing: false, buffering: false, ended: false, rate: 1, error: null };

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
  return { card, rate, loaded: false, status: { ...IDLE, position, duration: card?.duration_s ?? 0, rate } };
}

let state = restore();

function set(next: Partial<PlayerState>): void {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

export const getPlayer = (): PlayerState => state;

export function subscribePlayer(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const usePlayer = (): PlayerState => useSyncExternalStore(subscribePlayer, getPlayer);

/** Subscribes to one slice; return a primitive or a stable object so idle rows skip the 1 s ticks. */
export const usePlayerSelect = <T>(select: (player: PlayerState) => T): T => useSyncExternalStore(subscribePlayer, () => select(state));

NativeAudio.onStatus((status) => {
  if (!state.loaded) return;
  // The native duration wins once known; until then show the feed's.
  const duration = status.duration > 0 ? status.duration : (state.card?.duration_s ?? 0);
  storage.set('position', status.position);
  if (status.rate !== state.rate) storage.set('rate', status.rate);
  set({ status: { ...status, duration }, rate: status.rate });
});

function load(card: ItemCard, startAt: number): void {
  if (!card.media_url) return;
  NativeAudio.load(card.media_url, card.title, card.feed_title, card.image_url ?? card.feed_image_url, startAt, state.rate);
  storage.set('card', JSON.stringify(card));
  storage.set('position', startAt);
  set({ card, loaded: true, status: { ...IDLE, position: startAt, duration: card.duration_s ?? 0, rate: state.rate } });
}

/** Plays a card, resuming from its saved position. Returns whether it resumed mid-episode. */
export function playEpisode(card: ItemCard, saved: number | undefined): boolean {
  if (!card.media_url) return false;
  // A failed load can't resume; load it again instead.
  if (state.loaded && state.card?.id === card.id && !state.status.error) {
    NativeAudio.play();
    return false;
  }
  const startAt = resumeAt(saved, card.duration_s);
  load(card, startAt);
  NativeAudio.play();
  set({ status: { ...state.status, playing: true, buffering: true } });
  return startAt > 0;
}

export function toggle(saved?: number): void {
  const { card, loaded, status } = state;
  if (!card) return;
  if (!loaded || status.error) playEpisode(card, saved ?? status.position);
  else if (status.playing) NativeAudio.pause();
  else NativeAudio.play();
}

export function seekTo(seconds: number): void {
  const { card, loaded, status } = state;
  if (!card) return;
  const target = Math.max(0, status.duration > 0 ? Math.min(seconds, status.duration) : seconds);
  if (!loaded) load(card, target);
  else NativeAudio.seekTo(target);
  set({ status: { ...state.status, position: target, ended: false } });
}

export const seekBy = (delta: number): void => seekTo(state.status.position + delta);

export function cycleRate(): void {
  const rate = nextRate(state.rate);
  storage.set('rate', rate);
  if (state.loaded) NativeAudio.setRate(rate);
  set({ rate, status: { ...state.status, rate } });
}
