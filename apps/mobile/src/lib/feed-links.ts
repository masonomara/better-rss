import { Linking } from 'react-native';
import { navigationRef } from '../navigation.tsx';

const FEED_SCHEME = /^feeds?:/i;

export function openFeedLink(url: string | null | undefined): void {
  if (!url || !FEED_SCHEME.test(url) || !navigationRef.isReady()) return;
  navigationRef.navigate('Tabs', { screen: 'Explore', params: { url } });
}

export function listenForFeedLinks(): () => void {
  const subscription = Linking.addEventListener('url', ({ url }) => openFeedLink(url));
  return () => subscription.remove();
}
