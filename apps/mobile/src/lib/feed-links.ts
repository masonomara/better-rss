import { Alert, Linking } from 'react-native';
import { importFromFile } from '../data/opml.ts';
import { queryClient } from './query.ts';
import { navigationRef } from '../navigation.tsx';
import { followsKey } from '../data/follows.ts';
import { tagsKey } from '../data/tags.ts';

const FEED_SCHEME = /^feeds?:/i;
const OPML_FILE = /^file:\/\/.+\.(opml|xml)$/i;

async function importOpmlFile(url: string): Promise<void> {
  try {
    const result = await importFromFile(url);
    if (!result) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: followsKey }),
      queryClient.invalidateQueries({ queryKey: tagsKey }),
      queryClient.invalidateQueries({ queryKey: ['timeline'] }),
    ]);
    Alert.alert(`Following ${result.followed}`, result.queued > 0 ? `Adding ${result.queued} more in the background.` : undefined);
  } catch (error) {
    Alert.alert('Could not import', error instanceof Error && error.message ? error.message : 'Something went wrong. Try again.');
  }
}

export function openFeedLink(url: string | null | undefined): void {
  if (!url) return;
  if (OPML_FILE.test(decodeURI(url))) {
    importOpmlFile(url);
    return;
  }
  if (!FEED_SCHEME.test(url) || !navigationRef.isReady()) return;
  navigationRef.navigate('Tabs', { screen: 'Explore', params: { url } });
}

export function listenForFeedLinks(): () => void {
  const subscription = Linking.addEventListener('url', ({ url }) => openFeedLink(url));
  return () => subscription.remove();
}
