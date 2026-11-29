import { flushAnalytics, track } from './analytics.ts';

const MAX_MESSAGE = 200;
const MAX_STACK = 2000;

export function installCrashReporting(): void {
  const previous = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error: Error, isFatal?: boolean) => {
    track('$exception', {
      message: error.message.slice(0, MAX_MESSAGE),
      stack: (error.stack ?? '').slice(0, MAX_STACK),
      fatal: isFatal === true,
    });
    flushAnalytics().finally(() => previous(error, isFatal));
  });
}
