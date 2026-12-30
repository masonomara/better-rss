import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface Spec extends TurboModule {
  openSafari(url: string, readerMode: boolean): void;
  impact(): void;
  copy(text: string): void;
  pickText(extensions: string[]): Promise<string | null>;
  pickAvatar(): Promise<string | null>;
  readText(url: string): Promise<string | null>;
  shareFile(name: string, text: string): Promise<boolean>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('NativeDevice');
