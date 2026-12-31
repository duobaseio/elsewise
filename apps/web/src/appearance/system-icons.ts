import type { LoadedSystemIconTheme } from '@elsewise/bridge';
import type { Icons } from '@elsewise/components/components/icon';
import type { SystemIconThemeId } from '@elsewise/frontend-plugin';
import { KeyedMap } from '@elsewise/otherwise';
import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useWatch } from '@/hooks';
import { usePluginStore } from '@/plugins/plugin-store';
import { useFrontendSettings } from '@/settings/settings';

const ELSEWISE: LoadedSystemIconTheme = { name: 'Elsewise', icons: {} };

/**
 * The user's system icon themes.
 */
export const userSystemIconThemesQuery = queryOptions({
  queryKey: ['user-system-icon-themes'],
  queryFn: async () => {
    const themes = (await window.bridge?.settings?.userSystemIconThemes()) ?? [];
    for (const theme of themes) {
      if ('error' in theme) {
        console.error(`System icon theme ${theme.id} failed to load: ${theme.error}`);
      }
    }
    return themes;
  },
  staleTime: Number.POSITIVE_INFINITY,
  gcTime: Number.POSITIVE_INFINITY,
});

/**
 * Returns Elsewise's system icon theme, then the user's and the enabled plugins'.
 */
export function useLoadedSystemIconThemes(): ReadonlyMap<SystemIconThemeId, LoadedSystemIconTheme> {
  const plugins = useWatch(usePluginStore().plugins);
  const user = useSuspenseQuery(userSystemIconThemesQuery).data;

  return useMemo(() => {
    const themes = new KeyedMap<SystemIconThemeId, LoadedSystemIconTheme>(keyOf, [
      [{ source: 'elsewise', id: 'elsewise' }, ELSEWISE],
    ]);

    for (const entry of user) {
      if (!('error' in entry)) {
        themes.set({ source: 'user', id: entry.id }, entry.theme);
      }
    }

    for (const plugin of plugins) {
      if (plugin.status === 'enabled') {
        for (const { id, theme } of plugin.systemIconThemes) {
          themes.set({ source: 'plugin', plugin: plugin.id, id }, theme);
        }
      }
    }
    return themes;
  }, [plugins, user]);
}

/**
 * Returns the selected system icon theme.
 */
export function useActiveSystemIcons(): Partial<Icons> {
  const selected = useFrontendSettings(undefined, (settings) => settings.appearance.systemIconTheme);
  return (useLoadedSystemIconThemes().get(selected) ?? ELSEWISE).icons;
}

function keyOf(id: SystemIconThemeId): readonly unknown[] {
  return id.source === 'plugin' ? [id.source, id.plugin, id.id] : [id.source, id.id];
}
