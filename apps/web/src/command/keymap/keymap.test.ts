import type { InstalledFrontendPlugin } from '@elsewise/bridge';
import type { InvalidPlugin } from '@elsewise/core';
import { APPLICATION_SCOPE } from '@elsewise/core';
import {
  type ApplicationCommand,
  DEFAULT_COMMAND_GROUPS,
  DEFAULT_FRONTEND_SETTINGS,
  type FileTreeCommand,
  Keymap,
  type KeymapId,
  type Panel,
  type PanelCommand,
} from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ApplicationManagerContext } from '@/application-manager';
import elsewise from '@/command/keymap/bundled/elsewise.json';
import {
  installApplicationKeys,
  type LoadedKeymap,
  resolveKeymap,
  runFileTreeKeys,
  runPanelKeys,
  useCopyKeymap,
  useDeleteKeymap,
  useLoadedKeymaps,
  useRenameKeymap,
  userKeymapsQuery,
  useUpdateKeymap,
} from '@/command/keymap/keymap';
import { PluginStoreContext } from '@/plugins/plugin-store';
import { builtInApplication, builtInCommands } from '../../../test/commands';
import { pluginStore } from '../../../test/plugins';

const ELSEWISE: LoadedKeymap = { id: { source: 'elsewise', id: 'elsewise' }, keymap: Keymap.parse(elsewise) };

