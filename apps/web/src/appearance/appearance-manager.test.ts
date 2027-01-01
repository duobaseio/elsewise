import type { InstalledFrontendPlugin, LoadedFileIconTheme, LoadedSystemIconTheme } from '@elsewise/bridge';
import { DEFAULT_FILE_ICONS } from '@elsewise/components/components/file-icon';
import type { IconName } from '@elsewise/components/components/icon';
import type { InvalidPlugin } from '@elsewise/core';
import {
  type Brightness,
  BundledFileIconTheme,
  BundledSystemIconTheme,
  BundledTheme,
  DEFAULT_FRONTEND_SETTINGS,
  type FrontendSettings,
  type SystemIconTheme,
  Theme,
  type ThemeId,
  type ThemeVariant,
} from '@elsewise/frontend-plugin';
import { awaited, TreeScope, ValueNotifier } from '@elsewise/otherwise';
import { afterEach, describe, expect, expectTypeOf, test, vi } from 'vitest';
import {
  AppearanceManager,
  fileIconWarnings,
  systemBrightness,
  userFileIconThemes,
  userSystemIconThemes,
  userThemes,
} from '@/appearance/appearance-manager';
import dracula from '@/appearance/bundled/dracula.json';
import elsewise from '@/appearance/bundled/elsewise.json';
import type { Plugin } from '@/plugins/plugin-store';
import { loaded } from '../../test/appearance';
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

const OUTLINE: LoadedSystemIconTheme = { name: 'Outline', icons: { close: 'data:image/svg+xml,outline' } };
const SOLID: LoadedSystemIconTheme = { name: 'Solid', icons: { close: 'data:image/svg+xml,solid' } };

const FLAT: LoadedFileIconTheme = {
  name: 'Flat',
  names: { Dockerfile: 'app://flat/docker.svg' },
  extensions: { ts: { light: 'app://flat/ts-light.svg', dark: 'app://flat/ts-dark.svg' } },
  file: 'app://flat/file.svg',
};

afterEach(() => {
  vi.unstubAllGlobals();
});

// Returns the plugin `id` with `themes` and the icon `parts`.
function plugin(
  id: string,
  themes: InstalledFrontendPlugin['themes'],
  enabled = true,
  parts: Partial<Pick<InstalledFrontendPlugin, 'systemIconThemes' | 'fileIconThemes' | 'fileIcons'>> = {},
): InstalledFrontendPlugin {
  return {
    manifest: { id, name: id, version: '1.0.0', elsewise: '^1.0.0', frontend: { main: 'main.js' } },
    enabled,
    themes,
    keymaps: [],
    systemIconThemes: [],
    fileIconThemes: [],
    fileIcons: { icons: {} },
    url: '',
    ...parts,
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
  userSystemIconThemes: InstalledFrontendPlugin['systemIconThemes'] = [],
  userFileIconThemes: InstalledFrontendPlugin['fileIconThemes'] = [],
): Promise<AppearanceManager> {
  // The store reads the plugins through the bridge, which Node lacks.
  vi.stubGlobal('window', {});
  const store = await pluginStore(plugins);
  return new AppearanceManager(
    new ValueNotifier<'light' | 'dark'>('light'),
    new ValueNotifier(settings),
    store.plugins,
    loaded(user),
    loaded(userSystemIconThemes),
    loaded(userFileIconThemes),
  );
}

// Returns the file icons with `theme` as the user's selected theme under `brightness`, and `plugins` installed.
async function fileIcons(
  theme: LoadedFileIconTheme | undefined,
  brightness: 'light' | 'dark' = 'light',
  plugins: readonly InstalledFrontendPlugin[] = [],
) {
  const settings: FrontendSettings = {
    ...DEFAULT_FRONTEND_SETTINGS,
    appearance: { ...DEFAULT_FRONTEND_SETTINGS.appearance, brightness, fileIconTheme: { source: 'user', id: 'flat' } },
  };
  return (
    await manager(settings, plugins, [], [], theme === undefined ? [] : [{ id: 'flat', theme }])
  ).fileIcons.peek();
}

// Returns the plugin `id` with file icons for `names` and `extensions`.
function icons(id: string, names: Record<string, string> = {}, extensions: Record<string, string> = {}) {
  return plugin(id, [], true, { fileIcons: { icons: { names, extensions } } });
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

test('SystemIconTheme lists every IconName', () => {
  expectTypeOf<keyof SystemIconTheme['icons']>().toEqualTypeOf<IconName>();
});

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
      loaded([]),
      loaded([]),
      loaded([]),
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
      awaited(new TreeScope('test'), () => new Promise<never>(() => {})),
      loaded([]),
      loaded([]),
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
      loaded([]),
      loaded([]),
      loaded([]),
    );

    settings.set(frontend('light', MISSING));

    expect(appearance.theme.peek()).toEqual(resolved(ELSEWISE.light));
  });
});

