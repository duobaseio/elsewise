import type { LoadedFileIcon, LoadedFileIcons, LoadedFileIconTheme } from '@elsewise/bridge';
import { DEFAULT_FILE_ICONS, type FileIcons } from '@elsewise/components/components/file-icon';
import { type FileIconThemeId, useWatch } from '@elsewise/frontend-plugin';
import { isEqual, KeyedMap } from '@elsewise/otherwise';
import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useApplicationManager } from '@/application-manager';
import { usePluginStore } from '@/plugins/plugin-store';
import { useFrontendSettings } from '@/settings/settings';

/**
 * A file icon theme bundled with Elsewise.
 */
export type LoadedBundledFileIconTheme = { readonly name: string; readonly icons: FileIcons };

const ELSEWISE: LoadedBundledFileIconTheme = { name: 'Elsewise', icons: DEFAULT_FILE_ICONS };

/**
 * The user's file icon themes.
 */
export const userFileIconThemesQuery = queryOptions({
  queryKey: ['user-file-icon-themes'],
  queryFn: async () => {
    const themes = (await window.bridge?.settings?.userFileIconThemes()) ?? [];
    for (const theme of themes) {
      if ('error' in theme) {
        console.error(`File icon theme ${theme.id} failed to load: ${theme.error}`);
      } else {
        for (const warning of fileIconWarnings(theme.theme)) {
          console.warn(`File icon theme ${theme.id}: ${warning}`);
        }
      }
    }
    return themes;
  },
  staleTime: Number.POSITIVE_INFINITY,
  gcTime: Number.POSITIVE_INFINITY,
});

export function fileIconWarnings(icons: LoadedFileIcons): string[] {
  const warnings: string[] = [];
  for (const kind of ['names', 'extensions'] as const) {
    const firsts = new Map<string, string>();
    for (const key of Object.keys(icons[kind] ?? {})) {
      const first = firsts.get(key.toLowerCase());
      if (first === undefined) {
        firsts.set(key.toLowerCase(), key);
      } else {
        warnings.push(
          `${kind === 'names' ? 'Names' : 'Extensions'} "${first}" and "${key}" differ only in case. "${first}" is used.`,
        );
      }

      if (kind === 'extensions' && key.startsWith('.')) {
        warnings.push(`Extension "${key}" has a leading dot.`);
      }
    }
  }
  return warnings;
}

/**
 * Returns Elsewise's file icon theme, then the user's and the enabled plugins'.
 */
export function useLoadedFileIconThemes(): ReadonlyMap<
  FileIconThemeId,
  LoadedFileIconTheme | LoadedBundledFileIconTheme
> {
  const plugins = useWatch(usePluginStore().plugins);
  const user = useSuspenseQuery(userFileIconThemesQuery).data;

  return useMemo(() => {
    const themes = new KeyedMap<FileIconThemeId, LoadedFileIconTheme | LoadedBundledFileIconTheme>(keyOf, [
      [{ source: 'elsewise', id: 'elsewise' }, ELSEWISE],
    ]);

    for (const entry of user) {
      if (!('error' in entry)) {
        themes.set({ source: 'user', id: entry.id }, entry.theme);
      }
    }

    for (const plugin of plugins) {
      if (plugin.status === 'enabled') {
        for (const { id, theme } of plugin.fileIconThemes) {
          themes.set({ source: 'plugin', plugin: plugin.id, id }, theme);
        }
      }
    }
    return themes;
  }, [plugins, user]);
}

/**
 * Returns the selected file icon theme's icons for the current brightness.
 *
 * The enabled plugins' file icons are added for names and extensions the theme lacks.
 */