const ECLIPSE: LoadedKeymap = {
  id: { source: 'plugin', plugin: '@example/plugin', id: 'Eclipse' },
  keymap: { name: 'Eclipse', keys: {} },
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Returns the plugin `id` with `keymaps`.
function plugin(id: string, keymaps: InstalledFrontendPlugin['keymaps'], enabled = true): InstalledFrontendPlugin {
  return {
    manifest: { id, name: id, version: '1.0.0', elsewise: '^1.0.0', frontend: { main: 'main.js' } },
    enabled,
    themes: [],
    keymaps,
    systemIconThemes: [],
    fileIconThemes: [],
    fileIcons: { icons: {} },
    url: '',
  };
}

// Returns what `useLoadedKeymaps` returns with `plugins` installed and the user's `keymaps`.
async function loaded(
  plugins: readonly (InstalledFrontendPlugin | InvalidPlugin)[],
  user: InstalledFrontendPlugin['keymaps'] = [],
): Promise<ReadonlyMap<KeymapId, Keymap>> {
  // The store reads the plugins through the bridge, which Node lacks.
  vi.stubGlobal('window', {});
  const store = await pluginStore(plugins);
  const client = new QueryClient();
  client.setQueryData(userKeymapsQuery.queryKey, user);
  const result: { current?: ReadonlyMap<KeymapId, Keymap> } = {};
  renderToString(
    createElement(
      QueryClientProvider,
      { client },
      createElement(PluginStoreContext, { value: store }, createElement(Probe, { use: useLoadedKeymaps, result })),
    ),
  );
  return result.current ?? new Map();
}

// Returns the loaded keymaps' entries, leaving out Elsewise's.
async function keymaps(
  plugins: readonly (InstalledFrontendPlugin | InvalidPlugin)[],
  user: InstalledFrontendPlugin['keymaps'] = [],
): Promise<readonly (readonly [KeymapId, Keymap])[]> {
  return [...(await loaded(plugins, user))].filter(([id]) => id.source !== 'elsewise');
}

// Returns what `use` returns with `selected` selected, `plugins` installed and the user's `keymaps`, and the
// application, client and bridge it updates.
async function probe<T>(
  use: () => T,
  selected: KeymapId,
  plugins: readonly (InstalledFrontendPlugin | InvalidPlugin)[],
  user: InstalledFrontendPlugin['keymaps'] = [],
) {
  const bridge = {
    userKeymaps: vi.fn(async () => user),
    setUserKeymap: vi.fn(async () => {}),
    deleteUserKeymap: vi.fn(async () => {}),
    setFrontend: vi.fn(async () => {}),
  };
  vi.stubGlobal('window', { bridge: { settings: bridge } });
  const store = await pluginStore(plugins);
  const client = new QueryClient();
  const application = builtInApplication({ frontend: { ...DEFAULT_FRONTEND_SETTINGS, keymap: selected } });
  client.setQueryData(userKeymapsQuery.queryKey, user);
  const result: { current?: T } = {};
  renderToString(
    createElement(
      QueryClientProvider,
      { client },
      createElement(
        ApplicationManagerContext,
        { value: application },
        createElement(PluginStoreContext, { value: store }, createElement(Probe<T>, { use, result })),
      ),
    ),
  );
  return { result: result.current as T, application, client, bridge };
}

function Probe<T>({ use, result }: { use: () => T; result: { current?: T } }) {
  result.current = use();
  return null;
}

// Returns a window with application keys installed for `added`, which are added in order.
function install(...added: ApplicationCommand[]) {
  const window = new EventTarget() as Window;
  const commands = builtInCommands();
  for (const command of added) {
    commands.add(APPLICATION_SCOPE, [command]);
  }
  const dispose = installApplicationKeys(window, commands);
  return { window, dispose };
}

// Returns a cancelable keydown that presses Ctrl-k, with `init` overriding its properties.
function press(init: Partial<KeyboardEvent> = {}): KeyboardEvent {
  return Object.assign(new Event('keydown', { cancelable: true }), {
    key: 'k',
    keyCode: 75,
    ctrlKey: true,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    isComposing: false,
    ...init,
  }) as KeyboardEvent;
}

// Returns an application command `id` bound to Ctrl-k.
function command(id: string, run: () => boolean, enabled = true): ApplicationCommand {
  return {
    id,
    label: id,
    scope: 'application',
    group: DEFAULT_COMMAND_GROUPS.application.id,
    defaultKeys: ['Ctrl-k'],
    enabled: () => enabled,
    run,
  };
}

describe('resolveKeymap', () => {
  test('finds keymap by id', async () => {
    const keymaps = await loaded([plugin('@example/plugin', [{ id: 'Eclipse', keymap: ECLIPSE.keymap }])]);

    expect(resolveKeymap(keymaps, ECLIPSE.id)).toEqual(ECLIPSE);
    expect(resolveKeymap(keymaps, ELSEWISE.id)).toEqual(ELSEWISE);
  });

  test('distinguishes plugins with same keymap name', async () => {
    const other: LoadedKeymap = {
      id: { source: 'plugin', plugin: '@other/plugin', id: 'Eclipse' },
      keymap: { name: 'Eclipse', keys: { '@example/rename': ['Ctrl-k'] } },
    };
    const keymaps = await loaded([
      plugin('@example/plugin', [{ id: 'Eclipse', keymap: ECLIPSE.keymap }]),
      plugin('@other/plugin', [{ id: 'Eclipse', keymap: other.keymap }]),
    ]);

    expect(resolveKeymap(keymaps, other.id)).toEqual(other);
    expect(resolveKeymap(keymaps, ECLIPSE.id)).toEqual(ECLIPSE);
  });

  test('falls back to Elsewise', async () => {
    expect(resolveKeymap(await loaded([]), ECLIPSE.id)).toEqual(ELSEWISE);
  });
});

describe('installApplicationKeys', () => {
  test('runs matching command', () => {
    const run = vi.fn(() => true);
    const { window } = install(command('a', run));
    window.dispatchEvent(press());
    window.dispatchEvent(press({ key: 'j', keyCode: 74 }));

    expect(run).toHaveBeenCalledOnce();
  });

  test('prevents default', () => {
    const { window } = install(command('a', () => true));
    const handled = press();
    const unbound = press({ key: 'j', keyCode: 74 });
    window.dispatchEvent(handled);
    window.dispatchEvent(unbound);

    expect(handled.defaultPrevented).toBe(true);
    expect(unbound.defaultPrevented).toBe(false);
  });

  test('skips handled key', () => {
    const run = vi.fn(() => true);
    const window = new EventTarget() as Window;
    window.addEventListener('keydown', (event) => event.preventDefault());
    const commands = builtInCommands();
    commands.add(APPLICATION_SCOPE, [command('a', run)]);
    installApplicationKeys(window, commands);
    window.dispatchEvent(press());

    expect(run).not.toHaveBeenCalled();
  });

  test('skips composition', () => {
    const run = vi.fn(() => true);
    const { window } = install(command('a', run));
    window.dispatchEvent(press({ isComposing: true }));

    expect(run).not.toHaveBeenCalled();
  });

  test('falls through disabled command', () => {
    const first = vi.fn(() => true);
    const second = vi.fn(() => true);
    const { window } = install(command('first', first), command('second', second, false));
    const event = press();
    window.dispatchEvent(event);

    expect(second).not.toHaveBeenCalled();
    expect(first).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(true);
  });

  test('stops on dispose', () => {
    const run = vi.fn(() => true);
    const { window, dispose } = install(command('a', run));
    dispose();
    window.dispatchEvent(press());

    expect(run).not.toHaveBeenCalled();
  });
});

describe('runPanelKeys', () => {
  const PANEL: Panel = { id: 'file:1', type: 'file', tab: true, closable: true, relativePath: 'a.ts' };

  // Returns the commands of an application whose shown dock has the panel active, with a panel command bound to Ctrl-k
  // that runs `run`.
  function bound(run: PanelCommand['run'], enabled = true) {
    const application = builtInApplication();
    application.docks.active = { activePanel: PANEL } as never;
    application.commands.add(APPLICATION_SCOPE, [
      {
        id: 'a',
        label: 'a',
        scope: 'panel',
        group: DEFAULT_COMMAND_GROUPS.panel.id,
        defaultKeys: ['Ctrl-k'],
        enabled: () => enabled,
        run,
      },
    ]);
    return application;
  }

  test('runs bound command on active panel', () => {
    const run = vi.fn<PanelCommand['run']>(() => true);
    const event = press();

    runPanelKeys(bound(run).commands, event);

    expect(run.mock.lastCall?.[1]).toBe(PANEL);
    expect(event.defaultPrevented).toBe(true);
  });

  test('skips handled key', () => {
    const run = vi.fn<PanelCommand['run']>(() => true);
    const event = press();
    event.preventDefault();

    runPanelKeys(bound(run).commands, event);

    expect(run).not.toHaveBeenCalled();
  });

  test('leaves key of disabled command', () => {
    const run = vi.fn<PanelCommand['run']>(() => true);
    const event = press();

    runPanelKeys(bound(run, false).commands, event);

    expect(run).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  test('leaves key without shown dock', () => {
    const run = vi.fn<PanelCommand['run']>(() => true);
    const application = bound(run);
    application.docks.active = null;
    const event = press();

    runPanelKeys(application.commands, event);

    expect(run).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });
});

describe('runFileTreeKeys', () => {
  const SELECTION = {
    workspace: {
      id: { daemon: 'local', project: 'p', workspace: 'w' },
      name: 'w',
      state: 'ok' as const,
      main: false,
      absolutePath: '/p/w',
    },
    entries: [{ relativePath: 'src/' }],
  };

  // Returns commands with a file tree command bound to Ctrl-k that runs `run`.
  function bound(run: FileTreeCommand['run']) {
    const commands = builtInCommands();
    commands.add(APPLICATION_SCOPE, [
      {
        id: 'a',
        label: 'a',
        scope: 'fileTree',
        group: DEFAULT_COMMAND_GROUPS.fileTree.id,
        defaultKeys: ['Ctrl-k'],
        run,
      },
    ]);
    return commands;
  }

  test('runs bound command on selection', () => {
    const run = vi.fn<FileTreeCommand['run']>(() => true);
    const event = press();

    runFileTreeKeys(bound(run), SELECTION, event);
    runFileTreeKeys(bound(run), SELECTION, press({ key: 'j', keyCode: 74 }));

    expect(run).toHaveBeenCalledOnce();
    expect(run.mock.lastCall?.[1]).toBe(SELECTION);
    expect(event.defaultPrevented).toBe(true);
  });

  test('skips handled key', () => {
    const run = vi.fn<FileTreeCommand['run']>(() => true);
    const event = press();
    event.preventDefault();

    runFileTreeKeys(bound(run), SELECTION, event);

    expect(run).not.toHaveBeenCalled();
  });

  test('skips empty selection', () => {
    const run = vi.fn<FileTreeCommand['run']>(() => true);

    runFileTreeKeys(bound(run), { ...SELECTION, entries: [] }, press());

    expect(run).not.toHaveBeenCalled();
  });

  test('skips key typed into input', () => {
    const run = vi.fn<FileTreeCommand['run']>(() => true);

    runFileTreeKeys(
      bound(run),
      SELECTION,
      press({ composedPath: () => [Object.assign(new EventTarget(), { tagName: 'INPUT' })] }),
    );

    expect(run).not.toHaveBeenCalled();
  });
});

describe('userKeymapsQuery', () => {
  test('returns none without bridge', async () => {
    vi.stubGlobal('window', {});

    await expect(new QueryClient().query(userKeymapsQuery)).resolves.toEqual([]);
  });

  test('logs unreadable keymap', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const keymaps = [
      { id: 'mine', keymap: ECLIPSE.keymap },
      { id: 'theirs', error: 'theirs.json is not JSON' },
    ];
    vi.stubGlobal('window', { bridge: { settings: { userKeymaps: async () => keymaps } } });

    await expect(new QueryClient().query(userKeymapsQuery)).resolves.toEqual(keymaps);
    expect(error).toHaveBeenCalledExactlyOnceWith('Keymap theirs failed to load: theirs.json is not JSON');
  });
});

describe('useLoadedKeymaps', () => {
  test('appends user and plugin keymaps', async () => {
    expect(
      await keymaps(
        [plugin('@example/plugin', [{ id: 'Eclipse', keymap: ECLIPSE.keymap }])],
        [{ id: 'mine', keymap: ECLIPSE.keymap }],
      ),
    ).toEqual([
      [{ source: 'user', id: 'mine' }, ECLIPSE.keymap],
      [ECLIPSE.id, ECLIPSE.keymap],
    ]);
  });

  test('skips disabled plugin', async () => {
    expect(await keymaps([plugin('@example/plugin', [{ id: 'Eclipse', keymap: ECLIPSE.keymap }], false)])).toEqual([]);
  });

  test('skips invalid plugin', async () => {
    expect(await keymaps([{ id: '@example/plugin', enabled: true, error: 'manifest.json does not exist' }])).toEqual(
      [],
    );
  });

  test('skips unreadable keymaps', async () => {
    expect(
      await keymaps(
        [plugin('@example/plugin', [{ id: 'Eclipse', error: 'Eclipse.json is not JSON' }])],
        [{ id: 'mine', error: 'mine.json is not JSON' }],
      ),
    ).toEqual([]);
  });
});

describe('useUpdateKeymap', () => {
  const KEYS = { '@example/rename': ['Ctrl-k'] };

  test('saves into user keymap', async () => {
    const unreadable = { id: 'theirs', error: 'theirs.json is not JSON' };
    const {
      result: { update },
      application,
      client,
      bridge,
    } = await probe(
      useUpdateKeymap,
      { source: 'user', id: 'mine' },
      [],
      [{ id: 'mine', keymap: ECLIPSE.keymap }, unreadable],
    );
    update((keys) => ({ ...keys, ...KEYS }));

    const keymap = { name: 'Eclipse', keys: KEYS };
    expect(client.getQueryData(userKeymapsQuery.queryKey)).toEqual([{ id: 'mine', keymap }, unreadable]);
    await vi.waitFor(() => expect(bridge.setUserKeymap).toHaveBeenCalledExactlyOnceWith('mine', keymap));
    expect(application.settings.frontend.peek().keymap).toEqual({ source: 'user', id: 'mine' });
    expect(bridge.setFrontend).not.toHaveBeenCalled();
  });

  test('copies then selects', async () => {
    const {
      result: { update },
      application,
      client,
      bridge,
    } = await probe(useUpdateKeymap, ECLIPSE.id, [
      plugin('@example/plugin', [{ id: 'Eclipse', keymap: ECLIPSE.keymap }]),
    ]);
    update((keys) => ({ ...keys, ...KEYS }));

    const keymap = { name: 'Eclipse copy', keys: KEYS };
    expect(client.getQueryData(userKeymapsQuery.queryKey)).toEqual([{ id: 'eclipse-copy', keymap }]);
    expect(application.settings.frontend.peek().keymap).toEqual({ source: 'user', id: 'eclipse-copy' });
    await vi.waitFor(() => expect(bridge.setUserKeymap).toHaveBeenCalledExactlyOnceWith('eclipse-copy', keymap));
  });

  test('keeps edit over refetch in flight', async () => {
    const mine = { id: 'mine', keymap: ECLIPSE.keymap };
    const {
      result: { update },
      client,
      bridge,
    } = await probe(useUpdateKeymap, { source: 'user', id: 'mine' }, [], [mine]);
    let load = () => {};
    bridge.userKeymaps.mockReturnValueOnce(new Promise((resolve) => (load = () => resolve([mine]))));
    const refetch = client.refetchQueries(userKeymapsQuery);

    update((keys) => ({ ...keys, ...KEYS }));
    load();
    await refetch;

    expect(client.getQueryData(userKeymapsQuery.queryKey)).toEqual([
      { id: 'mine', keymap: { name: 'Eclipse', keys: KEYS } },
    ]);
  });

  test('undoes last edit', async () => {
    const {
      result: { update, undo },
      bridge,
    } = await probe(useUpdateKeymap, { source: 'user', id: 'mine' }, [], [{ id: 'mine', keymap: ECLIPSE.keymap }]);
    update((keys) => ({ ...keys, ...KEYS }));
    undo();

    await vi.waitFor(() => expect(bridge.setUserKeymap).toHaveBeenCalledTimes(2));
    expect(bridge.setUserKeymap).toHaveBeenNthCalledWith(2, 'mine', ECLIPSE.keymap);
  });

  test('redoes undone edit', async () => {
    const {
      result: { update, undo, redo },
      bridge,
    } = await probe(useUpdateKeymap, { source: 'user', id: 'mine' }, [], [{ id: 'mine', keymap: ECLIPSE.keymap }]);
    update((keys) => ({ ...keys, ...KEYS }));
    undo();
    redo();

    await vi.waitFor(() => expect(bridge.setUserKeymap).toHaveBeenCalledTimes(3));
    expect(bridge.setUserKeymap).toHaveBeenNthCalledWith(3, 'mine', { name: 'Eclipse', keys: KEYS });
  });

  test('drops redo after new edit', async () => {
    const other = { '@example/find': ['Ctrl-f'] };
    const {
      result: { update, undo, redo },
      client,
    } = await probe(useUpdateKeymap, { source: 'user', id: 'mine' }, [], [{ id: 'mine', keymap: ECLIPSE.keymap }]);
    update((keys) => ({ ...keys, ...KEYS }));
    undo();
    update((keys) => ({ ...keys, ...other }));
    redo();

    expect(client.getQueryData(userKeymapsQuery.queryKey)).toEqual([
      { id: 'mine', keymap: { name: 'Eclipse', keys: other } },
    ]);
  });

  test('clears history on keymap change', async () => {
    const {
      result: { update, undo },
      application,
      client,
      bridge,
    } = await probe(
      useUpdateKeymap,
      { source: 'user', id: 'mine' },
      [],
      [
        { id: 'mine', keymap: ECLIPSE.keymap },
        { id: 'other', keymap: ECLIPSE.keymap },
      ],
    );
    update((keys) => ({ ...keys, ...KEYS }));
    application.settings.updateFrontend(() => ({
      ...DEFAULT_FRONTEND_SETTINGS,
      keymap: { source: 'user', id: 'other' },
    }));
    undo();

    expect(client.getQueryData(userKeymapsQuery.queryKey)).toEqual([
      { id: 'mine', keymap: { name: 'Eclipse', keys: KEYS } },
      { id: 'other', keymap: ECLIPSE.keymap },
    ]);
    await vi.waitFor(() => expect(bridge.setUserKeymap).toHaveBeenCalledOnce());
  });

  test('undoes into copy after copy on change', async () => {
    const {
      result: { update, undo },
      client,
      bridge,
    } = await probe(useUpdateKeymap, ECLIPSE.id, [
      plugin('@example/plugin', [{ id: 'Eclipse', keymap: ECLIPSE.keymap }]),
    ]);
    update((keys) => ({ ...keys, ...KEYS }));
    undo();

    const keymap = { name: 'Eclipse copy', keys: {} };
    expect(client.getQueryData(userKeymapsQuery.queryKey)).toEqual([{ id: 'eclipse-copy', keymap }]);
    await vi.waitFor(() => expect(bridge.setUserKeymap).toHaveBeenCalledTimes(2));
    expect(bridge.setUserKeymap).toHaveBeenNthCalledWith(2, 'eclipse-copy', keymap);
  });
});

describe('useCopyKeymap', () => {
  test('copies bundled keymap and selects copy', async () => {
    const { result: copy, application, client, bridge } = await probe(useCopyKeymap, ELSEWISE.id, []);

    expect(copy(ELSEWISE.keymap)).toBe('elsewise-copy');
    const keymap = { name: 'Elsewise copy', keys: ELSEWISE.keymap.keys };
    expect(client.getQueryData(userKeymapsQuery.queryKey)).toEqual([{ id: 'elsewise-copy', keymap }]);
    expect(application.settings.frontend.peek().keymap).toEqual({
      source: 'user',
      id: 'elsewise-copy',
    });
    await vi.waitFor(() => expect(bridge.setUserKeymap).toHaveBeenCalledExactlyOnceWith('elsewise-copy', keymap));
    await vi.waitFor(() =>
      expect(bridge.setFrontend).toHaveBeenCalledExactlyOnceWith({
        ...DEFAULT_FRONTEND_SETTINGS,
        keymap: { source: 'user', id: 'elsewise-copy' },
      }),
    );
  });

  test('copies plugin keymap', async () => {
    const {
      result: copy,
      application,
      client,
      bridge,
    } = await probe(useCopyKeymap, ECLIPSE.id, [
      plugin('@example/plugin', [{ id: 'Eclipse', keymap: ECLIPSE.keymap }]),
    ]);

    expect(copy(ECLIPSE.keymap)).toBe('eclipse-copy');
    const keymap = { name: 'Eclipse copy', keys: {} };
    expect(client.getQueryData(userKeymapsQuery.queryKey)).toEqual([{ id: 'eclipse-copy', keymap }]);
    expect(application.settings.frontend.peek().keymap).toEqual({ source: 'user', id: 'eclipse-copy' });
    await vi.waitFor(() => expect(bridge.setUserKeymap).toHaveBeenCalledExactlyOnceWith('eclipse-copy', keymap));
  });

  test('numbers taken copy', async () => {
    const taken = { id: 'elsewise-copy', error: 'elsewise-copy.json is not JSON' };
    const { result: copy, application, client, bridge } = await probe(useCopyKeymap, ELSEWISE.id, [], [taken]);

    expect(copy(ELSEWISE.keymap)).toBe('elsewise-copy-1');
    const keymap = { name: 'Elsewise copy (1)', keys: ELSEWISE.keymap.keys };
    expect(client.getQueryData(userKeymapsQuery.queryKey)).toEqual([taken, { id: 'elsewise-copy-1', keymap }]);
    expect(application.settings.frontend.peek().keymap).toEqual({
      source: 'user',
      id: 'elsewise-copy-1',
    });
    await vi.waitFor(() => expect(bridge.setUserKeymap).toHaveBeenCalledExactlyOnceWith('elsewise-copy-1', keymap));
  });

  test('starts id with letter or digit', async () => {
    const { result: copy } = await probe(useCopyKeymap, ELSEWISE.id, []);

    expect(copy({ ...ELSEWISE.keymap, name: '._Vim' })).toBe('vim-copy');
    expect(copy({ ...ELSEWISE.keymap, name: '日本語' })).toBe('copy');
  });
});

describe('useRenameKeymap', () => {
  test('renames user keymap in place', async () => {
    const other = { id: 'other', keymap: ECLIPSE.keymap };
    const {
      result: rename,
      client,
      bridge,
    } = await probe(
      useRenameKeymap,
      { source: 'user', id: 'mine' },
      [],
      [{ id: 'mine', keymap: ECLIPSE.keymap }, other],
    );
    rename('mine', 'Renamed');

    const renamed = { id: 'mine', keymap: { name: 'Renamed', keys: ECLIPSE.keymap.keys } };
    expect(client.getQueryData(userKeymapsQuery.queryKey)).toEqual([renamed, other]);
    await vi.waitFor(() => expect(bridge.setUserKeymap).toHaveBeenCalledExactlyOnceWith('mine', renamed.keymap));
  });

  test('ignores unknown keymap', async () => {
    const { result: rename, client, bridge } = await probe(useRenameKeymap, ELSEWISE.id, []);
    rename('mine', 'Renamed');

    expect(client.getQueryData(userKeymapsQuery.queryKey)).toEqual([]);
    expect(bridge.setUserKeymap).not.toHaveBeenCalled();
  });
});

describe('useDeleteKeymap', () => {
  test('deletes and selects Elsewise', async () => {
    const other = { id: 'other', keymap: ECLIPSE.keymap };
    const {
      result: remove,
      application,
      client,
      bridge,
    } = await probe(
      useDeleteKeymap,
      { source: 'user', id: 'mine' },
      [],
      [{ id: 'mine', keymap: ECLIPSE.keymap }, other],
    );
    remove('mine');

    expect(client.getQueryData(userKeymapsQuery.queryKey)).toEqual([other]);
    expect(application.settings.frontend.peek().keymap).toEqual(DEFAULT_FRONTEND_SETTINGS.keymap);
    await vi.waitFor(() => expect(bridge.deleteUserKeymap).toHaveBeenCalledExactlyOnceWith('mine'));
    await vi.waitFor(() => expect(bridge.setFrontend).toHaveBeenCalledExactlyOnceWith(DEFAULT_FRONTEND_SETTINGS));
  });
});
