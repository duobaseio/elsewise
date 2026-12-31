import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DEFAULT_DAEMON_SETTINGS } from '@elsewise/daemon-plugin';
import type { Client } from '@elsewise/transport';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { type DataDirectory, dataDirectory } from '../directories';
import type { SettingsService } from '../gen/elsewise/daemon/settings/v1/settings_service_pb';
import type { TerminalService } from '../gen/elsewise/daemon/terminal/v1/terminal_service_pb';
import { TARGET } from '../global';
import { AgentManager } from './agent-manager';
import { DaemonManager } from './daemon-manager';
import { PluginStore } from './plugin-store';
import { SettingsManager } from './settings-manager';
import { TerminalManager } from './terminal-manager';

// A main module that records what happens to it, with `enabled` for an enable, through a module it and the test share.
function tracked(enabled = 'enable'): string {
  return `
import { events } from '../../../../../recorder.mjs';
export default ({ id }) => ({
  onEnable(scope) {
    events.push(\`${enabled} \${id}\`);
    scope.add(() => events.push(\`dispose \${id}\`));
  },
});
`;
}

function daemonManager(settingsClient = {} as Client<typeof SettingsService>): DaemonManager {
  const terminalClient = {} as Client<typeof TerminalService>;
  return new DaemonManager(
    new SettingsManager(DEFAULT_DAEMON_SETTINGS, settingsClient),
    new AgentManager(terminalClient),
    new TerminalManager(terminalClient),
    data.pluginsData,
  );
}

const CHANGED = { ...DEFAULT_DAEMON_SETTINGS, terminal: { ...DEFAULT_DAEMON_SETTINGS.terminal, scrollback: 7 } };

let data: DataDirectory;
let events: string[];
let store: PluginStore;

beforeEach(async () => {
  data = dataDirectory(await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'elsewise-plugins-'))));
  const recorder = path.join(data.root, 'recorder.mjs');
  await fs.writeFile(recorder, 'export const events = [];\n');
  ({ events } = await import(pathToFileURL(recorder).href));
  store = new PluginStore(data);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(data.root, { recursive: true, force: true, maxRetries: 10 });
});

// Installs the plugin `id` with a daemon part whose main module is `code`, or without a daemon part when `null`.
async function install(
  id: string,
  {
    code = tracked(),
    dependencies,
    elsewise = '^0.1.0',
    targets,
    version = '1.0.0',
    enabled = true,
  }: {
    code?: string | null;
    dependencies?: Record<string, string>;
    elsewise?: string;
    targets?: string[];
    version?: string;
    enabled?: boolean;
  } = {},
): Promise<void> {
  const folder = path.join(data.plugins, id);
  await fs.mkdir(folder, { recursive: true });
  const manifest = {
    id,
    name: id,
    version,
    elsewise,
    frontend: {},
    ...(code !== null && { daemon: { ...(dependencies && { dependencies }), ...(targets && { targets }) } }),
  };
  await fs.writeFile(path.join(folder, 'manifest.json'), JSON.stringify(manifest));
  if (code !== null) {
    await fs.mkdir(path.join(folder, 'daemon'));
    await fs.writeFile(path.join(folder, 'daemon', 'main.js'), code);
  }
  await flag(id, enabled);
}

// Flags the plugin `id` in `plugin/manifest.json`.
async function flag(id: string, enabled: boolean): Promise<void> {
  let entries: unknown[] = [];
  try {
    entries = JSON.parse(await fs.readFile(data.pluginsManifest, 'utf8'));
  } catch {}
  await fs.writeFile(data.pluginsManifest, JSON.stringify([...entries, { id, enabled }]));
}

function status(id: string) {
  return store.plugins.peek().find((plugin) => plugin.id === id)?.status;
}

