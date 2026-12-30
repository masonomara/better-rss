import NativeDevice from '../../specs/NativeDevice.ts';

export function openInApp(url: string, readerMode = false): void {
  if (!/^https?:\/\//i.test(url)) return;
  NativeDevice.openSafari(url, readerMode);
}
