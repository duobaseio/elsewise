import type { InstalledFrontendPlugin, LoadedFileIconTheme } from '@elsewise/bridge';
import { DEFAULT_FILE_ICONS } from '@elsewise/components/components/file-icon';
import { BundledFileIconTheme, type FileIconThemeId } from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  fileIconWarnings,
  type LoadedBundledFileIconTheme,
  mergeFileIcons,
  resolveFileIcons,
  useLoadedFileIconThemes,
  userFileIconThemesQuery,
} from '@/appearance/file-icons';
import { PluginStoreContext } from '@/plugins/plugin-store';
import { pluginStore } from '../../test/plugins';

const FLAT: LoadedFileIconTheme = {
  name: 'Flat',
  names: { Dockerfile: 'app://flat/docker.svg' },
  extensions: { ts: { light: 'app://flat/ts-light.svg', dark: 'app://flat/ts-dark.svg' } },
  file: 'app://flat/file.svg',
};

const ELSEWISE = { name: 'Elsewise', icons: DEFAULT_FILE_ICONS };

type Themes = readonly (readonly [FileIconThemeId, LoadedFileIconTheme | LoadedBundledFileIconTheme])[];

afterEach(() => {
  vi.unstubAllGlobals();
});

// Returns the plugin `@acme/icons` with `fileIconThemes`.
function plugin(fileIconThemes: InstalledFrontendPlugin['fileIconThemes'], enabled = true): InstalledFrontendPlugin {
  return {
    manifest: {
      id: '@acme/icons',
      name: 'Icons',
      version: '1.0.0',
      elsewise: '^1.0.0',
      frontend: { main: 'main.js' },
    },
    enabled,
    themes: [],
    keymaps: [],
    systemIconThemes: [],
    fileIconThemes,
    fileIcons: { icons: {} },
    url: '',
  };
}

// Returns what `useLoadedFileIconThemes` returns with `plugins` installed and the user's `themes`.
async function loaded(
  plugins: readonly InstalledFrontendPlugin[],
  user: InstalledFrontendPlugin['fileIconThemes'] = [],
): Promise<Themes> {
  // The store reads the plugins through the bridge, which Node lacks.
  vi.stubGlobal('window', {});
  const store = await pluginStore(plugins);
  const client = new QueryClient();
  client.setQueryData(userFileIconThemesQuery.queryKey, user);
  const result: { current: Themes } = { current: [] };
  renderToString(
    createElement(
      QueryClientProvider,
      { client },
      createElement(PluginStoreContext, { value: store }, createElement(Probe, { result })),
    ),
  );
  return result.current;
}

function Probe({ result }: { result: { current: Themes } }) {
  result.current = [...useLoadedFileIconThemes()];
  return null;
}

