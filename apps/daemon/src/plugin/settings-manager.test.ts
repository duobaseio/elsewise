import { create } from '@bufbuild/protobuf';
import { DEFAULT_DAEMON_SETTINGS } from '@elsewise/daemon-plugin';
import type { Client } from '@elsewise/transport';
import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  GetPluginProjectSettingsResponseSchema,
  GetPluginSettingsResponseSchema,
  GetProjectSettingsResponseSchema,
  type SettingsService,
  UpdatePluginProjectSettingsResponseSchema,
  UpdatePluginSettingsResponseSchema,
  WatchPluginSettingsResponseSchema,
} from '../gen/elsewise/daemon/settings/v1/settings_service_pb';
import { SettingsManager } from './settings-manager';

const CHANGED = { ...DEFAULT_DAEMON_SETTINGS, terminal: { ...DEFAULT_DAEMON_SETTINGS.terminal, scrollback: 7 } };

function client(stored = '', updates: [string, string][] = []) {
  return {
    async *watchPluginSettings() {
      for (const [pluginId, settings] of updates) {
        yield create(WatchPluginSettingsResponseSchema, { pluginId, settings });
      }
    },
    getPluginSettings: vi.fn(async () => create(GetPluginSettingsResponseSchema, { settings: stored })),
    updatePluginSettings: vi.fn(async () => create(UpdatePluginSettingsResponseSchema)),
    getPluginProjectSettings: vi.fn(async () => create(GetPluginProjectSettingsResponseSchema, { settings: stored })),
    updatePluginProjectSettings: vi.fn(async () => create(UpdatePluginProjectSettingsResponseSchema)),
    getProjectSettings: vi.fn(async () =>
      create(GetProjectSettingsResponseSchema, { settings: '{"fileTree":{"hidden":["dist/"]},"junk":1}' }),
    ),
  };
}

function manager(service: ReturnType<typeof client>): SettingsManager {
  return new SettingsManager(DEFAULT_DAEMON_SETTINGS, service as unknown as Client<typeof SettingsService>);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('onDaemonChange', () => {
  test('calls listener with each new settings', () => {
    const settings = manager(client());
    const listener = vi.fn();
    settings.onDaemonChange(listener);
    settings.daemon = CHANGED;
    settings.daemon = DEFAULT_DAEMON_SETTINGS;

    expect(listener.mock.calls).toEqual([[CHANGED], [DEFAULT_DAEMON_SETTINGS]]);
  });

  test('calls listener after settings are replaced', () => {
    const settings = manager(client());
    const seen: number[] = [];
    settings.onDaemonChange(() => seen.push(settings.daemon.terminal.scrollback));
    settings.daemon = CHANGED;

    expect(seen).toEqual([7]);
  });

  test('stops once disposed', () => {
    const settings = manager(client());
    const listener = vi.fn();
    void settings.onDaemonChange(listener)();
    settings.daemon = CHANGED;

    expect(listener).not.toHaveBeenCalled();
  });

  test('logs throwing listener and continues', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const settings = manager(client());
    const second = vi.fn();
    settings.onDaemonChange(() => {
      throw new Error('broken');
    });
    settings.onDaemonChange(second);

    settings.daemon = CHANGED;

    expect(second.mock.calls).toEqual([[CHANGED]]);
    expect(error).toHaveBeenCalledOnce();
  });
});

describe('resolvedDaemon', () => {
  test('takes project setting over daemon', async () => {
    const service = client();
    service.getProjectSettings.mockResolvedValue(
      create(GetProjectSettingsResponseSchema, { settings: '{"fileSystem":{"exclusions":["dist/"]}}' }),
    );
    const settings = await manager(service).resolvedDaemon('p', 'w');

    expect(settings.fileSystem.exclusions).toEqual(['dist/']);
    expect(service.getProjectSettings.mock.calls).toEqual([[{ projectId: 'p', workspaceId: 'w' }]]);
  });

  test('keeps daemon setting project lacks', async () => {
    expect(await manager(client()).resolvedDaemon('p', 'w')).toEqual(DEFAULT_DAEMON_SETTINGS);
  });

  test('rejects for unknown workspace', async () => {
    const service = client();
    service.getProjectSettings.mockRejectedValue(new Error('Workspace w does not exist'));

    await expect(manager(service).resolvedDaemon('p', 'w')).rejects.toThrow('Workspace w does not exist');
  });
});

