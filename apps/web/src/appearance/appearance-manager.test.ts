import type { InstalledFrontendPlugin } from '@elsewise/bridge';
import type { InvalidPlugin } from '@elsewise/core';
import {
  type Brightness,
  BundledTheme,
  DEFAULT_FRONTEND_SETTINGS,
  type FrontendSettings,
  Theme,
  type ThemeId,
  type ThemeVariant,
} from '@elsewise/frontend-plugin';
import { TreeScope, ValueNotifier } from '@elsewise/otherwise';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { AppearanceManager, systemBrightness, userThemes } from '@/appearance/appearance-manager';
import dracula from '@/appearance/bundled/dracula.json';
import elsewise from '@/appearance/bundled/elsewise.json';
import { pluginStore } from '../../test/plugins';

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

const USER: ThemeId = { source: 'user', id: 'user' };

const MISSING: ThemeId = { source: 'plugin', plugin: '@missing/plugin', id: 'dusk' };

const ELSEWISE = Theme.parse(elsewise);

afterEach(() => {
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

// Returns the settings with `brightness` and the interface's `theme`.
function frontend(brightness: Brightness, theme: ThemeId): FrontendSettings {
  return { ...DEFAULT_FRONTEND_SETTINGS, appearance: { ...DEFAULT_FRONTEND_SETTINGS.appearance, brightness, theme } };
}

// Returns a manager with `settings`, `plugins` installed and the user's themes.
async function manager(
  settings: FrontendSettings = DEFAULT_FRONTEND_SETTINGS,
  plugins: readonly (InstalledFrontendPlugin | InvalidPlugin)[] = [],
  user: InstalledFrontendPlugin['themes'] = [],
): Promise<AppearanceManager> {
  // The store reads the plugins through the bridge, which Node lacks.
  vi.stubGlobal('window', {});
  const store = await pluginStore(plugins);
  return new AppearanceManager(
    new ValueNotifier<'light' | 'dark'>('light'),
    new ValueNotifier(settings),
    store.plugins,
    new ValueNotifier({ status: 'data', value: user }),
  );
}

// Returns the active theme with `theme` selected under `brightness`.
async function active(theme: Theme, brightness: 'light' | 'dark') {
  return (await manager(frontend(brightness, USER), [], [{ id: USER.id, theme }])).theme.peek();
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
  test('follows setting', async () => {
    const appearance = await manager(frontend('dark', DEFAULT_FRONTEND_SETTINGS.appearance.theme));

    expect(appearance.brightness.peek()).toBe('dark');
  });

  test('follows system for system setting', async () => {
    const system = new ValueNotifier<'light' | 'dark'>('light');
    const appearance = new AppearanceManager(
      system,
      new ValueNotifier(frontend('system', DEFAULT_FRONTEND_SETTINGS.appearance.theme)),
      new ValueNotifier([]),
      new ValueNotifier({ status: 'data', value: [] }),
    );

    system.set('dark');

    expect(appearance.brightness.peek()).toBe('dark');
  });
});

describe('themes', () => {
  test('starts with bundled themes', async () => {
    expect([...(await manager()).themes.peek().keys()].map(({ id }) => id)).toEqual(BundledTheme.options);
  });

  test('appends user and plugin themes', async () => {
    const appearance = await manager(
      DEFAULT_FRONTEND_SETTINGS,
      [plugin('@acme/themes', [{ id: 'night', theme: NIGHT.theme }])],
      [{ id: 'dusk', theme: NIGHT.theme }],
    );

    expect([...appearance.themes.peek()]).toEqual([
      ...(await manager()).themes.peek(),
      [{ source: 'user', id: 'dusk' }, NIGHT.theme],
      [NIGHT.id, NIGHT.theme],
    ]);
  });

  test('skips disabled plugin', async () => {
    const appearance = await manager(DEFAULT_FRONTEND_SETTINGS, [
      plugin('@acme/themes', [{ id: 'night', theme: NIGHT.theme }], false),
    ]);

    expect(appearance.themes.peek()).toEqual((await manager()).themes.peek());
  });

  test('skips invalid plugin', async () => {
    const appearance = await manager(DEFAULT_FRONTEND_SETTINGS, [
      { id: '@acme/themes', enabled: true, error: 'manifest.json does not exist' },
    ]);

    expect(appearance.themes.peek()).toEqual((await manager()).themes.peek());
  });

  test('skips unreadable themes', async () => {
    const appearance = await manager(
      DEFAULT_FRONTEND_SETTINGS,
      [plugin('@acme/themes', [{ id: 'night', error: 'night.json is not JSON' }])],
      [{ id: 'dusk', error: 'dusk.json is not JSON' }],
    );

    expect(appearance.themes.peek()).toEqual((await manager()).themes.peek());
  });

  test('skips user themes while loading', async () => {
    const appearance = new AppearanceManager(
      new ValueNotifier<'light' | 'dark'>('light'),
      new ValueNotifier(DEFAULT_FRONTEND_SETTINGS),
      new ValueNotifier([]),
      new ValueNotifier({ status: 'loading' }),
    );

    expect(appearance.themes.peek()).toEqual((await manager()).themes.peek());
  });
});

describe('theme', () => {
  test('falls back to Elsewise without theme', async () => {
    expect((await manager(frontend('dark', MISSING))).theme.peek()).toEqual(resolved(ELSEWISE.dark));
  });

  test('falls back to Elsewise variant for missing brightness', async () => {
    expect(await active(NIGHT.theme, 'light')).toEqual(resolved(ELSEWISE.light));
  });

  test('fills unspecified colors from Elsewise', async () => {
    expect(await active(NIGHT.theme, 'dark')).toEqual({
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

  test('fills unspecified scrollbar markers from interface colors', async () => {
    const theme: Theme = {
      name: 'Night',
      dark: {
        interface: { error: '#ff0000', 'warning-fill': '#ffff00' },
        editor: { scrollbarMarkers: { error: '#880000' } },
        terminal: {},
      },
    };

    expect((await active(theme, 'dark')).editor.scrollbarMarkers).toMatchObject({
      error: '#880000',
      warning: '#ffff00',
      info: ELSEWISE.dark?.interface.info,
    });
  });

  test('fills unspecified diff colors from interface colors', async () => {
    const theme: Theme = {
      name: 'Night',
      dark: {
        interface: { 'success-wash': '#002200', 'error-line': '#ff0000' },
        editor: { diff: { deletedLine: '#220000' } },
        terminal: {},
      },
    };

    expect((await active(theme, 'dark')).editor.diff).toMatchObject({
      addedLine: '#002200',
      addedText: ELSEWISE.dark?.interface['success-line'],
      deletedLine: '#220000',
      deletedGutter: '#ff0000',
    });
  });

  test('follows interface theme for missing editor and terminal themes', async () => {
    const settings = frontend('dark', { source: 'elsewise', id: 'dracula' });
    const appearance = await manager({
      ...settings,
      editor: { ...settings.editor, theme: MISSING },
      terminal: { ...settings.terminal, theme: MISSING },
    });

    const expected = await active(Theme.parse(dracula), 'dark');
    expect(appearance.theme.peek().editor).toEqual(expected.editor);
    expect(appearance.theme.peek().terminal).toEqual(expected.terminal);
  });

  test('follows settings', async () => {
    const settings = new ValueNotifier(frontend('dark', MISSING));
    const appearance = new AppearanceManager(
      new ValueNotifier<'light' | 'dark'>('light'),
      settings,
      new ValueNotifier([]),
      new ValueNotifier({ status: 'data', value: [] }),
    );

    settings.set(frontend('light', MISSING));

    expect(appearance.theme.peek()).toEqual(resolved(ELSEWISE.light));
  });
});

describe('systemBrightness', () => {
  test('follows system', () => {
    const listeners: (() => void)[] = [];
    const matcher = { matches: false, addEventListener: (_: string, listener: () => void) => listeners.push(listener) };
    vi.stubGlobal('matchMedia', () => matcher);
    const brightness = systemBrightness();
    expect(brightness.peek()).toBe('light');

    matcher.matches = true;
    for (const listener of listeners) {
      listener();
    }

    expect(brightness.peek()).toBe('dark');
  });
});

describe('userThemes', () => {
  test('returns none without bridge', async () => {
    vi.stubGlobal('window', {});

    await expect(userThemes(new TreeScope('test')).peekPromise()).resolves.toEqual([]);
  });

  test('logs unreadable theme', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const themes = [
      { id: 'dusk', theme: NIGHT.theme },
      { id: 'dawn', error: 'dawn.json is not JSON' },
    ];
    vi.stubGlobal('window', { bridge: { settings: { userThemes: async () => themes } } });

    await expect(userThemes(new TreeScope('test')).peekPromise()).resolves.toEqual(themes);
    expect(error).toHaveBeenCalledExactlyOnceWith('Theme dawn failed to load: dawn.json is not JSON');
  });

  test('reads again on retry', async () => {
    const themes = [{ id: 'dusk', theme: NIGHT.theme }];
    const read = vi.fn(async () => themes);
    vi.stubGlobal('window', { bridge: { settings: { userThemes: read } } });
    const user = userThemes(new TreeScope('test'));
    await user.peekPromise();

    user.retry();

    await user.peekPromise();
    expect(read).toHaveBeenCalledTimes(2);
  });
});
