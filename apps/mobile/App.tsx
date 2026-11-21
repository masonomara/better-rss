import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SpikeScreen } from './src/spike/SpikeScreen.tsx';

function App() {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <SpikeScreen />
    </SafeAreaProvider>
  );
}

export default App;
