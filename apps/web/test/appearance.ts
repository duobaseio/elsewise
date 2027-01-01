import { DEFAULT_FRONTEND_SETTINGS, type Theme } from '@elsewise/frontend-plugin';
import { type ValueListenable, ValueNotifier } from '@elsewise/otherwise';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { AppearanceManager } from '@/appearance/appearance-manager';
import type { Plugin } from '@/plugins/plugin-store';
import { frontendSettingsQuery } from '@/settings/settings';

export function appearanceManager({
  client = new QueryClient(),
  system = 'light',
  plugins = new ValueNotifier<readonly Plugin[]>([]),
  themes = [],
}: {
  client?: QueryClient;
  system?: 'light' | 'dark';
  plugins?: ValueListenable<readonly Plugin[]>;
  themes?: readonly { id: string; theme: Theme }[];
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
    new ValueNotifier({ status: 'data', value: themes }),
  );
}
