import type {
  LoadedFileIcon,
  LoadedFileIcons,
  LoadedFileIconTheme,
  LoadedSystemIconTheme,
  UserTheme,
} from '@elsewise/bridge';
import { DEFAULT_FILE_ICONS, type FileIcons } from '@elsewise/components/components/file-icon';
import type { Icons } from '@elsewise/components/components/icon';
import {
  type ActiveTheme,
  type Appearance,
  BundledTheme,
  type FileIconThemeId,
  type FrontendSettings,
  type SystemIconThemeId,
  Theme,
  type ThemeId,
} from '@elsewise/frontend-plugin';
import {
  awaited,
  computed,
  type Disposable,
  KeyedMap,
  type PromiseListenable,
  type PromiseNotifier,
  type Scope,
  type ValueListenable,
  ValueNotifier,
} from '@elsewise/otherwise';
import type { Plugin } from '@/plugins/plugin-store';

export type LoadedBundledFileIconTheme = { readonly name: string; readonly icons: FileIcons };

const THEMES: ReadonlyMap<ThemeId, Theme> = new KeyedMap(
  keyOf,
  Object.entries(import.meta.glob<unknown>('./bundled/*.json', { eager: true, import: 'default' })).map(
    ([path, content]): [ThemeId, Theme] => [
      { source: 'elsewise', id: BundledTheme.parse(path.slice('./bundled/'.length, -'.json'.length)) },
      Theme.parse(content),
    ],
  ),
);

const SYSTEM_ICONS: LoadedSystemIconTheme = { name: 'Elsewise', icons: {} };
const FILE_ICONS = { name: 'Elsewise', icons: DEFAULT_FILE_ICONS };

export class AppearanceManager implements Appearance {
  readonly brightness: ValueListenable<'light' | 'dark'>;
  readonly themes: ValueListenable<ReadonlyMap<ThemeId, Theme>>;
  readonly theme: ValueListenable<ActiveTheme>;
  readonly systemIconThemes: ValueListenable<ReadonlyMap<SystemIconThemeId, LoadedSystemIconTheme>>;
  readonly systemIcons: ValueListenable<Partial<Icons>>;
  readonly fileIconThemes: ValueListenable<
    ReadonlyMap<FileIconThemeId, LoadedFileIconTheme | LoadedBundledFileIconTheme>
  >;
  readonly fileIcons: ValueListenable<FileIcons>;
  readonly #disposable: Disposable;

