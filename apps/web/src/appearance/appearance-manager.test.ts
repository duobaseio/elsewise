import type { InstalledFrontendPlugin, UserTheme } from '@elsewise/bridge';
import type { InvalidPlugin } from '@elsewise/core';
import {
  type ActiveTheme,
  BundledTheme,
  DEFAULT_FRONTEND_SETTINGS,
  type FrontendSettings,
  Theme,
  type ThemeId,
  type ThemeVariant,
} from '@elsewise/frontend-plugin';
import { pluginStore } from '@test/plugins';
import { observable, reaction } from 'mobx';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { AppearanceManager, userThemes } from '@/appearance/appearance-manager';
import elsewise from '@/appearance/bundled/elsewise.json';

const NIGHT: { readonly id: ThemeId; readonly theme: Theme } = {
  id: { source: 'plugin', plugin: '@acme/themes', id: 'night' },
  theme: {
    name: 'Night',
    dark: {
      interface: { background: '#000000', foreground: '#eeeeee' },
      editor: { background: '#010101', tokens: { keyword: { color: '#ff0000' }, punctuation: { bold: true } } },
      terminal: { red: '#ff5555' },
    },
  },
};

const ELSEWISE = Theme.parse(elsewise);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Returns the plugin `id` with `themes`.
function plugin(id: string, themes: InstalledFrontendPlugin['themes'], enabled = true): InstalledFrontendPlugin {
  return {
    manifest: { id, name: id, version: '1.0.0', elsewise: '^1.0.0', frontend: { main: 'main.js' } },
    enabled,
    themes,
    keymaps: [],
    systemIconThemes: [],
    fileIconThemes: [],
    fileIcons: { icons: {} },
    url: '',
  };
}

// Returns an appearance without plugins, and the system brightness and settings that it follows.
function setUp(settings: FrontendSettings = DEFAULT_FRONTEND_SETTINGS, themes: readonly UserTheme[] = []) {
  const system = observable.box<'light' | 'dark'>('light');
  const frontend = observable.box(settings, { deep: false });
  const appearance = new AppearanceManager(
    system,
    frontend,
    observable.box([], { deep: false }),
    observable.box(themes, { deep: false }),
  );
  return { appearance, system, frontend };
}

// Returns the themes with `plugins` installed and the user's `themes`.
async function themes(
  plugins: readonly (InstalledFrontendPlugin | InvalidPlugin)[],
  user: readonly UserTheme[] = [],
): Promise<readonly (readonly [ThemeId, Theme])[]> {
  // The store reads the plugins through the bridge, which Node lacks.
  vi.stubGlobal('window', {});
  const store = await pluginStore(plugins);
  const appearance = new AppearanceManager(
    observable.box<'light' | 'dark'>('light'),
    observable.box(DEFAULT_FRONTEND_SETTINGS, { deep: false }),
    store.plugins,
    observable.box(user, { deep: false }),
  );
  return [...appearance.themes.get()];
}

// Returns the active theme for `brightness` with the user's `theme` selected, which is not loaded when undefined.
function active(theme: Theme | undefined, brightness: 'light' | 'dark'): ActiveTheme {
  const { appearance } = setUp(
    {
      ...DEFAULT_FRONTEND_SETTINGS,
      appearance: { ...DEFAULT_FRONTEND_SETTINGS.appearance, brightness, theme: { source: 'user', id: 'night' } },
    },
    theme === undefined ? [] : [{ id: 'night', theme }],
  );
  return appearance.theme.get();
}

// Returns `variant` with the scrollbar markers' and diff's colors it resolves to, which it leaves to the interface's.
function resolved(variant: ThemeVariant | undefined) {
  const colors = variant?.interface ?? {};
  return {
    ...variant,
    editor: {
      ...variant?.editor,
      scrollbarMarkers: {
        error: colors.error,
        warning: colors['warning-fill'],
        info: colors.info,
        hint: colors.disabled,
        searchMatch: variant?.editor.searchMatch,
        usage: colors['info-line'],
      },
      diff: {
        addedLine: colors['success-wash'],
        addedText: colors['success-line'],
        addedGutter: colors['success-line'],
        deletedLine: colors['error-wash'],
        deletedText: colors['error-line'],
        deletedGutter: colors['error-line'],
        ...variant?.editor.diff,
      },
    },
  };
}

describe('brightness', () => {
  test('calls listener with each new brightness', () => {
    const { appearance, system, frontend } = setUp();
    const changes: string[] = [];
    reaction(
      () => appearance.brightness.get(),
      (brightness) => changes.push(brightness),
    );
    system.set('dark');
    frontend.set({
      ...DEFAULT_FRONTEND_SETTINGS,
      appearance: { ...DEFAULT_FRONTEND_SETTINGS.appearance, brightness: 'light' },
    });

    expect(changes).toEqual(['dark', 'light']);
  });

  test('ignores unchanged brightness', () => {
    const { appearance, frontend } = setUp();
    const listener = vi.fn();
    reaction(() => appearance.brightness.get(), listener);
    frontend.set({
      ...DEFAULT_FRONTEND_SETTINGS,
      appearance: { ...DEFAULT_FRONTEND_SETTINGS.appearance, brightness: 'light' },
    });

    expect(listener).not.toHaveBeenCalled();
  });
});