describe('project', () => {
  test('returns settings schema reads by workspace', async () => {
    const service = client();
    const settings = manager(service);

    expect(await settings.project('elsewise', 'main')).toEqual({ fileTree: { hidden: ['dist/'] } });
    expect(service.getProjectSettings.mock.calls).toEqual([[{ projectId: 'elsewise', workspaceId: 'main' }]]);
  });
});

describe('pluginDaemon', () => {
  test('returns parsed settings by plugin id', async () => {
    const service = client('{"greeting":"hi"}');
    const settings = manager(service);

    expect(await settings.pluginDaemon('@acme/hello')).toEqual({ greeting: 'hi' });
    expect(service.getPluginSettings.mock.calls).toEqual([[{ pluginId: '@acme/hello' }]]);
  });

  test('returns undefined for empty settings', async () => {
    const settings = manager(client());

    expect(await settings.pluginDaemon('@acme/hello')).toBeUndefined();
  });
});

describe('onPluginDaemonChange', () => {
  const UPDATES: [string, string][] = [
    ['@acme/hello', '{"greeting":"hi"}'],
    ['@acme/bye', '{"parting":"bye"}'],
  ];

  test('calls listener with each update', async () => {
    const settings = manager(client('', UPDATES));
    const listener = vi.fn();
    settings.onPluginDaemonChange(listener);

    await settings.watchPluginDaemon();

    expect(listener.mock.calls).toEqual([
      ['@acme/hello', { greeting: 'hi' }],
      ['@acme/bye', { parting: 'bye' }],
    ]);
  });

  test('stops once disposed', async () => {
    const settings = manager(client('', UPDATES));
    const listener = vi.fn();
    void settings.onPluginDaemonChange(listener)();

    await settings.watchPluginDaemon();

    expect(listener).not.toHaveBeenCalled();
  });

  test('logs throwing listener and continues', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const settings = manager(client('', UPDATES));
    const listener = vi.fn();
    settings.onPluginDaemonChange(() => {
      throw new Error('failed');
    });
    settings.onPluginDaemonChange(listener);

    await settings.watchPluginDaemon();

    expect(listener).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenCalledTimes(2);
  });
});

describe('updatePluginDaemon', () => {
  test('sends each update by plugin id, unsetting undefined', async () => {
    const service = client();
    const settings = manager(service);

    await settings.updatePluginDaemon('@acme/hello', [
      { path: ['greeting'], value: 'hi' },
      { path: ['spelling', 'dictionary'], value: undefined },
    ]);

    expect(service.updatePluginSettings.mock.calls).toEqual([
      [
        {
          pluginId: '@acme/hello',
          updates: [
            { path: ['greeting'], value: { case: 'json', value: '"hi"' } },
            { path: ['spelling', 'dictionary'], value: { case: 'unset', value: {} } },
          ],
        },
      ],
    ]);
  });
});

describe('pluginProject', () => {
  test('returns parsed settings by workspace and plugin id', async () => {
    const service = client('{"greeting":"hi"}');
    const settings = manager(service);

    expect(await settings.pluginProject('@acme/hello', 'elsewise', 'main')).toEqual({ greeting: 'hi' });
    expect(service.getPluginProjectSettings.mock.calls).toEqual([
      [{ projectId: 'elsewise', workspaceId: 'main', pluginId: '@acme/hello' }],
    ]);
  });

  test('returns undefined for empty settings', async () => {
    const settings = manager(client());

    expect(await settings.pluginProject('@acme/hello', 'elsewise', 'main')).toBeUndefined();
  });
});

describe('updatePluginProject', () => {
  test('sends each update by workspace and plugin id, unsetting undefined', async () => {
    const service = client();
    const settings = manager(service);

    await settings.updatePluginProject('@acme/hello', 'elsewise', 'main', [
      { path: ['greeting'], value: 'hi' },
      { path: ['spelling', 'dictionary'], value: undefined },
    ]);

    expect(service.updatePluginProjectSettings.mock.calls).toEqual([
      [
        {
          projectId: 'elsewise',
          workspaceId: 'main',
          pluginId: '@acme/hello',
          updates: [
            { path: ['greeting'], value: { case: 'json', value: '"hi"' } },
            { path: ['spelling', 'dictionary'], value: { case: 'unset', value: {} } },
          ],
        },
      ],
    ]);
  });
});
