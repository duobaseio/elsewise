import {
  type ActiveTheme,
  type Appearance,
  BundledTheme,
  type FrontendSettings,
  Theme,
  type ThemeId,
} from '@elsewise/frontend-plugin';
import {
  type AsyncValue,
  awaited,
  computed,
  KeyedMap,
  type Scope,
  type ValueListenable,
  ValueNotifier,
} from '@elsewise/otherwise';
import type { Plugin } from '@/plugins/plugin-store';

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
  readonly brightness: ValueListenable<'light' | 'dark'>;
  readonly themes: ValueListenable<ReadonlyMap<ThemeId, Theme>>;
  readonly theme: ValueListenable<ActiveTheme>;

  constructor(
    system: ValueListenable<'light' | 'dark'>,
    frontend: ValueListenable<FrontendSettings>,
    plugins: ValueListenable<readonly Plugin[]>,
    userThemes: ValueListenable<AsyncValue<readonly ({ id: string; theme: Theme } | { id: string; error: string })[]>>,
  ) {
    this.brightness = computed(({ watch }) => {
      const { brightness } = watch(frontend).appearance;
      return brightness === 'system' ? watch(system) : brightness;
    });

    this.themes = computed(({ watch }) => {
      const themes = new KeyedMap(keyOf, BUNDLED_THEMES);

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
  }

  #resolve(theme: Theme | undefined, brightness: 'light' | 'dark'): ActiveTheme {
    const elsewise = BUNDLED_THEMES.get({ source: 'elsewise', id: 'elsewise' })?.[brightness];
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
}

export function systemBrightness(): ValueListenable<'light' | 'dark'> {
  const matcher = matchMedia('(prefers-color-scheme: dark)');
  const brightness = new ValueNotifier<'light' | 'dark'>(matcher.matches ? 'dark' : 'light');
  matcher.addEventListener('change', () => {
    brightness.set(matcher.matches ? 'dark' : 'light');
  });
  return brightness;
}

export function userThemes(scope: Scope) {
  return awaited(scope, async () => {
    const themes = (await window.bridge?.settings?.userThemes()) ?? [];
    for (const theme of themes) {
      if ('error' in theme) {
        console.error(`Theme ${theme.id} failed to load: ${theme.error}`);
      }
    }
    return themes;
  });
}

function keyOf(id: ThemeId): readonly unknown[] {
  return id.source === 'plugin' ? [id.source, id.plugin, id.id] : [id.source, id.id];
}
