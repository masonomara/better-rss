import './src/lib/backend.ts'; // first, so a backend switch clears stores before anything reads them
import { AppRegistry } from 'react-native';
import App from './src/App.tsx';
import { installCrashReporting } from './src/lib/crash.ts';

installCrashReporting();

AppRegistry.registerComponent('BetterRSS', () => App);
