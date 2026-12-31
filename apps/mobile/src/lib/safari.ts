import { device } from './device.ts';

export function openInApp(url: string, readerMode = false): void {
  if (!/^https?:\/\//i.test(url)) return;
  device.openSafari(url, readerMode);
}
