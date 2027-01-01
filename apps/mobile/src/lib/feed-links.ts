import { Alert, Linking } from 'react-native';
import { followsKey } from '../data/follows.ts';
import { importFromFile } from '../data/opml.ts';
import { tagsKey } from '../data/tags.ts';
import { queryClient } from './query.tsx';

const FEED_SCHEME = /^feeds?:/i;
const OPML_FILE = /^file:\/\/.+\.(opml|xml)$/i;

type OpenFeedUrl = (url: string) => void;

async function importOpmlFile(url: string): Promise<void> {
  try {
    const result = await importFromFile(url);
    if (!result) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: followsKey }),
      queryClient.invalidateQueries({ queryKey: tagsKey }),
      queryClient.invalidateQueries({ queryKey: ['timeline'] }),
    ]);
    Alert.alert(
      `Following ${result.followed}`,
      result.queued > 0 ? `Adding ${result.queued} more in the background.` : undefined,
    );
  } catch (error) {
    Alert.alert(
      'Could not import',
      error instanceof Error && error.message ? error.message : 'Something went wrong. Try again.',
    );
  }
}

export function openFeedLink(url: string | null | undefined, onFeedUrl: OpenFeedUrl): void {
  if (!url) return;
  if (OPML_FILE.test(decodeURI(url))) {
    importOpmlFile(url);
    return;
  }
  if (!FEED_SCHEME.test(url)) return;
  onFeedUrl(url);
}

export function listenForFeedLinks(onFeedUrl: OpenFeedUrl): () => void {
  const subscription = Linking.addEventListener('url', ({ url }) => openFeedLink(url, onFeedUrl));
  return () => subscription.remove();
}