  constructor(
    system: ValueListenable<'light' | 'dark'>,
    frontend: ValueListenable<FrontendSettings>,
    plugins: ValueListenable<readonly Plugin[]>,
    userThemes: PromiseListenable<readonly UserTheme<Theme>[]>,
    userSystemIconThemes: PromiseListenable<readonly UserTheme<LoadedSystemIconTheme>[]>,
    userFileIconThemes: PromiseListenable<readonly UserTheme<LoadedFileIconTheme>[]>,
  ) {
    this.brightness = computed(({ watch }) => {
      const { brightness } = watch(frontend).appearance;
      return brightness === 'system' ? watch(system) : brightness;
    });

    this.themes = computed(({ watch }) => {
      const themes = new KeyedMap(keyOf, THEMES);

      for (const entry of watch(userThemes).value ?? []) {
        if (!('error' in entry)) {
          themes.set({ source: 'user', id: entry.id }, entry.theme);
        }
      }

      for (const plugin of watch(plugins)) {
        if (plugin.status === 'enabled') {
          for (const { id, theme } of plugin.themes) {
            themes.set({ source: 'plugin', plugin: plugin.id, id }, theme);
          }
        }
      }
      return themes;
    });

    this.theme = computed(({ watch }) => {
      const { appearance, editor, terminal } = watch(frontend);
      const themes = watch(this.themes);
      const brightness = watch(this.brightness);

      const appearanceTheme = themes.get(appearance.theme);
      const editorTheme = (editor.theme === null ? undefined : themes.get(editor.theme)) ?? appearanceTheme;
      const terminalTheme = (terminal.theme === null ? undefined : themes.get(terminal.theme)) ?? appearanceTheme;

      return {
        interface: this.#resolve(appearanceTheme, brightness).interface,
        editor: this.#resolve(editorTheme, brightness).editor,
        terminal: this.#resolve(terminalTheme, brightness).terminal,
      };
    });

    this.systemIconThemes = computed(({ watch }) => {
      const themes = new KeyedMap<SystemIconThemeId, LoadedSystemIconTheme>(keyOf, [
        [{ source: 'elsewise', id: 'elsewise' }, SYSTEM_ICONS],
      ]);

      for (const entry of watch(userSystemIconThemes).value ?? []) {
        if (!('error' in entry)) {
          themes.set({ source: 'user', id: entry.id }, entry.theme);
        }
      }

      for (const plugin of watch(plugins)) {
        if (plugin.status === 'enabled') {
          for (const { id, theme } of plugin.systemIconThemes) {
            themes.set({ source: 'plugin', plugin: plugin.id, id }, theme);
          }
        }
      }
      return themes;
    });

    this.systemIcons = computed(
      ({ watch }) =>
        (watch(this.systemIconThemes).get(watch(frontend).appearance.systemIconTheme) ?? SYSTEM_ICONS).icons,
    );

    this.fileIconThemes = computed(({ watch }) => {
      const themes = new KeyedMap<FileIconThemeId, LoadedFileIconTheme | LoadedBundledFileIconTheme>(keyOf, [
        [{ source: 'elsewise', id: 'elsewise' }, FILE_ICONS],
      ]);

      for (const entry of watch(userFileIconThemes).value ?? []) {
        if (!('error' in entry)) {
          themes.set({ source: 'user', id: entry.id }, entry.theme);
        }
      }

      for (const plugin of watch(plugins)) {
        if (plugin.status === 'enabled') {
          for (const { id, theme } of plugin.fileIconThemes) {
            themes.set({ source: 'plugin', plugin: plugin.id, id }, theme);
          }
        }
      }
      return themes;
    });

    const pluginFileIcons = computed(({ watch }) => {
      const warnings: string[] = [];
      const merged = {
        names: new Map<string, { plugin: string; icon: LoadedFileIcon }>(),
        extensions: new Map<string, { plugin: string; icon: LoadedFileIcon }>(),
      };

      for (const plugin of watch(plugins)) {
        if (plugin.status !== 'enabled') {
          continue;
        }

        for (const kind of ['names', 'extensions'] as const) {
          for (const [key, icon] of this.#lowercase(plugin.fileIcons[kind])) {
            const first = merged[kind].get(key);
            if (first === undefined) {
              merged[kind].set(key, { plugin: plugin.id, icon });
            } else {
              warnings.push(
                `Plugins ${first.plugin} and ${plugin.id} both have a file icon for the ${kind === 'names' ? 'name' : 'extension'} "${key}". ${first.plugin}'s is used.`,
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
    });

    this.fileIcons = computed(({ watch }) => {
      const theme = watch(this.fileIconThemes).get(watch(frontend).appearance.fileIconTheme) ?? FILE_ICONS;
      const pluginIcons = watch(pluginFileIcons);
      const brightness = watch(this.brightness);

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
          names: images(this.#lowercase(theme.names)),
          extensions: images(this.#lowercase(theme.extensions)),
          file: image(theme.file),
          folder,
          folderOpen: theme.folderOpen === undefined ? folder : image(theme.folderOpen),
        };
      }

      return {
        ...icons,
        names: { ...images(Object.entries(pluginIcons.names)), ...icons.names },
        extensions: { ...images(Object.entries(pluginIcons.extensions)), ...icons.extensions },
      };
    });

    // TODO: Log this properly
    const warn = ({ warnings }: { warnings: string[] }) => {
      for (const warning of warnings) {
        console.warn(warning);
      }
    };

    warn(pluginFileIcons.peek());
    this.#disposable = pluginFileIcons.watchUnscoped(warn);
  }

  #resolve(theme: Theme | undefined, brightness: 'light' | 'dark'): ActiveTheme {
    const elsewise = THEMES.get({ source: 'elsewise', id: 'elsewise' })?.[brightness];
    const variant = theme?.[brightness];

    const colors = { ...elsewise?.interface, ...variant?.interface };
    const editor = { ...elsewise?.editor, ...variant?.editor };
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

  #lowercase(icons: Record<string, LoadedFileIcon> = {}): Map<string, LoadedFileIcon> {
    const lowercased = new Map<string, LoadedFileIcon>();
    for (const [key, icon] of Object.entries(icons)) {
      if (!lowercased.has(key.toLowerCase())) {
        lowercased.set(key.toLowerCase(), icon);
      }
    }
    return lowercased;
  }

  dispose(): void {
    this.#disposable();
  }
}

export function systemBrightness(): ValueListenable<'light' | 'dark'> {
  const matcher = matchMedia('(prefers-color-scheme: dark)');
  const brightness = new ValueNotifier<'light' | 'dark'>(matcher.matches ? 'dark' : 'light');
  matcher.addEventListener('change', () => {
    brightness.set(matcher.matches ? 'dark' : 'light');
  });
  return brightness;
}

export function userThemes(scope: Scope): PromiseNotifier<UserTheme<Theme>[]> {
  return awaited(scope, async () => {
    const themes = (await window.bridge?.settings?.userThemes()) ?? [];
    for (const theme of themes) {
      // TODO: Log this properly
      if ('error' in theme) {
        console.error(`Theme ${theme.id} failed to load: ${theme.error}`);
      }
    }
    return themes;
  });
}

export function userSystemIconThemes(scope: Scope): PromiseNotifier<UserTheme<LoadedSystemIconTheme>[]> {
  return awaited(scope, async () => {
    const themes = (await window.bridge?.settings?.userSystemIconThemes()) ?? [];
    for (const theme of themes) {
      // TODO: Log this properly
      if ('error' in theme) {
        console.error(`System icon theme ${theme.id} failed to load: ${theme.error}`);
      }
    }
    return themes;
  });
}

export function userFileIconThemes(scope: Scope): PromiseNotifier<UserTheme<LoadedFileIconTheme>[]> {
  return awaited(scope, async () => {
    const themes = (await window.bridge?.settings?.userFileIconThemes()) ?? [];
    for (const theme of themes) {
      // TODO: Log this properly
      if ('error' in theme) {
        console.error(`File icon theme ${theme.id} failed to load: ${theme.error}`);
      } else {
        for (const warning of fileIconWarnings(theme.theme)) {
          console.warn(`File icon theme ${theme.id}: ${warning}`);
        }
      }
    }
    return themes;
  });
}

// TODO: This needs to go.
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

function keyOf(id: ThemeId | SystemIconThemeId | FileIconThemeId): readonly unknown[] {
  return id.source === 'plugin' ? [id.source, id.plugin, id.id] : [id.source, id.id];
}
