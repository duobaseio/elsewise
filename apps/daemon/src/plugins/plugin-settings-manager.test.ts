import { create } from '@bufbuild/protobuf';
import type { Client } from '@elsewise/transport';
import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  GetPluginProjectSettingsResponseSchema,
  GetPluginSettingsResponseSchema,
  type SettingsService,
  UpdatePluginProjectSettingsResponseSchema,
  UpdatePluginSettingsResponseSchema,
  WatchPluginSettingsResponseSchema,
} from '../gen/elsewise/daemon/settings/v1/settings_service_pb';
import { PluginSettingsManager } from './plugin-settings-manager';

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
  };
}

function manager(service: ReturnType<typeof client>): PluginSettingsManager {
  return new PluginSettingsManager(service as unknown as Client<typeof SettingsService>);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('daemon', () => {
  test('returns parsed settings by plugin id', async () => {
    const service = client('{"greeting":"hi"}');
    const settings = manager(service);

    expect(await settings.daemon('@acme/hello')).toEqual({ greeting: 'hi' });
    expect(service.getPluginSettings.mock.calls).toEqual([[{ pluginId: '@acme/hello' }]]);
  });

  test('returns undefined for empty settings', async () => {
    const settings = manager(client());

    expect(await settings.daemon('@acme/hello')).toBeUndefined();
  });
});

describe('onDaemonChange', () => {
  const UPDATES: [string, string][] = [
    ['@acme/hello', '{"greeting":"hi"}'],
    ['@acme/bye', '{"parting":"bye"}'],
  ];

  test('calls listener with each update', async () => {
    const settings = manager(client('', UPDATES));
    const listener = vi.fn();
    settings.onDaemonChange(listener);

    await settings.watchDaemon();

    expect(listener.mock.calls).toEqual([
      ['@acme/hello', { greeting: 'hi' }],
      ['@acme/bye', { parting: 'bye' }],
    ]);
  });

  test('stops once disposed', async () => {
    const settings = manager(client('', UPDATES));
    const listener = vi.fn();
    void settings.onDaemonChange(listener)();

    await settings.watchDaemon();

    expect(listener).not.toHaveBeenCalled();
  });

  test('logs throwing listener and continues', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const settings = manager(client('', UPDATES));
    const listener = vi.fn();
    settings.onDaemonChange(() => {
      throw new Error('failed');
    });
    settings.onDaemonChange(listener);

    await settings.watchDaemon();

    expect(listener).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenCalledTimes(2);
  });
});

describe('updateDaemon', () => {
  test('sends each update by plugin id, unsetting undefined', async () => {
    const service = client();
    const settings = manager(service);

    await settings.updateDaemon('@acme/hello', [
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

describe('project', () => {
  test('returns parsed settings by workspace and plugin id', async () => {
    const service = client('{"greeting":"hi"}');
    const settings = manager(service);

    expect(await settings.project('@acme/hello', 'elsewise', 'main')).toEqual({ greeting: 'hi' });
    expect(service.getPluginProjectSettings.mock.calls).toEqual([
      [{ projectId: 'elsewise', workspaceId: 'main', pluginId: '@acme/hello' }],
    ]);
  });

  test('returns undefined for empty settings', async () => {
    const settings = manager(client());

    expect(await settings.project('@acme/hello', 'elsewise', 'main')).toBeUndefined();
  });
});

describe('updateProject', () => {
  test('sends each update by workspace and plugin id, unsetting undefined', async () => {
    const service = client();
    const settings = manager(service);

    await settings.updateProject('@acme/hello', 'elsewise', 'main', [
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
