import NativeSafari from '../../specs/NativeSafari.ts';

export function openInApp(url: string, readerMode = false): void {
  if (!/^https?:\/\//i.test(url)) return;
  NativeSafari.open(url, readerMode);
}
