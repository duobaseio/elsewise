import { create } from '@bufbuild/protobuf';
import type { InstalledFrontendPlugin } from '@elsewise/bridge';
import { APPLICATION_SCOPE } from '@elsewise/core';
import {
  DEFAULT_COMMAND_GROUPS,
  DEFAULT_DAEMON_SETTINGS,
  DEFAULT_FRONTEND_SETTINGS,
  type WorkspaceId,
} from '@elsewise/frontend-plugin';
import { effect, ValueNotifier } from '@elsewise/otherwise';
import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { AppearanceManager } from '@/appearance/appearance-manager';
import type { DaemonManager } from '@/daemon/daemon-manager';
import { DaemonsManager, daemonQuery } from '@/daemon/daemons-manager';
import { DiffManager } from '@/diff/diff-manager';
import { EditorManager } from '@/editor/editor-manager';
import {
  CreateTerminalResponseSchema,
  DeleteTerminalsResponseSchema,
  GetTerminalsResponseSchema,
} from '@/gen/elsewise/daemon/terminal/v1/terminal_service_pb';
import { PluginStore } from '@/plugins/plugin-store';
import { SettingsManager } from '@/settings/settings-manager';
import { TerminalManager } from '@/terminal/terminal-manager';
import { loaded } from '../../test/appearance';
import { builtInApplication } from '../../test/commands';

const SINGAPORE: WorkspaceId = { daemon: 'local', project: 'elsewise', workspace: 'singapore' };
const TOKYO = { ...SINGAPORE, session: 'tokyo-1' };

// Returns a store over its own application, and a way to install and enable a plugin in it. Its daemon has tokyo-1 in
// Singapore.
function setUp() {
  const brightness = new ValueNotifier<'light' | 'dark'>('dark');
  const appearance = new AppearanceManager(
    brightness,
    new ValueNotifier(DEFAULT_FRONTEND_SETTINGS),
    new ValueNotifier([]),
    loaded([]),
    loaded([]),
    loaded([]),
  );
  const editor = new EditorManager(new DiffManager());
  const terminal = { workspaceId: 'singapore', id: 'tokyo-1', name: 'Terminal' };
  const client = new QueryClient();
  const daemons = new DaemonsManager(client);
  const settings = new SettingsManager(daemons);
  const daemonListeners = new Set<() => void>();
  client.setQueryData(daemonQuery('local').queryKey, {
    settings: DEFAULT_DAEMON_SETTINGS,
    onSettingsChange: (listener: () => void) => {
      daemonListeners.add(listener);
      return () => daemonListeners.delete(listener);
    },
    terminals: {
      createTerminal: async () => create(CreateTerminalResponseSchema, { terminal }),
      getTerminals: async () => create(GetTerminalsResponseSchema, { terminals: [terminal] }),
      deleteTerminals: async () => create(DeleteTerminalsResponseSchema),
    },
  } as unknown as DaemonManager);
  const terminals = new TerminalManager(client, daemons);
  const application = builtInApplication({ appearance, settings, editor, daemons, terminals });
  const store = new PluginStore();
  // Installs the plugin `id` with its main module at `url`, enables it, and returns its status.
  async function enable(id: string, url: string | undefined) {
    vi.stubGlobal('window', { bridge: { plugins: { get: async () => installed(id, url) } } });
    await store.load(id);
    await store.enable(id, application);
    return store.plugins.peek().find((plugin) => plugin.id === id)?.status;
  }
  return { brightness, editor, settings, daemonListeners, terminals, commands: application.commands, store, enable };
}

// Returns the enabled plugin `id` whose main module is at `url`, or whose frontend part has none when `undefined`.
function installed(id: string, url: string | undefined): InstalledFrontendPlugin {
  return {
    manifest: {
      id,
      name: id,
      version: '1.0.0',
      elsewise: '^1.0.0',
      frontend: url === undefined ? {} : { main: 'main.js' },
    },
    enabled: true,
    themes: [],
    keymaps: [],
    systemIconThemes: [],
    fileIconThemes: [],
    fileIcons: { icons: {} },
    ...(url !== undefined && { url }),
  };
}

// What the plugins below did, in order. They reach it as the global `events`.
let events: string[];
let error: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  events = [];
  vi.stubGlobal('events', events);
  error = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// Returns the url of a plugin whose main module is `source`.
