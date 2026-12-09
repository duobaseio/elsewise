import { create } from '@bufbuild/protobuf';
import type { Client } from '@elsewise/transport';
import { describe, expect, test, vi } from 'vitest';
import { Daemon } from '@/daemon/daemon';
import type { FileSystemService } from '@/gen/elsewise/daemon/file_system/v1/file_system_service_pb';
import type { GitService } from '@/gen/elsewise/daemon/git/v1/git_service_pb';
import type { ProjectService } from '@/gen/elsewise/daemon/project/v1/project_service_pb';
import {
  GetPluginProjectSettingsResponseSchema,
  GetPluginSettingsResponseSchema,
  GetProjectSettingsResponseSchema,
  type SettingsService,
  UpdatePluginProjectSettingsResponseSchema,
  UpdatePluginSettingsResponseSchema,
} from '@/gen/elsewise/daemon/settings/v1/settings_service_pb';
import type { TerminalService } from '@/gen/elsewise/daemon/terminal/v1/terminal_service_pb';

function daemon(stored = '') {
  const settings = {
    async *watchSettings() {},
    getPluginSettings: vi.fn(async () => create(GetPluginSettingsResponseSchema, { settings: stored })),
    updatePluginSettings: vi.fn(async () => create(UpdatePluginSettingsResponseSchema)),
    getPluginProjectSettings: vi.fn(async () => create(GetPluginProjectSettingsResponseSchema, { settings: stored })),
    updatePluginProjectSettings: vi.fn(async () => create(UpdatePluginProjectSettingsResponseSchema)),
    getProjectSettings: vi.fn(async () =>
      create(GetProjectSettingsResponseSchema, { settings: '{"fileTree":{"hidden":["dist/"]},"junk":1}' }),
    ),
  };
  return {
    settings,
    daemon: new Daemon(
      {} as Client<typeof FileSystemService>,
      {} as Client<typeof GitService>,
      {} as Client<typeof ProjectService>,
      settings as unknown as Client<typeof SettingsService>,
      {} as Client<typeof TerminalService>,
    ),
  };
}

describe('loadProjectSettings', () => {
  test('returns settings schema reads by workspace', async () => {
    const { daemon: manager, settings } = daemon();

    expect(await manager.loadProjectSettings('elsewise', 'main')).toEqual({ fileTree: { hidden: ['dist/'] } });
    expect(settings.getProjectSettings.mock.calls).toEqual([[{ projectId: 'elsewise', workspaceId: 'main' }]]);
  });
});

describe('loadPluginSettings', () => {
  test('returns parsed settings by plugin id', async () => {
    const { daemon: manager, settings } = daemon('{"greeting":"hi"}');

    expect(await manager.loadPluginSettings('@acme/hello')).toEqual({ greeting: 'hi' });
    expect(settings.getPluginSettings.mock.calls).toEqual([[{ pluginId: '@acme/hello' }]]);
  });

  test('returns undefined for empty settings', async () => {
    expect(await daemon().daemon.loadPluginSettings('@acme/hello')).toBeUndefined();
  });
});

describe('updatePluginSettings', () => {
  test('sends each update by plugin id, unsetting undefined', async () => {
    const { daemon: manager, settings } = daemon();

    await manager.updatePluginSettings('@acme/hello', [
      { path: ['greeting'], value: 'hi' },
      { path: ['spelling', 'dictionary'], value: undefined },
    ]);

    expect(settings.updatePluginSettings.mock.calls).toEqual([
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

describe('loadPluginProjectSettings', () => {
  test('returns parsed settings by workspace and plugin id', async () => {
    const { daemon: manager, settings } = daemon('{"greeting":"hi"}');

    expect(await manager.loadPluginProjectSettings('@acme/hello', 'elsewise', 'main')).toEqual({ greeting: 'hi' });
    expect(settings.getPluginProjectSettings.mock.calls).toEqual([
      [{ projectId: 'elsewise', workspaceId: 'main', pluginId: '@acme/hello' }],
    ]);
  });

  test('returns undefined for empty settings', async () => {
    expect(await daemon().daemon.loadPluginProjectSettings('@acme/hello', 'elsewise', 'main')).toBeUndefined();
  });
});

describe('updatePluginProjectSettings', () => {
  test('sends each update by workspace and plugin id, unsetting undefined', async () => {
    const { daemon: manager, settings } = daemon();

    await manager.updatePluginProjectSettings('@acme/hello', 'elsewise', 'main', [
      { path: ['greeting'], value: 'hi' },
      { path: ['spelling', 'dictionary'], value: undefined },
    ]);

    expect(settings.updatePluginProjectSettings.mock.calls).toEqual([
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
