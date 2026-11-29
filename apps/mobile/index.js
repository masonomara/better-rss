/**
 * @format
 */

import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';
import { installCrashReporting } from './src/lib/crash.ts';

installCrashReporting();

AppRegistry.registerComponent(appName, () => App);
