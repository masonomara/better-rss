/** Stands in for the native audio module and MMKV that player.ts imports. Import before player.ts. */
import { registerHooks } from 'node:module';
import type { AudioStatus } from '../specs/NativeAudio.ts';

export const nativeCalls: string[] = [];
let emit: ((status: AudioStatus) => void) | null = null;

/** Sends a status event from native, as if the 1 s tick or a KVO change fired. */
export const fromNative = (status: Partial<AudioStatus>): void =>
  emit?.({
    position: 0,
    duration: 0,
    playing: false,
    buffering: false,
    ended: false,
    rate: 1,
    error: null,
    token: 0,
    ...status,
  });

const stores = new Map<string, Map<string, unknown>>();

Reflect.set(globalThis, '__playerFakes', {
  NativeAudio: {
    load: (url: string, ...rest: unknown[]) => nativeCalls.push(`load ${url} ${rest.slice(-1)[0]}`),
    play: () => nativeCalls.push('play'),
    pause: () => nativeCalls.push('pause'),
    seekTo: (seconds: number) => nativeCalls.push(`seekTo ${seconds}`),
    setRate: (rate: number) => nativeCalls.push(`setRate ${rate}`),
    stop: () => nativeCalls.push('stop'),
    onStatus: (listener: (status: AudioStatus) => void) => {
      emit = listener;
      return { remove: () => {} };
    },
  },
  createMMKV: ({ id }: { id: string }) => {
    const store = stores.get(id) ?? new Map<string, unknown>();
    stores.set(id, store);
    return {
      set: (key: string, value: unknown) => store.set(key, value),
      getString: (key: string) => store.get(key) as string | undefined,
      getNumber: (key: string) => store.get(key) as number | undefined,
      remove: (key: string) => store.delete(key),
    };
  },
  deleteMMKV: (id: string) => stores.delete(id),
});

const FAKES: Record<string, string> = {
  '../../specs/NativeAudio.ts': 'data:text/javascript,export default globalThis.__playerFakes.NativeAudio;',
  'react-native-mmkv':
    'data:text/javascript,export const createMMKV = globalThis.__playerFakes.createMMKV; export const deleteMMKV = globalThis.__playerFakes.deleteMMKV;',
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    const url = FAKES[specifier];
    return url ? { url, shortCircuit: true } : nextResolve(specifier, context);
  },
});