export function useActiveFileIcons(): FileIcons {
  const selected = useFrontendSettings(undefined, (settings) => settings.appearance.fileIconTheme);
  const brightness = useWatch(useApplicationManager().appearance.brightness);
  const theme = useLoadedFileIconThemes().get(selected) ?? ELSEWISE;
  const plugins = useWatch(usePluginStore().plugins);

  const merged = useMemo(
    () => mergeFileIcons(plugins.flatMap((plugin) => (plugin.status === 'enabled' ? [plugin] : []))),
    [plugins],
  );
  // The store's plugins are new objects whenever any plugin's status changes, and the file tree rebuilds its icons
  // whenever the returned icons change.
  const [pluginIcons, setPluginIcons] = useState(merged);
  if (!isEqual(pluginIcons, merged)) {
    setPluginIcons(merged);
  }

  useEffect(() => {
    for (const warning of pluginIcons.warnings) {
      console.warn(warning);
    }
  }, [pluginIcons]);

  return useMemo(() => resolveFileIcons(theme, pluginIcons, brightness), [theme, pluginIcons, brightness]);
}

/**
 * Merges the `plugins`' file icons, keyed in lowercase.
 *
 * When several plugins have the same name or extension, the first plugin wins.
 */
export function mergeFileIcons(
  plugins: readonly { readonly id: string; readonly fileIcons: LoadedFileIcons }[],
): Required<LoadedFileIcons> & { warnings: string[] } {
  const warnings: string[] = [];
  const merged = {
    names: new Map<string, { plugin: string; icon: LoadedFileIcon }>(),
    extensions: new Map<string, { plugin: string; icon: LoadedFileIcon }>(),
  };

  for (const { id, fileIcons } of plugins) {
    for (const kind of ['names', 'extensions'] as const) {
      for (const [key, icon] of lowercase(fileIcons[kind])) {
        const first = merged[kind].get(key);
        if (first === undefined) {
          merged[kind].set(key, { plugin: id, icon });
        } else {
          warnings.push(
            `Plugins ${first.plugin} and ${id} both have a file icon for the ${kind === 'names' ? 'name' : 'extension'} "${key}". ${first.plugin}'s is used.`,
          );
        }
      }
    }
  }

  return {
    names: Object.fromEntries(Array.from(merged.names, ([key, { icon }]) => [key, icon])),
    extensions: Object.fromEntries(Array.from(merged.extensions, ([key, { icon }]) => [key, icon])),
    warnings,
  };
}

/**
 * Resolves `theme` for the given `brightness`, adding `plugins`' icons for names and extensions it lacks.
 *
 * `plugins`' keys must be lowercase.
 */
export function resolveFileIcons(
  theme: LoadedFileIconTheme | LoadedBundledFileIconTheme,
  plugins: LoadedFileIcons,
  brightness: 'light' | 'dark',
): FileIcons {
  const image = (icon: LoadedFileIcon) => ({
    kind: 'image' as const,
    src: typeof icon === 'string' ? icon : icon[brightness],
  });
  const images = (icons: Iterable<[string, LoadedFileIcon]>) =>
    Object.fromEntries(Array.from(icons, ([key, icon]) => [key, image(icon)]));

  let icons: FileIcons;
  if ('icons' in theme) {
    icons = theme.icons;
  } else {
    const folder = theme.folder === undefined ? DEFAULT_FILE_ICONS.folder : image(theme.folder);
    icons = {
      names: images(lowercase(theme.names)),
      extensions: images(lowercase(theme.extensions)),
      file: image(theme.file),
      folder,
      folderOpen: theme.folderOpen === undefined ? folder : image(theme.folderOpen),
    };
  }

  return {
    ...icons,
    names: { ...images(Object.entries(plugins.names ?? {})), ...icons.names },
    extensions: { ...images(Object.entries(plugins.extensions ?? {})), ...icons.extensions },
  };
}

function lowercase(icons: Record<string, LoadedFileIcon> = {}): Map<string, LoadedFileIcon> {
  const lowercased = new Map<string, LoadedFileIcon>();
  for (const [key, icon] of Object.entries(icons)) {
    if (!lowercased.has(key.toLowerCase())) {
      lowercased.set(key.toLowerCase(), icon);
    }
  }
  return lowercased;
}

function keyOf(id: FileIconThemeId): readonly unknown[] {
  return id.source === 'plugin' ? [id.source, id.plugin, id.id] : [id.source, id.id];
}
