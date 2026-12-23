import type { UserTheme } from '@elsewise/bridge';
import { isEqual } from '@elsewise/core';
import {
  type ActiveTheme,
  type Appearance,
  BundledTheme,
  type FrontendSettings,
  type ReadonlySignal,
  Theme,
  type ThemeId,
} from '@elsewise/frontend-plugin';
import { computed, observable } from 'mobx';
import { useApplicationManager } from '@/application-context';
import { KeyedMap } from '@/collection/keyed-map';
import type { Plugin } from '@/plugins/plugin-store';
import { useSignal } from '@/signals';

const BUNDLED_THEMES: ReadonlyMap<ThemeId, Theme> = new KeyedMap(
  keyOf,
  Object.entries(import.meta.glob<unknown>('./bundled/*.json', { eager: true, import: 'default' })).map(
    ([path, content]): [ThemeId, Theme] => [
      { source: 'elsewise', id: BundledTheme.parse(path.slice('./bundled/'.length, -'.json'.length)) },
      Theme.parse(content),
    ],
  ),
);

export class AppearanceManager implements Appearance {
  /**
   * The current brightness.
   */
  readonly brightness: ReadonlySignal<'light' | 'dark'>;
  /**
   * The user's themes.
   */
  readonly userThemes: ReadonlySignal<readonly UserTheme[]>;
  /**
   * All themes, including bundled, plugin and user themes.
   */
  readonly themes: ReadonlySignal<ReadonlyMap<ThemeId, Theme>>;
  /**
   * The active theme.
   */
  readonly theme: ReadonlySignal<ActiveTheme>;

  constructor(
    system: ReadonlySignal<'light' | 'dark'>,
    frontend: ReadonlySignal<FrontendSettings>,
    plugins: ReadonlySignal<readonly Plugin[]>,
    userThemes: ReadonlySignal<readonly UserTheme[]>,
  ) {
    this.userThemes = userThemes;
    this.brightness = computed(
      () => {
        const { brightness } = frontend.get().appearance;
        return brightness === 'system' ? system.get() : brightness;
      },
      { keepAlive: true },
    );
    this.themes = computed(
      () => {
        const themes = new KeyedMap(keyOf, BUNDLED_THEMES);

        for (const entry of this.userThemes.get()) {
          if (!('error' in entry)) {
            themes.set({ source: 'user', id: entry.id }, entry.theme);
          }
        }

        for (const plugin of plugins.get()) {
          if (plugin.status === 'enabled') {
            for (const { id, theme } of plugin.themes) {
              themes.set({ source: 'plugin', plugin: plugin.id, id }, theme);
            }
          }
        }
        return themes;
      },
      { keepAlive: true },
    );
    this.theme = computed(
      () => {
        const { appearance, editor, terminal } = frontend.get();
        const themes = this.themes.get();
        const brightness = this.brightness.get();

        const selected = themes.get(appearance.theme);
        const elsewise = BUNDLED_THEMES.get({ source: 'elsewise', id: 'elsewise' })?.[brightness];

        const interfaceTheme = selected?.[brightness]?.interface;

        const editorTheme = (themes.get(editor.theme ?? appearance.theme) ?? selected)?.[brightness] ?? elsewise;
        const editorColors = { ...elsewise?.interface, ...editorTheme?.interface };
        const editorBase = { ...elsewise?.editor, ...editorTheme?.editor };

        const terminalTheme = (themes.get(terminal.theme ?? appearance.theme) ?? selected)?.[brightness]?.terminal;

        return {
          interface: { ...elsewise?.interface, ...interfaceTheme },
          editor: {
            ...editorBase,
            scrollbarMarkers: {
              error: editorColors.error,
              warning: editorColors['warning-fill'],
              info: editorColors.info,
              hint: editorColors.disabled,
              searchMatch: editorBase.searchMatch,
              usage: editorColors['info-line'],
              ...editorTheme?.editor.scrollbarMarkers,
            },
            diff: {
              addedLine: editorColors['success-wash'],
              addedText: editorColors['success-line'],
              addedGutter: editorColors['success-line'],
              deletedLine: editorColors['error-wash'],
              deletedText: editorColors['error-line'],
              deletedGutter: editorColors['error-line'],
              ...editorTheme?.editor.diff,
            },
            tokens: { ...elsewise?.editor.tokens, ...editorTheme?.editor.tokens },
          },
          terminal: { ...elsewise?.terminal, ...terminalTheme },
        } as ActiveTheme;
      },
      { equals: isEqual, keepAlive: true },
    );
  }
}

function keyOf(id: ThemeId): readonly unknown[] {
  return id.source === 'plugin' ? [id.source, id.plugin, id.id] : [id.source, id.id];
}

export function systemBrightness(): ReadonlySignal<'light' | 'dark'> {
  const matcher = matchMedia('(prefers-color-scheme: dark)');
  const brightness = observable.box<'light' | 'dark'>(matcher.matches ? 'dark' : 'light');
  matcher.addEventListener('change', () => {
    brightness.set(matcher.matches ? 'dark' : 'light');
  });
  return brightness;
}

export async function userThemes(): Promise<ReadonlySignal<readonly UserTheme[]>> {
  const read = async () => {
    const themes = (await window.bridge?.settings?.userThemes()) ?? [];
    for (const theme of themes) {
      if ('error' in theme) {
        console.error(`Theme ${theme.id} failed to load: ${theme.error}`);
      }
    }
    return themes;
  };

  const themes = observable.box<readonly UserTheme[]>(await read(), { deep: false });
  window.bridge?.settings?.onChange((changed) => {
    if (changed === 'themes') {
      void read().then((loaded) => themes.set(loaded));
    }
  });
  return themes;
}

export function useAppearance<T>(select: (appearance: AppearanceManager) => ReadonlySignal<T>): T {
  return useSignal(select(useApplicationManager().appearance));
}
