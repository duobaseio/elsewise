import type { LoadedFileIconTheme, LoadedSystemIconTheme } from '@elsewise/bridge';
import { DEFAULT_FRONTEND_SETTINGS, type Theme } from '@elsewise/frontend-plugin';
import { type AsyncValue, type PromiseListenable, type ValueListenable, ValueNotifier } from '@elsewise/otherwise';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { AppearanceManager } from '@/appearance/appearance-manager';
import type { Plugin } from '@/plugins/plugin-store';
import { frontendSettingsQuery } from '@/settings/settings';

export function appearanceManager({
  client = new QueryClient(),
  system = 'light',
  plugins = new ValueNotifier<readonly Plugin[]>([]),
  themes = [],
  systemIconThemes = [],
  fileIconThemes = [],
}: {
  client?: QueryClient;
  system?: 'light' | 'dark';
  plugins?: ValueListenable<readonly Plugin[]>;
  themes?: readonly { id: string; theme: Theme }[];
  systemIconThemes?: readonly { id: string; theme: LoadedSystemIconTheme }[];
  fileIconThemes?: readonly { id: string; theme: LoadedFileIconTheme }[];
} = {}): AppearanceManager {
  const settings = new ValueNotifier(client.getQueryData(frontendSettingsQuery.queryKey) ?? DEFAULT_FRONTEND_SETTINGS);
  new QueryObserver(client, { ...frontendSettingsQuery, enabled: false }).subscribe(({ data }) => {
    if (data !== undefined) {
      settings.set(data);
    }
  });

  return new AppearanceManager(
    new ValueNotifier(system),
    settings,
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
