import type { FeedHealth } from './api.ts';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export type HealthLine = { text: string; gone: boolean } | null;

export function healthLine(health: FeedHealth, lastSuccessAt: Date | null, now: Date): HealthLine {
  if (health === 'gone') return { text: 'This feed has stopped', gone: true };
  if (health !== 'failing') return null;
  if (!lastSuccessAt) return { text: 'Not updating', gone: false };
  const when =
    now.getTime() - lastSuccessAt.getTime() < WEEK_MS
      ? WEEKDAYS[lastSuccessAt.getDay()]
      : `${lastSuccessAt.getDate()} ${MONTHS[lastSuccessAt.getMonth()]}`;
  return { text: `Not updating since ${when}`, gone: false };
}

export const needsAttention = (health: FeedHealth): boolean => health === 'failing' || health === 'gone';

const MAX_SECTION_WORDS = 4;

export function displaySection(section: string | null): string | null {
  if (!section) return null;
  return section.trim().split(/\s+/).length <= MAX_SECTION_WORDS ? section : null;
}