describe('themes', () => {
  test('starts with bundled themes', async () => {
    expect((await themes([])).map(([id]) => id.id)).toEqual(BundledTheme.options);
  });

  test('appends user and plugin themes', async () => {
    expect(
      await themes(
        [plugin('@acme/themes', [{ id: 'night', theme: NIGHT.theme }])],
        [{ id: 'dusk', theme: NIGHT.theme }],
      ),
    ).toEqual([...(await themes([])), [{ source: 'user', id: 'dusk' }, NIGHT.theme], [NIGHT.id, NIGHT.theme]]);
  });

  test('skips disabled plugin', async () => {
    expect(await themes([plugin('@acme/themes', [{ id: 'night', theme: NIGHT.theme }], false)])).toEqual(
      await themes([]),
    );
  });

  test('skips invalid plugin', async () => {
    expect(await themes([{ id: '@acme/themes', enabled: true, error: 'manifest.json does not exist' }])).toEqual(
      await themes([]),
    );
  });

  test('skips unreadable themes', async () => {
    expect(
      await themes(
        [plugin('@acme/themes', [{ id: 'night', error: 'night.json is not JSON' }])],
        [{ id: 'dusk', error: 'dusk.json is not JSON' }],
      ),
    ).toEqual(await themes([]));
  });
});

describe('theme', () => {
  test('calls listener with each new theme', () => {
    const { appearance, system } = setUp();
    const changes: ActiveTheme[] = [];
    reaction(
      () => appearance.theme.get(),
      (theme) => changes.push(theme),
    );
    system.set('dark');
    system.set('light');

    expect(changes).toEqual([resolved(ELSEWISE.dark), resolved(ELSEWISE.light)]);
  });

  test('ignores unchanged theme', () => {
    const { appearance, frontend } = setUp();
    const listener = vi.fn();
    reaction(() => appearance.theme.get(), listener);
    frontend.set({ ...DEFAULT_FRONTEND_SETTINGS, keymap: { source: 'user', id: 'mine' } });

    expect(listener).not.toHaveBeenCalled();
  });

  test('falls back to Elsewise without theme', () => {
    expect(active(undefined, 'dark')).toEqual(resolved(ELSEWISE.dark));
  });

  test('falls back to Elsewise variant for missing brightness', () => {
    expect(active(NIGHT.theme, 'light')).toEqual(resolved(ELSEWISE.light));
  });

  test('fills unspecified colors from Elsewise', () => {
    expect(active(NIGHT.theme, 'dark')).toEqual({
      interface: { ...ELSEWISE.dark?.interface, background: '#000000', foreground: '#eeeeee' },
      editor: {
        ...resolved(ELSEWISE.dark).editor,
        background: '#010101',
        // Night's own interface colors, which are Elsewise's, rather than Elsewise's diff.
        diff: {
          addedLine: ELSEWISE.dark?.interface['success-wash'],
          addedText: ELSEWISE.dark?.interface['success-line'],
          addedGutter: ELSEWISE.dark?.interface['success-line'],
          deletedLine: ELSEWISE.dark?.interface['error-wash'],
          deletedText: ELSEWISE.dark?.interface['error-line'],
          deletedGutter: ELSEWISE.dark?.interface['error-line'],
        },
        tokens: { ...ELSEWISE.dark?.editor.tokens, keyword: { color: '#ff0000' }, punctuation: { bold: true } },
      },
      terminal: { ...ELSEWISE.dark?.terminal, red: '#ff5555' },
    });
  });

  test('fills unspecified scrollbar markers from interface colors', () => {
    const theme: Theme = {
      name: 'Night',
      dark: {
        interface: { error: '#ff0000', 'warning-fill': '#ffff00' },
        editor: { scrollbarMarkers: { error: '#880000' } },
        terminal: {},
      },
    };

    expect(active(theme, 'dark').editor.scrollbarMarkers).toMatchObject({
      error: '#880000',
      warning: '#ffff00',
      info: ELSEWISE.dark?.interface.info,
    });
  });

  test('fills unspecified diff colors from interface colors', () => {
    const theme: Theme = {
      name: 'Night',
      dark: {
        interface: { 'success-wash': '#002200', 'error-line': '#ff0000' },
        editor: { diff: { deletedLine: '#220000' } },
        terminal: {},
      },
    };

    expect(active(theme, 'dark').editor.diff).toMatchObject({
      addedLine: '#002200',
      addedText: ELSEWISE.dark?.interface['success-line'],
      deletedLine: '#220000',
      deletedGutter: '#ff0000',
    });
  });
});

describe('userThemes', () => {
  test('returns none without bridge', async () => {
    vi.stubGlobal('window', {});

    expect((await userThemes()).get()).toEqual([]);
  });

  test('logs unreadable theme', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const themes = [
      { id: 'dusk', theme: NIGHT.theme },
      { id: 'dawn', error: 'dawn.json is not JSON' },
    ];
    vi.stubGlobal('window', { bridge: { settings: { userThemes: async () => themes, onChange: () => {} } } });

    expect((await userThemes()).get()).toEqual(themes);
    expect(error).toHaveBeenCalledExactlyOnceWith('Theme dawn failed to load: dawn.json is not JSON');
  });
});
