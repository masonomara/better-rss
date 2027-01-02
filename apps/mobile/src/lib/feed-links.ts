import { Linking } from 'react-native';
import { importAndReport, importFromFile, refreshImported } from '../data/opml.ts';
import { queryClient } from './query.tsx';

const FEED_SCHEME = /^feeds?:/i;
const OPML_FILE = /^file:\/\/.+\.(opml|xml)$/i;

type OpenFeedUrl = (url: string) => void;

export function openFeedLink(url: string | null | undefined, onFeedUrl: OpenFeedUrl): void {
  if (!url) return;
  if (OPML_FILE.test(decodeURI(url))) {
    importAndReport(
      () => importFromFile(url),
      () => refreshImported(queryClient),
    );
    return;
  }
  if (!FEED_SCHEME.test(url)) return;
  onFeedUrl(url);
}

export function listenForFeedLinks(onFeedUrl: OpenFeedUrl): () => void {
  const subscription = Linking.addEventListener('url', ({ url }) => openFeedLink(url, onFeedUrl));
  return () => subscription.remove();
}
