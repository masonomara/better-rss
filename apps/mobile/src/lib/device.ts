import { Linking, Share } from 'react-native';
import NativeDevice, { type Spec } from '../../specs/NativeDevice.ts';

/** False where the native module isn't built yet (Android), so callers can hide what has no fallback. */
export const hasClipboard = NativeDevice !== null;

// Stand-ins for platforms without the native module: open links in the browser, share files as text,
// and treat pickers as cancelled.
const fallback: Spec = {
  openSafari: (url) => void Linking.openURL(url),
  impact: () => {},
  copy: () => {},
  pickText: async () => null,
  pickAvatar: async () => null,
  readText: async () => null,
  shareFile: async (name, text) => (await Share.share({ title: name, message: text })).action === Share.sharedAction,
};

export const device: Spec = NativeDevice ?? fallback;

/** Opens an http(s) link in in-app Safari; anything else is ignored. */
export function openInApp(url: string, readerMode = false): void {
  if (!/^https?:\/\//i.test(url)) return;
  device.openSafari(url, readerMode);
}
