function splitDuration(seconds: number) {
  return {
    h: Math.floor(seconds / 3600),
    m: Math.floor((seconds % 3600) / 60),
    s: Math.floor(seconds % 60),
  };
}

export function formatDuration(seconds: number): string {
  const { h, m, s } = splitDuration(seconds);
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}

/** "1 minute", "2 minutes". */
export const spokenUnit = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

export function spokenDuration(seconds: number): string {
  const { h, m, s } = splitDuration(seconds);
  return [
    h > 0 ? spokenUnit(h, 'hour') : '',
    m > 0 ? spokenUnit(m, 'minute') : '',
    s > 0 || seconds === 0 ? spokenUnit(s, 'second') : '',
  ]
    .filter(Boolean)
    .join(' ');
}

export function relativeAge(date: Date, now: Date): string {
  const seconds = Math.max(0, (now.getTime() - date.getTime()) / 1000);
  if (seconds < 60) return 'Just now';
  const minutes = seconds / 60;
  if (minutes < 60) return `${Math.floor(minutes)}m`;
  const hours = minutes / 60;
  if (hours < 24) return `${Math.floor(hours)}h`;
  const days = hours / 24;
  if (days < 7) return `${Math.floor(days)}d`;
  if (days < 30) return `${Math.floor(days / 7)}w`;
  if (days < 365) return `${Math.floor(days / 30)}mo`;
  return `${Math.floor(days / 365)}y`;
}
