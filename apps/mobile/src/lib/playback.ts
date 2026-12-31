// Pure podcast playback rules, shared by the player store, rows, and tests.

export const PLAYED_TAIL_S = 30;
export const SAVE_EVERY_S = 15;
export const RATES = [1, 1.25, 1.5, 1.75, 2, 0.75] as const;

/** An episode counts as played once it has started and is within the last 30 s. */
export const isPlayed = (position: number, duration: number | null): boolean =>
  duration !== null && duration > 0 && position > 0 && position >= duration - PLAYED_TAIL_S;

/** Where to start: from 0 for new or played episodes, else 2 s before the saved spot for context. */
export const resumeAt = (saved: number | undefined, duration: number | null): number =>
  saved === undefined || isPlayed(saved, duration) ? 0 : Math.max(0, saved - 2);

export const remaining = (position: number, duration: number): number => Math.max(0, duration - position);

export function shouldSave(lastSaved: number | null, status: { position: number; playing: boolean; ended: boolean }): boolean {
  if (status.ended || !status.playing) return lastSaved === null || Math.abs(status.position - lastSaved) >= 1;
  return lastSaved === null || Math.abs(status.position - lastSaved) >= SAVE_EVERY_S;
}

export const nextRate = (rate: number): number => RATES[(RATES.indexOf(rate as (typeof RATES)[number]) + 1) % RATES.length] ?? 1;

export const fractionToSeconds = (fraction: number, duration: number): number =>
  Number.isFinite(fraction) && duration > 0 ? Math.min(duration, Math.max(0, fraction * duration)) : 0;

/** "42 min", "1 hr 5 min"; never "0 min". */
export function minutesLabel(seconds: number): string {
  const total = Math.max(1, Math.round(seconds / 60));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? (m > 0 ? `${h} hr ${m} min` : `${h} hr`) : `${m} min`;
}

/** The row label: length, time left once started, or Played. */
export function episodeLabel(position: number, duration: number | null): string {
  if (isPlayed(position, duration)) return 'Played';
  if (!duration || duration <= 0) return '';
  return position > 0 ? `${minutesLabel(remaining(position, duration))} left` : minutesLabel(duration);
}

/** Where a VoiceOver ±15 s step lands: never below 0, and never past the end once the length is known. */
export const stepTo = (position: number, delta: number, duration: number): number =>
  Math.max(0, duration > 0 ? Math.min(duration, position + delta) : position + delta);