function plugin(source: string): string {
  return `data:text/javascript,${encodeURIComponent(source)}`;
}

// A plugin that records each terminal that opens, and when the terminal's scope is disposed.
const TERMINAL = plugin(`
  export default function () {
    return {
      onTerminalOpen(scope, app, view) {
        events.push('open ' + scope.id);
        scope.add(() => events.push('dispose'));
      },
    };
  }
`);

describe('enable', () => {
  test('adds context menu until disabled', async () => {
    const { editor, store, enable } = setUp();
    await enable(
      'a',
      plugin(`
        export default function () {
          return {
            onEnable(scope, app) {
              app.editor.addContextMenu(scope, [{ id: 'a.group', order: 0, items: [] }]);
            },
          };
        }
      `),
    );

    expect(editor.contextMenu.peek()).toContainEqual({ id: 'a.group', order: 0, items: [] });

    await store.disable('a');

    expect(editor.contextMenu.peek()).not.toContainEqual({ id: 'a.group', order: 0, items: [] });
  });

  test('adds commands', async () => {
    const { commands, enable } = setUp();
    await enable(
      'a',
      plugin(`
        export default function () {
          return {
            onEnable(scope, app) {
              app.commands.add(scope, [{ id: 'a.rename', label: 'Rename', scope: 'application', group: '@elsewise/application', run() {} }]);
            },
          };
        }
      `),
    );

    expect(commands.commands.get('a.rename')?.label).toBe('Rename');
  });

  test('runs commands with application', async () => {
    await setUp().enable(
      'a',
      plugin(`
        export default function () {
          return {
            onEnable(scope, app) {
              app.commands.add(scope, [
                {
                  id: 'a.run',
                  label: 'Run',
                  scope: 'application',
                  group: '@elsewise/application',
                  run: (received) => events.push(received === app ? 'run with application' : 'run'),
                },
              ]);
              app.commands.run('a.run');
            },
          };
        }
      `),
    );

    expect(events).toEqual(['run with application']);
  });

  test('runs effect watching brightness until disabled', async () => {
    vi.stubGlobal('effect', effect);
    const { brightness, store, enable } = setUp();
    await enable(
      'a',
      plugin(`
        export default function () {
          return {
            onEnable(scope, app) {
              effect(scope, ({ watch }) => void events.push('brightness ' + watch(app.appearance.brightness)));
            },
          };
        }
      `),
    );
    brightness.set('light');
    await store.disable('a');
    brightness.set('dark');

    expect(events).toEqual(['brightness dark', 'brightness light']);
  });

  test('stops listeners before disposing scope', async () => {
    const gate = Promise.withResolvers<void>();
    vi.stubGlobal('gate', gate.promise);
    const { settings, terminals, store, enable } = setUp();
    await enable(
      'a',
      plugin(`
        export default function () {
          return {
            onFrontendSettingsChange: () => events.push('settings'),
            onTerminalOpen(scope) {
              scope.add(async () => {
                events.push('dispose started');
                await gate;
              });
            },
          };
        }
      `),
    );
    await terminals.store.add(SINGAPORE);
    await terminals.open(TOKYO);

    const disabled = store.disable('a');
    await vi.waitFor(() => expect(events).toContain('dispose started'));
    settings.setFrontend({ ...DEFAULT_FRONTEND_SETTINGS, keymap: { source: 'user', id: 'mine' } });
    gate.resolve();
    await disabled;

    expect(events).toEqual(['dispose started']);
  });

  test('calls keymap listener while enabled', async () => {
    const { commands, store, enable } = setUp();
    await enable(
      'a',
      plugin(`
        export default function () {
          return { onKeymapChange: (app, keymap) => events.push('keymap ' + keymap.commands.size + (app.commands.keymap === keymap ? ' with application' : '')) };
        }
      `),
    );
    commands.add(APPLICATION_SCOPE, [
      {
        id: 'a.run',
        label: 'Run',
        scope: 'application',
        group: DEFAULT_COMMAND_GROUPS.application.id,
        run: () => true,
      },
    ]);
    await store.disable('a');
    commands.add(APPLICATION_SCOPE, [
      {
        id: 'a.other',
        label: 'Other',
        scope: 'application',
        group: DEFAULT_COMMAND_GROUPS.application.id,
        run: () => true,
      },
    ]);

    expect(events).toEqual([`keymap ${commands.keymap.commands.size - 1} with application`]);
  });

  test('calls frontend settings listener while enabled', async () => {
    const { settings, store, enable } = setUp();
    await enable(
      'a',
      plugin(`
        export default function () {
          return { onFrontendSettingsChange: (app, settings) => events.push('keymap ' + settings.keymap.id + (app.settings ? ' with application' : '')) };
        }
      `),
    );
    settings.setFrontend({ ...DEFAULT_FRONTEND_SETTINGS, keymap: { source: 'user', id: 'mine' } });
    await store.disable('a');
    settings.setFrontend(DEFAULT_FRONTEND_SETTINGS);

    expect(events).toEqual(['keymap mine with application']);
  });

  test('calls daemon settings listener while enabled', async () => {
    const { daemonListeners, store, enable } = setUp();
    await enable(
      'a',
      plugin(`
        export default function () {
          return { onDaemonSettingsChange: (app, id, settings) => events.push(id + ' scrollback ' + settings.terminal.scrollback + (app.settings ? ' with application' : '')) };
        }
      `),
    );
    await vi.waitFor(() => expect(daemonListeners.size).toBe(1));
    for (const listener of daemonListeners) {
      listener();
    }
    await store.disable('a');

    expect(daemonListeners.size).toBe(0);
    expect(events).toEqual([`local scrollback ${DEFAULT_DAEMON_SETTINGS.terminal.scrollback} with application`]);
  });

  test('calls plugin frontend settings listener with own settings while enabled', async () => {
    const { settings, store, enable } = setUp();
    await enable(
      'a',
      plugin(`
        export default function () {
          return { onPluginFrontendSettingsChange: (app, settings) => events.push('greeting ' + settings.greeting + (app.settings ? ' with application' : '')) };
        }
      `),
    );

    await settings.setPluginFrontend('b', { greeting: 'other' });
    await settings.setPluginFrontend('a', { greeting: 'hi' });
    await store.disable('a');
    await settings.setPluginFrontend('a', { greeting: 'bye' });

    expect(events).toEqual(['greeting hi with application']);
  });

  test('disposes terminal scope on close', async () => {
    const { terminals, enable } = setUp();
    await enable('a', TERMINAL);
    await terminals.store.add(SINGAPORE);
    await terminals.open(TOKYO);

    await terminals.delete(TOKYO);

    await vi.waitFor(() => expect(events).toEqual(['open a', 'dispose']));
  });

  test('disposes terminal scope after onTerminalClose', async () => {
    const { terminals, enable } = setUp();
    await enable(
      'a',
      plugin(`
        export default function () {
          let terminal;
          return {
            onTerminalOpen(scope) {
              terminal = scope;
            },
            onTerminalClose() {
              events.push('disposed ' + terminal.disposed);
            },
          };
        }
      `),
    );
    await terminals.store.add(SINGAPORE);
    await terminals.open(TOKYO);

    await terminals.delete(TOKYO);

    expect(events).toEqual(['disposed false']);
  });

  test('disposes terminal scope of open terminal when disabled', async () => {
    const { terminals, store, enable } = setUp();
    await enable('a', TERMINAL);
    await terminals.store.add(SINGAPORE);
    await terminals.open(TOKYO);

    await store.disable('a');

    expect(events).toEqual(['open a', 'dispose']);
  });

  test('logs throwing listener', async () => {
    const { settings, enable } = setUp();
    await enable(
      'a',
      plugin(`
        export default function () {
          return { onFrontendSettingsChange() { throw new Error('failed'); } };
        }
      `),
    );
    settings.setFrontend({ ...DEFAULT_FRONTEND_SETTINGS, keymap: { source: 'user', id: 'mine' } });

    expect(error).toHaveBeenCalledOnce();
    expect(error.mock.calls[0]?.[0]).toContain('Plugin a');
  });

  test('logs rejecting listener', async () => {
    const { settings, enable } = setUp();
    await enable(
      'a',
      plugin(`
        export default function () {
          return {
            async onFrontendSettingsChange() {
              await Promise.resolve();
              throw new Error('failed');
            },
          };
        }
      `),
    );
    settings.setFrontend({ ...DEFAULT_FRONTEND_SETTINGS, keymap: { source: 'user', id: 'mine' } });

    await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());
    expect(error.mock.calls[0]?.[0]).toContain('Plugin a');
  });
});

