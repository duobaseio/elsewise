import { type ActiveTheme, BundledTheme, Theme, type ThemeId } from '@elsewise/frontend-plugin';
import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { KeyedMap } from '@/collections/keyed-map';
import { usePluginStore } from '@/plugins/plugin-store';
import { useBrightness, useFrontendSettings } from '@/settings/settings';

const BUNDLED_THEMES: ReadonlyMap<ThemeId, Theme> = new KeyedMap(
  keyOf,
  Object.entries(import.meta.glob<unknown>('./bundled/*.json', { eager: true, import: 'default' })).map(
    ([path, content]): [ThemeId, Theme] => [
      { source: 'elsewise', id: BundledTheme.parse(path.slice('./bundled/'.length, -'.json'.length)) },
      Theme.parse(content),
    ],
  ),
);

/**
 * The user's themes, and the ones that could not be read, which it logs.
 */
export const userThemesQuery = queryOptions({
  queryKey: ['user-themes'],
  queryFn: async () => {
    const themes = (await window.bridge?.settings?.userThemes()) ?? [];
    for (const theme of themes) {
      if ('error' in theme) {
        console.error(`Theme ${theme.id} failed to load: ${theme.error}`);
      }
    }
    return themes;
  },
  staleTime: Number.POSITIVE_INFINITY,
  gcTime: Number.POSITIVE_INFINITY,
});

/**
 * Returns Elsewise's themes, then the user's and the enabled plugins', leaving out the ones that could not be read.
 */
export function useLoadedThemes(): ReadonlyMap<ThemeId, Theme> {
  const plugins = usePluginStore((store) => store.plugins);
  const user = useSuspenseQuery(userThemesQuery).data;

  return useMemo(() => {
    const themes = new KeyedMap(keyOf, BUNDLED_THEMES);

    for (const entry of user) {
      if (!('error' in entry)) {
        themes.set({ source: 'user', id: entry.id }, entry.theme);
      }
    }

    for (const plugin of plugins) {
      if (plugin.status === 'enabled') {
        for (const { id, theme } of plugin.themes) {
          themes.set({ source: 'plugin', plugin: plugin.id, id }, theme);
        }
      }
    }
    return themes;
  }, [plugins, user]);
}

/**
 * Returns the interface, editor, and terminal's theme for the current brightness.
 *
 * The editor and terminal fallback to the interface's theme if unspecified.
 */
export function useActiveTheme(): ActiveTheme {
  const appearance = useFrontendSettings(undefined, (settings) => settings.appearance.theme);
  const editor = useFrontendSettings(undefined, (settings) => settings.editor.theme);
  const terminal = useFrontendSettings(undefined, (settings) => settings.terminal.theme);
  const brightness = useBrightness();
  const themes = useLoadedThemes();

  const appearanceTheme = themes.get(appearance);
  const editorTheme = (editor === null ? undefined : themes.get(editor)) ?? appearanceTheme;
  const terminalTheme = (terminal === null ? undefined : themes.get(terminal)) ?? appearanceTheme;

  return useMemo(
    () => ({
      interface: resolveActiveTheme(appearanceTheme, brightness).interface,
      editor: resolveActiveTheme(editorTheme, brightness).editor,
      terminal: resolveActiveTheme(terminalTheme, brightness).terminal,
    }),
    [appearanceTheme, editorTheme, terminalTheme, brightness],
  );
}

/**
 * Resolves `theme` for the given `brightness` with unspecified colors defaulting to Elsewise's, or Elsewise's theme
 * without one.
 */
export function resolveActiveTheme(theme: Theme | undefined, brightness: 'light' | 'dark'): ActiveTheme {
  const elsewise = BUNDLED_THEMES.get({ source: 'elsewise', id: 'elsewise' })?.[brightness];
  const variant = theme?.[brightness];

  const colors = { ...elsewise?.interface, ...variant?.interface };
  const editor = { ...elsewise?.editor, ...variant?.editor };
  // Elsewise's own diff colors apply only when its variant is the one in use, e.g. without a theme.
  const diff = (variant ?? elsewise)?.editor.diff;
  return {
    interface: colors,
    editor: {
      ...editor,
      scrollbarMarkers: {
        error: colors.error,
        warning: colors['warning-fill'],
        info: colors.info,
        hint: colors.disabled,
        searchMatch: editor.searchMatch,
        usage: colors['info-line'],
        ...variant?.editor.scrollbarMarkers,
      },
      diff: {
        addedLine: colors['success-wash'],
        addedText: colors['success-line'],
        addedGutter: colors['success-line'],
        deletedLine: colors['error-wash'],
        deletedText: colors['error-line'],
        deletedGutter: colors['error-line'],
        ...diff,
      },
      tokens: { ...elsewise?.editor.tokens, ...variant?.editor.tokens },
    },
    terminal: { ...elsewise?.terminal, ...variant?.terminal },
  } as ActiveTheme;
}

function keyOf(id: ThemeId): readonly unknown[] {
  return id.source === 'plugin' ? [id.source, id.plugin, id.id] : [id.source, id.id];
}
