import type { LoadedFileIconTheme, LoadedSystemIconTheme } from '@elsewise/bridge';
import { DEFAULT_FRONTEND_SETTINGS, type FrontendSettings, type Theme } from '@elsewise/frontend-plugin';
import { type AsyncValue, type PromiseListenable, type ValueListenable, ValueNotifier } from '@elsewise/otherwise';
import { AppearanceManager } from '@/appearance/appearance-manager';
import type { Plugin } from '@/plugins/plugin-store';

export function appearanceManager({
  frontend = new ValueNotifier(DEFAULT_FRONTEND_SETTINGS),
  system = 'light',
  plugins = new ValueNotifier<readonly Plugin[]>([]),
  themes = [],
  systemIconThemes = [],
  fileIconThemes = [],
}: {
  frontend?: ValueListenable<FrontendSettings>;
  system?: 'light' | 'dark';
  plugins?: ValueListenable<readonly Plugin[]>;
  themes?: readonly { id: string; theme: Theme }[];
  systemIconThemes?: readonly { id: string; theme: LoadedSystemIconTheme }[];
  fileIconThemes?: readonly { id: string; theme: LoadedFileIconTheme }[];
} = {}): AppearanceManager {
  return new AppearanceManager(
    new ValueNotifier(system),
    frontend,
    plugins,
    loaded(themes),
    loaded(systemIconThemes),
    loaded(fileIconThemes),
  );
}

export function loaded<T>(value: T): PromiseListenable<T> {
  return Object.assign(new ValueNotifier<AsyncValue<T>>({ status: 'data', value }), {
    peekPromise: async () => value,
    retry: () => {},
  });
}
