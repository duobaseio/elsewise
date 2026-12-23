import type { InstalledFrontendPlugin, LoadedSystemIconTheme } from '@elsewise/bridge';
import type { IconName } from '@elsewise/components/components/icon';
import {
  BundledSystemIconTheme,
  DEFAULT_FRONTEND_SETTINGS,
  type SystemIconTheme,
  type SystemIconThemeId,
} from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { testApplication } from '@test/application';
import { pluginStore } from '@test/plugins';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, expectTypeOf, test, vi } from 'vitest';
import { useActiveSystemIcons, useLoadedSystemIconThemes, userSystemIconThemesQuery } from '@/appearance/system-icons';
import { ApplicationManagerContext } from '@/application-context';
import { PluginStoreContext } from '@/plugins/plugin-store';

const OUTLINE: LoadedSystemIconTheme = { name: 'Outline', icons: { close: 'data:image/svg+xml,outline' } };
const SOLID: LoadedSystemIconTheme = { name: 'Solid', icons: { close: 'data:image/svg+xml,solid' } };

afterEach(() => {
  vi.unstubAllGlobals();
});

// Returns the plugin `@acme/icons` with `systemIconThemes`.
function plugin(
  systemIconThemes: InstalledFrontendPlugin['systemIconThemes'],
  enabled = true,
): InstalledFrontendPlugin {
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
    systemIconThemes,
    fileIconThemes: [],
    fileIcons: { icons: {} },
    url: '',
  };
}

// Returns what `hook` returns with `plugins` installed, the user's `themes` and the `selected` theme.
async function run<T>(
  hook: () => T,
  plugins: readonly InstalledFrontendPlugin[],
  user: InstalledFrontendPlugin['systemIconThemes'] = [],
  selected: SystemIconThemeId = DEFAULT_FRONTEND_SETTINGS.appearance.systemIconTheme,
): Promise<T | undefined> {
  // The store reads the plugins through the bridge, which Node lacks.
  vi.stubGlobal('window', {});
  const store = await pluginStore(plugins);
  const client = new QueryClient();
  client.setQueryData(userSystemIconThemesQuery.queryKey, user);
  const application = testApplication({
    client,
    plugins: store,
    frontend: {
      ...DEFAULT_FRONTEND_SETTINGS,
      appearance: { ...DEFAULT_FRONTEND_SETTINGS.appearance, systemIconTheme: selected },
    },
  });

  const result: { current?: T } = {};
  renderToString(
    createElement(
      QueryClientProvider,
      { client },
      createElement(
        PluginStoreContext,
        { value: store },
        createElement(ApplicationManagerContext, { value: application }, createElement(Probe<T>, { hook, result })),
      ),
    ),
  );
  return result.current;
}

function Probe<T>({ hook, result }: { hook: () => T; result: { current?: T } }) {
  result.current = hook();
  return null;
}

async function loaded(
  plugins: readonly InstalledFrontendPlugin[],
  user: InstalledFrontendPlugin['systemIconThemes'] = [],
): Promise<readonly (readonly [SystemIconThemeId, LoadedSystemIconTheme])[]> {
  return [...((await run(useLoadedSystemIconThemes, plugins, user)) ?? [])];
}

test('SystemIconTheme lists every IconName', () => {
  expectTypeOf<keyof SystemIconTheme['icons']>().toEqualTypeOf<IconName>();
});

describe('userSystemIconThemesQuery', () => {
  test('returns none without bridge', async () => {
    vi.stubGlobal('window', {});

    await expect(new QueryClient().query(userSystemIconThemesQuery)).resolves.toEqual([]);
  });

  test('logs unreadable theme', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const themes = [
      { id: 'outline', theme: OUTLINE },
      { id: 'solid', error: 'theme.json is not JSON' },
    ];
    vi.stubGlobal('window', { bridge: { settings: { userSystemIconThemes: async () => themes } } });

    await expect(new QueryClient().query(userSystemIconThemesQuery)).resolves.toEqual(themes);
    expect(error).toHaveBeenCalledExactlyOnceWith('System icon theme solid failed to load: theme.json is not JSON');
  });
});

describe('useLoadedSystemIconThemes', () => {
  test('starts with bundled themes', async () => {
    expect((await loaded([])).map(([id]) => id.id)).toEqual(BundledSystemIconTheme.options);
  });

  test('appends user and plugin themes', async () => {
    expect(await loaded([plugin([{ id: 'solid', theme: SOLID }])], [{ id: 'outline', theme: OUTLINE }])).toEqual([
      ...(await loaded([])),
      [{ source: 'user', id: 'outline' }, OUTLINE],
      [{ source: 'plugin', plugin: '@acme/icons', id: 'solid' }, SOLID],
    ]);
  });

  test('skips disabled plugin', async () => {
    expect(await loaded([plugin([{ id: 'solid', theme: SOLID }], false)])).toEqual(await loaded([]));
  });

  test('skips unreadable themes', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(
      await loaded(
        [plugin([{ id: 'solid', error: 'theme.json is not JSON' }])],
        [{ id: 'outline', error: 'theme.json is not JSON' }],
      ),
    ).toEqual(await loaded([]));
    expect(error).toHaveBeenCalledExactlyOnceWith(
      "Plugin @acme/icons's system icon theme solid failed to load: theme.json is not JSON",
    );
  });
});

describe('useActiveSystemIcons', () => {
  test('returns selected theme icons', async () => {
    expect(
      await run(useActiveSystemIcons, [plugin([{ id: 'solid', theme: SOLID }])], [], {
        source: 'plugin',
        plugin: '@acme/icons',
        id: 'solid',
      }),
    ).toEqual(SOLID.icons);
  });

  test('falls back to Elsewise for missing theme', async () => {
    expect(await run(useActiveSystemIcons, [], [], { source: 'user', id: 'outline' })).toEqual({});
  });
});
