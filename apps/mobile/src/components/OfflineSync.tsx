import { useEffect, useRef } from 'react';
import { useSaved } from '../data/library.ts';
import { syncOffline } from '../data/offline.ts';

export function OfflineSync() {
  const bookmarks = useSaved('bookmarks');
  const synced = useRef(false);
  useEffect(() => {
    if (synced.current || !bookmarks.isSuccess || bookmarks.isFetching) return;
    synced.current = true;
    syncOffline(bookmarks.data);
  }, [bookmarks.isSuccess, bookmarks.isFetching, bookmarks.data]);
  return null;
}