describe('systemIconThemes', () => {
  test('starts with bundled themes', async () => {
    expect([...(await manager()).systemIconThemes.peek().keys()].map(({ id }) => id)).toEqual(
      BundledSystemIconTheme.options,
    );
  });

  test('appends user and plugin themes', async () => {
    const appearance = await manager(
      DEFAULT_FRONTEND_SETTINGS,
      [plugin('@acme/icons', [], true, { systemIconThemes: [{ id: 'solid', theme: SOLID }] })],
      [],
      [{ id: 'outline', theme: OUTLINE }],
    );

    expect([...appearance.systemIconThemes.peek()]).toEqual([
      ...(await manager()).systemIconThemes.peek(),
      [{ source: 'user', id: 'outline' }, OUTLINE],
      [{ source: 'plugin', plugin: '@acme/icons', id: 'solid' }, SOLID],
    ]);
  });

  test('skips disabled plugin', async () => {
    const appearance = await manager(DEFAULT_FRONTEND_SETTINGS, [
      plugin('@acme/icons', [], false, { systemIconThemes: [{ id: 'solid', theme: SOLID }] }),
    ]);

    expect(appearance.systemIconThemes.peek()).toEqual((await manager()).systemIconThemes.peek());
  });

  test('skips unreadable themes', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const appearance = await manager(
      DEFAULT_FRONTEND_SETTINGS,
      [plugin('@acme/icons', [], true, { systemIconThemes: [{ id: 'solid', error: 'theme.json is not JSON' }] })],
      [],
      [{ id: 'outline', error: 'theme.json is not JSON' }],
    );

    expect(appearance.systemIconThemes.peek()).toEqual((await manager()).systemIconThemes.peek());
    expect(error).toHaveBeenCalledExactlyOnceWith(
      "Plugin @acme/icons's system icon theme solid failed to load: theme.json is not JSON",
    );
  });
});

describe('systemIcons', () => {
  test('returns selected theme icons', async () => {
    const settings: FrontendSettings = {
      ...DEFAULT_FRONTEND_SETTINGS,
      appearance: {
        ...DEFAULT_FRONTEND_SETTINGS.appearance,
        systemIconTheme: { source: 'plugin', plugin: '@acme/icons', id: 'solid' },
      },
    };
    const appearance = await manager(settings, [
      plugin('@acme/icons', [], true, { systemIconThemes: [{ id: 'solid', theme: SOLID }] }),
    ]);

    expect(appearance.systemIcons.peek()).toEqual(SOLID.icons);
  });

  test('falls back to Elsewise for missing theme', async () => {
    const settings: FrontendSettings = {
      ...DEFAULT_FRONTEND_SETTINGS,
      appearance: { ...DEFAULT_FRONTEND_SETTINGS.appearance, systemIconTheme: { source: 'user', id: 'outline' } },
    };

    expect((await manager(settings)).systemIcons.peek()).toEqual({});
  });
});

describe('fileIconThemes', () => {
  test('starts with bundled themes', async () => {
    expect([...(await manager()).fileIconThemes.peek().keys()].map(({ id }) => id)).toEqual(
      BundledFileIconTheme.options,
    );
  });

  test('appends user and plugin themes', async () => {
    const appearance = await manager(
      DEFAULT_FRONTEND_SETTINGS,
      [plugin('@acme/icons', [], true, { fileIconThemes: [{ id: 'flat', theme: FLAT }] })],
      [],
      [],
      [{ id: 'round', theme: FLAT }],
    );

    expect([...appearance.fileIconThemes.peek()]).toEqual([
      ...(await manager()).fileIconThemes.peek(),
      [{ source: 'user', id: 'round' }, FLAT],
      [{ source: 'plugin', plugin: '@acme/icons', id: 'flat' }, FLAT],
    ]);
  });

  test('skips disabled plugin', async () => {
    const appearance = await manager(DEFAULT_FRONTEND_SETTINGS, [
      plugin('@acme/icons', [], false, { fileIconThemes: [{ id: 'flat', theme: FLAT }] }),
    ]);

    expect(appearance.fileIconThemes.peek()).toEqual((await manager()).fileIconThemes.peek());
  });

  test('skips unreadable themes', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const appearance = await manager(
      DEFAULT_FRONTEND_SETTINGS,
      [plugin('@acme/icons', [], true, { fileIconThemes: [{ id: 'flat', error: 'theme.json is not JSON' }] })],
      [],
      [],
      [{ id: 'round', error: 'theme.json is not JSON' }],
    );

    expect(appearance.fileIconThemes.peek()).toEqual((await manager()).fileIconThemes.peek());
  });
});