describe('userFileIconThemesQuery', () => {
  test('returns none without bridge', async () => {
    vi.stubGlobal('window', {});

    await expect(new QueryClient().query(userFileIconThemesQuery)).resolves.toEqual([]);
  });

  test('logs unreadable theme', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const themes = [
      { id: 'flat', theme: FLAT },
      { id: 'round', error: 'theme.json is not JSON' },
    ];
    vi.stubGlobal('window', { bridge: { settings: { userFileIconThemes: async () => themes } } });

    await expect(new QueryClient().query(userFileIconThemesQuery)).resolves.toEqual(themes);
    expect(error).toHaveBeenCalledExactlyOnceWith('File icon theme round failed to load: theme.json is not JSON');
  });

  test('logs theme warnings', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const themes = [{ id: 'flat', theme: { ...FLAT, extensions: { '.ts': 'app://flat/ts.svg' } } }];
    vi.stubGlobal('window', { bridge: { settings: { userFileIconThemes: async () => themes } } });

    await new QueryClient().query(userFileIconThemesQuery);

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

describe('useLoadedFileIconThemes', () => {
  test('starts with bundled themes', async () => {
    expect((await loaded([])).map(([id]) => id.id)).toEqual(BundledFileIconTheme.options);
  });

  test('appends user and plugin themes', async () => {
    expect(await loaded([plugin([{ id: 'flat', theme: FLAT }])], [{ id: 'round', theme: FLAT }])).toEqual([
      ...(await loaded([])),
      [{ source: 'user', id: 'round' }, FLAT],
      [{ source: 'plugin', plugin: '@acme/icons', id: 'flat' }, FLAT],
    ]);
  });

  test('skips disabled plugin', async () => {
    expect(await loaded([plugin([{ id: 'flat', theme: FLAT }], false)])).toEqual(await loaded([]));
  });

  test('skips unreadable themes', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(
      await loaded(
        [plugin([{ id: 'flat', error: 'theme.json is not JSON' }])],
        [{ id: 'round', error: 'theme.json is not JSON' }],
      ),
    ).toEqual(await loaded([]));
  });
});

describe('mergeFileIcons', () => {
  test('keys names and extensions in lowercase', () => {
    expect(
      mergeFileIcons([
        { id: 'a', fileIcons: { names: { Makefile: 'app://a/make.svg' }, extensions: { TF: 'app://a/tf.svg' } } },
      ]),
    ).toEqual({ names: { makefile: 'app://a/make.svg' }, extensions: { tf: 'app://a/tf.svg' }, warnings: [] });
  });

  test('keeps first plugin for clashing name and extension', () => {
    expect(
      mergeFileIcons([
        { id: 'a', fileIcons: { names: { Makefile: 'app://a/make.svg' }, extensions: { tf: 'app://a/tf.svg' } } },
        { id: 'b', fileIcons: { names: { makefile: 'app://b/make.svg' }, extensions: { tf: 'app://b/tf.svg' } } },
      ]),
    ).toEqual({
      names: { makefile: 'app://a/make.svg' },
      extensions: { tf: 'app://a/tf.svg' },
      warnings: [
        'Plugins a and b both have a file icon for the name "makefile". a\'s is used.',
        'Plugins a and b both have a file icon for the extension "tf". a\'s is used.',
      ],
    });
  });

  test('ignores same key as name and extension', () => {
    expect(
      mergeFileIcons([
        { id: 'a', fileIcons: { names: { makefile: 'app://a/make.svg' } } },
        { id: 'b', fileIcons: { extensions: { makefile: 'app://b/make.svg' } } },
      ]).warnings,
    ).toEqual([]);
  });
});

describe('resolveFileIcons', () => {
  test('returns theme icons as images keyed in lowercase', () => {
    expect(resolveFileIcons(FLAT, {}, 'light')).toMatchObject({
      names: { dockerfile: { kind: 'image', src: 'app://flat/docker.svg' } },
      file: { kind: 'image', src: 'app://flat/file.svg' },
    });
  });

  test('picks icon for brightness', () => {
    expect(resolveFileIcons(FLAT, {}, 'light').extensions.ts).toEqual({
      kind: 'image',
      src: 'app://flat/ts-light.svg',
    });
    expect(resolveFileIcons(FLAT, {}, 'dark').extensions.ts).toEqual({ kind: 'image', src: 'app://flat/ts-dark.svg' });
  });

  test('keeps first of keys differing only in case', () => {
    const theme = { ...FLAT, names: { Dockerfile: 'app://flat/first.svg', dockerfile: 'app://flat/second.svg' } };

    expect(resolveFileIcons(theme, {}, 'light').names).toEqual({
      dockerfile: { kind: 'image', src: 'app://flat/first.svg' },
    });
  });

  test('prefers theme over plugins for same name and extension', () => {
    const plugins = { names: { dockerfile: 'app://plugin/docker.svg' }, extensions: { ts: 'app://plugin/ts.svg' } };

    expect(resolveFileIcons(FLAT, plugins, 'light')).toMatchObject({
      names: { dockerfile: { kind: 'image', src: 'app://flat/docker.svg' } },
      extensions: { ts: { kind: 'image', src: 'app://flat/ts-light.svg' } },
    });
  });

  test('adds plugin names and extensions theme lacks', () => {
    const plugins = {
      names: { makefile: 'app://plugin/make.svg' },
      extensions: { 'test.ts': { light: 'app://plugin/light.svg', dark: 'app://plugin/dark.svg' } },
    };

    expect(resolveFileIcons(FLAT, plugins, 'dark')).toMatchObject({
      names: { makefile: { kind: 'image', src: 'app://plugin/make.svg' } },
      extensions: {
        ts: { kind: 'image', src: 'app://flat/ts-dark.svg' },
        'test.ts': { kind: 'image', src: 'app://plugin/dark.svg' },
      },
    });
  });

  test('adds plugin icons to Elsewise without replacing its own', () => {
    const plugins = { extensions: { ts: 'app://plugin/ts.svg', tf: 'app://plugin/tf.svg' } };

    expect(resolveFileIcons(ELSEWISE, plugins, 'light')).toEqual({
      ...DEFAULT_FILE_ICONS,
      extensions: { tf: { kind: 'image', src: 'app://plugin/tf.svg' }, ...DEFAULT_FILE_ICONS.extensions },
    });
  });

  test('falls back to Elsewise folder without theme folder', () => {
    expect(resolveFileIcons(FLAT, {}, 'light')).toMatchObject({
      folder: DEFAULT_FILE_ICONS.folder,
      folderOpen: DEFAULT_FILE_ICONS.folder,
    });
  });

  test('falls back to theme folder without open folder', () => {
    const folder = { kind: 'image', src: 'app://flat/folder.svg' };

    expect(resolveFileIcons({ ...FLAT, folder: 'app://flat/folder.svg' }, {}, 'light')).toMatchObject({
      folder,
      folderOpen: folder,
    });
  });

  test('keeps name that is Object.prototype property', () => {
    const theme = { ...FLAT, names: Object.fromEntries([['__proto__', 'app://flat/proto.svg']]) };

    expect(Object.hasOwn(resolveFileIcons(theme, {}, 'light').names, '__proto__')).toBe(true);
  });
});