describe('loadAll', () => {
  test('reads flags', async () => {
    await install('@test/a');
    await install('@test/b', { enabled: false });
    await install('@test/c');
    await fs.rm(data.pluginsManifest);
    await flag('@test/a', true);
    await flag('@test/b', false);

    await store.loadAll();

    expect(store.plugins.peek().map((plugin) => [plugin.id, plugin.status])).toEqual([
      ['@test/a', 'enabled'],
      ['@test/b', 'disabled'],
      ['@test/c', 'disabled'],
    ]);
  });

  test('reports folder without manifest', async () => {
    await fs.mkdir(path.join(data.plugins, '@test/a'), { recursive: true });

    await store.loadAll();

    expect(store.plugins.peek()).toMatchObject([
      { id: '@test/a', status: 'invalid', error: expect.stringContaining('does not exist') },
    ]);
  });

  test('reports malformed manifest', async () => {
    await install('@test/a');
    await fs.writeFile(path.join(data.plugins, '@test/a', 'manifest.json'), '{');

    await store.loadAll();

    expect(store.plugins.peek()).toMatchObject([
      { id: '@test/a', status: 'invalid', error: expect.stringContaining('is not JSON') },
    ]);
  });

  test('reports manifest whose id is not its folder', async () => {
    await install('@test/a');
    await fs.rename(path.join(data.plugins, '@test/a'), path.join(data.plugins, '@test/b'));

    await store.loadAll();

    expect(store.plugins.peek()).toMatchObject([
      { id: '@test/b', status: 'invalid', error: expect.stringContaining('declares the id @test/a') },
    ]);
  });

  test('ignores files beside plugins', async () => {
    await install('@test/a');
    await fs.writeFile(path.join(data.plugins, '.DS_Store'), '');

    await store.loadAll();

    expect(store.plugins.peek().map((plugin) => plugin.id)).toEqual(['@test/a']);
  });

  test('loads nothing without plugins folder', async () => {
    await store.loadAll();

    expect(store.plugins.peek()).toEqual([]);
  });

  test('rejects malformed plugin/manifest.json', async () => {
    await fs.mkdir(data.plugins, { recursive: true });
    await fs.writeFile(data.pluginsManifest, '[1]');

    await expect(store.loadAll()).rejects.toThrow();
  });
});

describe('load', () => {
  test('drops uninstalled plugin', async () => {
    await install('@test/a');
    await store.loadAll();
    await fs.rm(path.join(data.plugins, '@test/a'), { recursive: true });

    await store.load('@test/a');

    expect(store.plugins.peek()).toEqual([]);
  });

  test('rejects id that is not a plugin id', async () => {
    await expect(store.load('../a')).rejects.toThrow('not a plugin id');
  });

  test('runs reloaded code', async () => {
    await install('@test/a', { code: tracked('one') });
    await store.loadAll();
    await store.enableAll(daemonManager());
    await fs.writeFile(path.join(data.plugins, '@test/a', 'daemon', 'main.js'), tracked('two'));

    await store.disable('@test/a');
    await store.load('@test/a');
    await store.enable('@test/a', daemonManager());

    expect(events).toEqual(['one @test/a', 'dispose @test/a', 'two @test/a']);
  });
});

