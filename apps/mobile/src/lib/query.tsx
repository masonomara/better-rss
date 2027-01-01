import NetInfo from '@react-native-community/netinfo';
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';
import { focusManager, onlineManager, QueryClient } from '@tanstack/react-query';
import { type PersistQueryClientOptions, PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import type { ReactNode } from 'react';
import { AppState } from 'react-native';
import { createMMKV } from 'react-native-mmkv';
import { registerMutations } from '../data/mutations.ts';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const storage = createMMKV({ id: 'query' });
const SKIPPED_KEYS = ['reader', 'add-feed', 'search'];

onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener((state) => setOnline(state.isConnected !== false)),
);

focusManager.setEventListener((setFocused) => {
  const subscription = AppState.addEventListener('change', (state) => setFocused(state === 'active'));
  return () => subscription.remove();
});

export const queryClient = new QueryClient({
  defaultOptions: { queries: { gcTime: WEEK_MS, staleTime: 30_000 } },
});

registerMutations(queryClient);

const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister: createSyncStoragePersister({
    storage: {
      getItem: (key) => storage.getString(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => {
        storage.remove(key);
      },
    },
    throttleTime: 1000,
  }),
  maxAge: WEEK_MS,
  buster: 'podcast-1',
  dehydrateOptions: {
    shouldDehydrateQuery: (query) =>
      query.state.status === 'success' && !SKIPPED_KEYS.includes(String(query.queryKey[0])),
  },
};

/** For a list's onEndReached: fetches the next page unless there isn't one or it's already loading. */
export function loadMore(query: { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown }) {
  if (query.hasNextPage && !query.isFetchingNextPage) query.fetchNextPage();
}

export function QueryProvider({ children }: { children: ReactNode }) {
  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={persistOptions}
      onSuccess={() => queryClient.resumePausedMutations()}
    >
      {children}
    </PersistQueryClientProvider>
  );
}
