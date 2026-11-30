import { DefaultTheme, NavigationContainer, type Theme as NavigationTheme } from '@react-navigation/native';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { useEffect } from 'react';
import { Linking, StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { OfflineSync } from './src/components/OfflineSync.tsx';
import { registerMutations } from './src/data/mutations.ts';
import { listenForFeedLinks, openFeedLink } from './src/lib/feed-links.ts';
import { persistOptions, queryClient } from './src/lib/query.ts';
import { startSession } from './src/lib/session.ts';
import { RootNavigator, navigationRef } from './src/navigation.tsx';
import { accent } from './src/theme/tokens.ts';
import { useIsDark, useTheme } from './src/theme/useTheme.ts';

registerMutations(queryClient);

export default function App() {
  const dark = useIsDark();
  const palette = useTheme();
  const navigationTheme: NavigationTheme = {
    dark,
    colors: {
      ...DefaultTheme.colors,
      primary: accent,
      background: palette.background,
      card: palette.background,
      text: palette.textHigh,
      border: palette.border,
      notification: accent,
    },
    fonts: DefaultTheme.fonts,
  };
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
          theme={navigationTheme}
          onReady={() => Linking.getInitialURL().then(openFeedLink)}
        >
          <OfflineSync />
          <RootNavigator />
        </NavigationContainer>
      </PersistQueryClientProvider>
    </SafeAreaProvider>
  );
}