describe('fileIcons', () => {
  test('returns theme icons as images keyed in lowercase', async () => {
    expect(await fileIcons(FLAT)).toMatchObject({
      names: { dockerfile: { kind: 'image', src: 'app://flat/docker.svg' } },
      file: { kind: 'image', src: 'app://flat/file.svg' },
    });
  });

  test('picks icon for brightness', async () => {
    expect((await fileIcons(FLAT, 'light')).extensions.ts).toEqual({ kind: 'image', src: 'app://flat/ts-light.svg' });
    expect((await fileIcons(FLAT, 'dark')).extensions.ts).toEqual({ kind: 'image', src: 'app://flat/ts-dark.svg' });
  });

  test('keeps first of keys differing only in case', async () => {
    const theme = { ...FLAT, names: { Dockerfile: 'app://flat/first.svg', dockerfile: 'app://flat/second.svg' } };

    expect((await fileIcons(theme)).names).toEqual({ dockerfile: { kind: 'image', src: 'app://flat/first.svg' } });
  });

  test('prefers theme over plugins for same name and extension', async () => {
    const plugins = [icons('a', { dockerfile: 'app://plugin/docker.svg' }, { ts: 'app://plugin/ts.svg' })];

    expect(await fileIcons(FLAT, 'light', plugins)).toMatchObject({
      names: { dockerfile: { kind: 'image', src: 'app://flat/docker.svg' } },
      extensions: { ts: { kind: 'image', src: 'app://flat/ts-light.svg' } },
    });
  });

  test('adds plugin names and extensions theme lacks', async () => {
    const plugins = [
      plugin('a', [], true, {
        fileIcons: {
          icons: {
            names: { makefile: 'app://plugin/make.svg' },
            extensions: { 'test.ts': { light: 'app://plugin/light.svg', dark: 'app://plugin/dark.svg' } },
          },
        },
      }),
    ];

    expect(await fileIcons(FLAT, 'dark', plugins)).toMatchObject({
      names: { makefile: { kind: 'image', src: 'app://plugin/make.svg' } },
      extensions: {
        ts: { kind: 'image', src: 'app://flat/ts-dark.svg' },
        'test.ts': { kind: 'image', src: 'app://plugin/dark.svg' },
      },
    });
  });

  test('adds plugin icons to Elsewise without replacing its own', async () => {
    const plugins = [icons('a', {}, { ts: 'app://plugin/ts.svg', tf: 'app://plugin/tf.svg' })];

    expect(await fileIcons(undefined, 'light', plugins)).toEqual({
      ...DEFAULT_FILE_ICONS,
      extensions: { tf: { kind: 'image', src: 'app://plugin/tf.svg' }, ...DEFAULT_FILE_ICONS.extensions },
    });
  });

  test('keys plugin names and extensions in lowercase', async () => {
    const plugins = [icons('a', { Makefile: 'app://a/make.svg' }, { TF: 'app://a/tf.svg' })];

    expect(await fileIcons(FLAT, 'light', plugins)).toMatchObject({
      names: { makefile: { kind: 'image', src: 'app://a/make.svg' } },
      extensions: { tf: { kind: 'image', src: 'app://a/tf.svg' } },
    });
  });

  test('keeps first plugin for clashing name and extension', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const plugins = [
      icons('a', { Makefile: 'app://a/make.svg' }, { tf: 'app://a/tf.svg' }),
      icons('b', { makefile: 'app://b/make.svg' }, { tf: 'app://b/tf.svg' }),
    ];

    expect(await fileIcons(FLAT, 'light', plugins)).toMatchObject({
      names: { makefile: { kind: 'image', src: 'app://a/make.svg' } },
      extensions: { tf: { kind: 'image', src: 'app://a/tf.svg' } },
    });
    expect(warn.mock.calls).toEqual([
      ['Plugins a and b both have a file icon for the name "makefile". a\'s is used.'],
      ['Plugins a and b both have a file icon for the extension "tf". a\'s is used.'],
    ]);
  });

  test('ignores same key as name and extension', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await fileIcons(FLAT, 'light', [
      icons('a', { makefile: 'app://a/make.svg' }),
      icons('b', {}, { makefile: 'app://b/make.svg' }),
    ]);

    expect(warn).not.toHaveBeenCalled();
  });

  test('logs clashes of plugins that change until disposed', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('window', {});
    const clashing = (await pluginStore([icons('a', { makefile: 'a.svg' }), icons('b', { makefile: 'b.svg' })]))
      .plugins;
    const plugins = new ValueNotifier<readonly Plugin[]>(clashing.peek().slice(0, 1));
    const appearance = new AppearanceManager(
      new ValueNotifier<'light' | 'dark'>('light'),
      new ValueNotifier(DEFAULT_FRONTEND_SETTINGS),
      plugins,
      loaded([]),
      loaded([]),
      loaded([]),
    );
    expect(warn).not.toHaveBeenCalled();

    plugins.set(clashing.peek());
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      'Plugins a and b both have a file icon for the name "makefile". a\'s is used.',
    );

    appearance.dispose();
    plugins.set([]);
    plugins.set(clashing.peek());
    expect(warn).toHaveBeenCalledOnce();
  });

  test('falls back to Elsewise folder without theme folder', async () => {
    expect(await fileIcons(FLAT)).toMatchObject({
      folder: DEFAULT_FILE_ICONS.folder,
      folderOpen: DEFAULT_FILE_ICONS.folder,
    });
  });

  test('falls back to theme folder without open folder', async () => {
    const folder = { kind: 'image', src: 'app://flat/folder.svg' };

    expect(await fileIcons({ ...FLAT, folder: 'app://flat/folder.svg' })).toMatchObject({ folder, folderOpen: folder });
  });

  test('keeps name that is Object.prototype property', async () => {
    const theme = { ...FLAT, names: Object.fromEntries([['__proto__', 'app://flat/proto.svg']]) };

    expect(Object.hasOwn((await fileIcons(theme)).names, '__proto__')).toBe(true);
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

describe('userSystemIconThemes', () => {
  test('returns none without bridge', async () => {
    vi.stubGlobal('window', {});

    await expect(userSystemIconThemes(new TreeScope('test')).peekPromise()).resolves.toEqual([]);
  });

  test('logs unreadable theme', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const themes = [
      { id: 'outline', theme: OUTLINE },
      { id: 'solid', error: 'theme.json is not JSON' },
    ];
    vi.stubGlobal('window', { bridge: { settings: { userSystemIconThemes: async () => themes } } });

    await expect(userSystemIconThemes(new TreeScope('test')).peekPromise()).resolves.toEqual(themes);
    expect(error).toHaveBeenCalledExactlyOnceWith('System icon theme solid failed to load: theme.json is not JSON');
  });
});

describe('userFileIconThemes', () => {
  test('returns none without bridge', async () => {
    vi.stubGlobal('window', {});

    await expect(userFileIconThemes(new TreeScope('test')).peekPromise()).resolves.toEqual([]);
  });

  test('logs unreadable theme', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const themes = [
      { id: 'flat', theme: FLAT },
      { id: 'round', error: 'theme.json is not JSON' },
    ];
    vi.stubGlobal('window', { bridge: { settings: { userFileIconThemes: async () => themes } } });

    await expect(userFileIconThemes(new TreeScope('test')).peekPromise()).resolves.toEqual(themes);
    expect(error).toHaveBeenCalledExactlyOnceWith('File icon theme round failed to load: theme.json is not JSON');
  });

  test('logs theme warnings', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const themes = [{ id: 'flat', theme: { ...FLAT, extensions: { '.ts': 'app://flat/ts.svg' } } }];
    vi.stubGlobal('window', { bridge: { settings: { userFileIconThemes: async () => themes } } });

    await userFileIconThemes(new TreeScope('test')).peekPromise();

    expect(warn).toHaveBeenCalledExactlyOnceWith('File icon theme flat: Extension ".ts" has a leading dot.');
  });
});

describe('fileIconWarnings', () => {
  test('returns none for distinct keys', () => {
    expect(fileIconWarnings(FLAT)).toEqual([]);
  });

  test('lists keys differing only in case', () => {
    expect(
      fileIconWarnings({
        names: { Dockerfile: 'app://a/a.svg', dockerfile: 'app://a/b.svg' },
        extensions: { ts: 'app://a/a.svg', TS: 'app://a/b.svg' },
      }),
    ).toEqual([
      'Names "Dockerfile" and "dockerfile" differ only in case. "Dockerfile" is used.',
      'Extensions "ts" and "TS" differ only in case. "ts" is used.',
    ]);
  });

  test('lists extensions with leading dot', () => {
    expect(
      fileIconWarnings({ names: { '.gitignore': 'app://a/a.svg' }, extensions: { '.ts': 'app://a/b.svg' } }),
    ).toEqual(['Extension ".ts" has a leading dot.']);
  });
});
