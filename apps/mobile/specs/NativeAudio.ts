import type { CodegenTypes, TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export type AudioStatus = {
  position: number;
  duration: number;
  playing: boolean;
  buffering: boolean;
  ended: boolean;
  rate: number;
  error: string | null;
  /** Echoes the token of the load this status belongs to, so JS can drop late events from the previous episode. */
  token: number;
};

export interface Spec extends TurboModule {
  load(
    url: string,
    title: string,
    artist: string,
    artworkUrl: string | null,
    startAt: number,
    rate: number,
    token: number,
  ): void;
  play(): void;
  pause(): void;
  seekTo(seconds: number): void;
  setRate(rate: number): void;
  stop(): void;
  readonly onStatus: CodegenTypes.EventEmitter<AudioStatus>;
}

export default TurboModuleRegistry.get<Spec>('NativeAudio');
