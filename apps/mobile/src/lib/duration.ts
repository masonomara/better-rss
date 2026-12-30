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

export function spokenDuration(seconds: number): string {
  const { h, m, s } = splitDuration(seconds);
  const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  return [h > 0 ? unit(h, 'hour') : '', m > 0 ? unit(m, 'minute') : '', s > 0 || seconds === 0 ? unit(s, 'second') : '']
    .filter(Boolean)
    .join(' ');
}
