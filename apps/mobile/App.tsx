import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { useEffect } from 'react';
import { Linking, StatusBar, useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { registerMutations } from './src/data/mutations.ts';
import { listenForFeedLinks, openFeedLink } from './src/lib/feed-links.ts';
import { persistOptions, queryClient } from './src/lib/query.ts';
import { startSession } from './src/lib/session.ts';
import { RootNavigator, navigationRef } from './src/navigation.tsx';

registerMutations(queryClient);

export default function App() {
  const dark = useColorScheme() === 'dark';
  useEffect(() => startSession(queryClient), []);
  useEffect(() => listenForFeedLinks(), []);

  return (
    <SafeAreaProvider>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={persistOptions}
        onSuccess={() => queryClient.resumePausedMutations()}
      >
        <NavigationContainer
          ref={navigationRef}
          theme={dark ? DarkTheme : DefaultTheme}
          onReady={() => Linking.getInitialURL().then(openFeedLink)}
        >
          <RootNavigator />
        </NavigationContainer>
      </PersistQueryClientProvider>
    </SafeAreaProvider>
  );
}
