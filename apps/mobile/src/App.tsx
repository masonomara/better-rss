import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryProvider } from './lib/query.tsx';
import { startSession } from './lib/session.ts';
import { RootNavigator } from './navigation.tsx';

export default function App() {
  useEffect(() => startSession(), []);

  return (
    <SafeAreaProvider>
      <QueryProvider>
        <RootNavigator />
      </QueryProvider>
    </SafeAreaProvider>
  );
}