describe('enableAll', () => {
  test('enables dependencies first', async () => {
    await install('@test/b', { dependencies: { '@test/a': '^1.0.0' } });
    await install('@test/a');
    await store.loadAll();

    await store.enableAll(daemonManager());

    expect(events).toEqual(['enable @test/a', 'enable @test/b']);
  });

  test('skips disabled plugin', async () => {
    await install('@test/a', { enabled: false });
    await store.loadAll();

    await store.enableAll(daemonManager());

    expect(events).toEqual([]);
    expect(status('@test/a')).toBe('disabled');
  });

  test('marks plugin whose range excludes version incompatible', async () => {
    await install('@test/a', { elsewise: '^2.0.0' });
    await store.loadAll();

    await store.enableAll(daemonManager());

    expect(store.plugins.peek()).toMatchObject([
      { id: '@test/a', status: 'incompatible', unsatisfied: { elsewise: '^2.0.0' } },
    ]);
    expect(events).toEqual([]);
  });

  test('marks plugin whose targets exclude platform incompatible', async () => {
    await install('@test/a', { targets: [TARGET === 'win32-arm64' ? 'win32-x64' : 'win32-arm64'] });
    await store.loadAll();

    await store.enableAll(daemonManager());

    expect(store.plugins.peek()).toMatchObject([
      { id: '@test/a', status: 'incompatible', unsatisfied: { target: TARGET } },
    ]);
    expect(events).toEqual([]);
  });

  test('enables plugin whose targets include platform', async () => {
    await install('@test/a', { targets: [TARGET] });
    await store.loadAll();

    await store.enableAll(daemonManager());

    expect(status('@test/a')).toBe('enabled');
    expect(events).toEqual(['enable @test/a']);
  });

  test('marks plugin whose dependency is missing incompatible', async () => {
    await install('@test/b', { dependencies: { '@test/a': '^1.0.0' } });
    await store.loadAll();

    await store.enableAll(daemonManager());

    expect(store.plugins.peek()).toMatchObject([
      { id: '@test/b', status: 'incompatible', unsatisfied: { dependency: '@test/a', cause: 'missing' } },
    ]);
  });

  test('marks plugin whose dependency is wrong version incompatible', async () => {
    await install('@test/a', { version: '2.0.0' });
    await install('@test/b', { dependencies: { '@test/a': '^1.0.0' } });
    await store.loadAll();

    await store.enableAll(daemonManager());

    expect(status('@test/b')).toBe('incompatible');
    expect(events).toEqual(['enable @test/a']);
  });

  test('marks plugins in cycle incompatible', async () => {
    await install('@test/a', { dependencies: { '@test/b': '*' } });
    await install('@test/b', { dependencies: { '@test/a': '*' } });
    await store.loadAll();

    await store.enableAll(daemonManager());

    expect(store.plugins.peek()).toMatchObject([
      { id: '@test/a', status: 'incompatible', unsatisfied: { cycle: ['@test/a', '@test/b'] } },
      { id: '@test/b', status: 'incompatible', unsatisfied: { cycle: ['@test/a', '@test/b'] } },
    ]);
  });

  test('marks plugin without default function failed', async () => {
    await install('@test/a', { code: 'export const x = 1;' });
    await store.loadAll();

    await store.enableAll(daemonManager());

    expect(status('@test/a')).toBe('failed');
  });

  test('marks plugin that throws failed', async () => {
    await install('@test/a', { code: 'export default () => ({ onEnable() { throw new Error("no"); } });' });
    await store.loadAll();

    await store.enableAll(daemonManager());

    expect(status('@test/a')).toBe('failed');
  });

  test('marks plugin whose module is missing failed', async () => {
    await install('@test/a');
    await fs.rm(path.join(data.plugins, '@test/a', 'daemon', 'main.js'));
    await store.loadAll();

    await store.enableAll(daemonManager());

    expect(status('@test/a')).toBe('failed');
  });

  test('enables plugin without daemon part', async () => {
    await install('@test/a', { code: null });
    await store.loadAll();

    await store.enableAll(daemonManager());

    expect(status('@test/a')).toBe('enabled');
    expect(events).toEqual([]);
  });

  test('calls daemon settings listener while enabled', async () => {
    await install('@test/a', {
      code: `
import { events } from '../../../../../recorder.mjs';
export default () => ({
  onDaemonSettingsChange(daemon, settings) {
    events.push(\`scrollback \${settings.terminal.scrollback} \${daemon.settings.daemon.terminal.scrollback}\`);
  },
});
`,
    });
    await store.loadAll();
    const daemon = daemonManager();
    await store.enableAll(daemon);

    daemon.settings.daemon = CHANGED;
    await store.disableAll();
    daemon.settings.daemon = DEFAULT_DAEMON_SETTINGS;

    expect(events).toEqual(['scrollback 7 7']);
  });

  test('logs throwing listener', async () => {
    await install('@test/a', {
      code: `
export default () => ({
  onDaemonSettingsChange() {
    throw new Error('failed');
  },
});
`,
    });
    await store.loadAll();
    const daemon = daemonManager();
    await store.enableAll(daemon);

    daemon.settings.daemon = CHANGED;

    expect(console.error).toHaveBeenCalledExactlyOnceWith(
      'Plugin @test/a failed to handle onDaemonSettingsChange',
      expect.any(Error),
    );
  });

  test('logs rejecting listener', async () => {
    await install('@test/a', {
      code: `
export default () => ({
  async onDaemonSettingsChange() {
    await Promise.resolve();
    throw new Error('failed');
  },
});
`,
    });
    await store.loadAll();
    const daemon = daemonManager();
    await store.enableAll(daemon);

    daemon.settings.daemon = CHANGED;

    await vi.waitFor(() =>
      expect(console.error).toHaveBeenCalledExactlyOnceWith(
        'Plugin @test/a failed to handle onDaemonSettingsChange',
        expect.any(Error),
      ),
    );
  });

  test('calls plugin daemon settings listener with own updates while enabled', async () => {
    await install('@test/a', {
      code: `
import { events } from '../../../../../recorder.mjs';
export default () => ({
  onPluginDaemonSettingsChange(daemon, settings) {
    events.push(\`greeting \${settings.greeting} \${daemon.settings.daemon.terminal.scrollback}\`);
  },
});
`,
    });
    await store.loadAll();
    const updates = [
      { pluginId: '@test/b', settings: '{"greeting":"other"}' },
      { pluginId: '@test/a', settings: '{"greeting":"hi"}' },
    ];
    const client = {
      async *watchPluginSettings() {
        yield* updates;
      },
    } as unknown as Client<typeof SettingsService>;
    const daemon = daemonManager(client);
    await store.enableAll(daemon);

    await daemon.settings.watchPluginDaemon();
    await store.disableAll();
    await daemon.settings.watchPluginDaemon();

    expect(events).toEqual([`greeting hi ${DEFAULT_DAEMON_SETTINGS.terminal.scrollback}`]);
  });
});

describe('disableAll', () => {
  test('disables dependents first', async () => {
    await install('@test/a');
    await install('@test/b', { dependencies: { '@test/a': '^1.0.0' } });
    await store.loadAll();
    await store.enableAll(daemonManager());

    await store.disableAll();

    expect(events).toEqual(['enable @test/a', 'enable @test/b', 'dispose @test/b', 'dispose @test/a']);
    expect(store.plugins.peek().map((plugin) => plugin.status)).toEqual(['disabled', 'disabled']);
  });
});