describe('loadAll', () => {
  test('reads none without bridge', async () => {
    vi.stubGlobal('window', {});
    const store = new PluginStore();
    await store.loadAll();

    expect(store.plugins.peek()).toEqual([]);
  });

  test('logs unreadable themes, keymaps, icon themes and file icons of enabled plugins', async () => {
    const plugins: InstalledFrontendPlugin[] = [
      {
        ...installed('@example/plugin', ''),
        themes: [{ id: 'dusk', error: 'dusk.json is not JSON' }],
        keymaps: [{ id: 'emacs', error: 'emacs.json is malformed' }],
        systemIconThemes: [{ id: 'solid', error: 'theme.json is not JSON' }],
        fileIconThemes: [{ id: 'flat', error: 'theme.json is not JSON' }],
        fileIcons: { error: 'icons.json is not JSON' },
      },
      { ...installed('@other/plugin', ''), enabled: false, themes: [{ id: 'dawn', error: 'dawn.json is not JSON' }] },
    ];
    vi.stubGlobal('window', { bridge: { plugins: { list: async () => plugins } } });
    const store = new PluginStore();
    await store.loadAll();

    expect(error.mock.calls).toEqual([
      ["Plugin @example/plugin's theme dusk failed to load: dusk.json is not JSON"],
      ["Plugin @example/plugin's keymap emacs failed to load: emacs.json is malformed"],
      ["Plugin @example/plugin's system icon theme solid failed to load: theme.json is not JSON"],
      ["Plugin @example/plugin's file icon theme flat failed to load: theme.json is not JSON"],
      ["Plugin @example/plugin's file icons failed to load: icons.json is not JSON"],
    ]);
  });

  test('logs file icon keys differing only in case and extensions with leading dot', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const plugins: InstalledFrontendPlugin[] = [
      {
        ...installed('@example/plugin', ''),
        fileIconThemes: [
          {
            id: 'flat',
            theme: { name: 'Flat', file: 'app://elsewise/file.svg', extensions: { '.ts': 'app://e/ts.svg' } },
          },
        ],
        fileIcons: { icons: { names: { Dockerfile: 'app://e/a.svg', dockerfile: 'app://e/b.svg' } } },
      },
    ];
    vi.stubGlobal('window', { bridge: { plugins: { list: async () => plugins } } });
    const store = new PluginStore();
    await store.loadAll();

    expect(warn.mock.calls).toEqual([
      ['Plugin @example/plugin\'s file icon theme flat: Extension ".ts" has a leading dot.'],
      [
        'Plugin @example/plugin\'s file icons: Names "Dockerfile" and "dockerfile" differ only in case. "Dockerfile" is used.',
      ],
    ]);
  });

  test('offers readable themes, keymaps, icon themes and file icons of enabled plugins only', async () => {
    const dusk = { name: 'Dusk', dark: { interface: {}, editor: {}, terminal: {} } };
    const outline = { name: 'Outline', icons: {} };
    const flat = { name: 'Flat', file: 'app://elsewise/file.svg' };
    const fileIcons = { names: { dockerfile: 'app://elsewise/docker.svg' } };
    const plugins: InstalledFrontendPlugin[] = [
      {
        ...installed('a', ''),
        themes: [
          { id: 'dusk', theme: dusk },
          { id: 'dawn', error: 'dawn.json is not JSON' },
        ],
        systemIconThemes: [
          { id: 'outline', theme: outline },
          { id: 'solid', error: 'theme.json is not JSON' },
        ],
        fileIconThemes: [
          { id: 'flat', theme: flat },
          { id: 'round', error: 'theme.json is not JSON' },
        ],
        fileIcons: { icons: fileIcons },
      },
      { ...installed('b', ''), enabled: false, themes: [{ id: 'dusk', theme: dusk }] },
    ];
    vi.stubGlobal('window', { bridge: { plugins: { list: async () => plugins } } });
    const store = new PluginStore();
    await store.loadAll();

    expect(store.plugins.peek()).toEqual([
      {
        id: 'a',
        status: 'enabled',
        manifest: plugins[0]?.manifest,
        themes: [{ id: 'dusk', theme: dusk }],
        keymaps: [],
        systemIconThemes: [{ id: 'outline', theme: outline }],
        fileIconThemes: [{ id: 'flat', theme: flat }],
        fileIcons,
      },
      { id: 'b', status: 'disabled', manifest: plugins[1]?.manifest },
    ]);
  });
});
