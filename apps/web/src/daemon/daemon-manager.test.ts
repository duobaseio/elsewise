import { create } from '@bufbuild/protobuf';
import { PluginScope } from '@elsewise/core';
import type { Client, RequesterStream } from '@elsewise/transport';
import { describe, expect, type Mock, test, vi } from 'vitest';
import { DaemonManager } from '@/daemon/daemon-manager';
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
  const streams: { id: string; cancel: Mock<() => void>; finish: () => void }[] = [];
  return {
    settings,
    streams,
    daemon: new DaemonManager(
      {} as Client<typeof FileSystemService>,
      {} as Client<typeof GitService>,
      {} as Client<typeof ProjectService>,
      settings as unknown as Client<typeof SettingsService>,
      {} as Client<typeof TerminalService>,
      (id) => {
        const { promise: finished, resolve: finish } = Promise.withResolvers<void>();
        const cancel = vi.fn();
        streams.push({ id, cancel, finish });
        return { cancel, finished } as unknown as RequesterStream;
      },
    ),
  };
}

describe('open', () => {
  test('opens id under scope id', () => {
    const { daemon: manager, streams } = daemon();

    manager.open(new PluginScope('@acme/hello'), 'search');

    expect(streams.map(({ id }) => id)).toEqual(['@acme/hello/search']);
  });

  test('cancels stream on scope dispose', async () => {
    const { daemon: manager, streams } = daemon();
    const scope = new PluginScope('@acme/hello');
    manager.open(scope, 'search');
    expect(streams[0]?.cancel).not.toHaveBeenCalled();

    await scope.dispose();

    expect(streams[0]?.cancel).toHaveBeenCalledOnce();
  });

  test('cancels stream for disposed scope', async () => {
    const { daemon: manager, streams } = daemon();
    const scope = new PluginScope('@acme/hello');
    await scope.dispose();

    manager.open(scope, 'search');

    await vi.waitFor(() => expect(streams[0]?.cancel).toHaveBeenCalledOnce());
  });

  test('keeps other stream open when one finishes', async () => {
    const { daemon: manager, streams } = daemon();
    const scope = new PluginScope('@acme/hello');
    manager.open(scope, 'search');
    manager.open(scope, 'index');

    streams[0]?.finish();
    await vi.waitFor(() => expect(streams[0]?.cancel).toHaveBeenCalledOnce());

    expect(streams[1]?.cancel).not.toHaveBeenCalled();
  });
});

describe('projectSettings', () => {
  test('returns settings schema reads by workspace', async () => {
    const { daemon: manager, settings } = daemon();

    expect(await manager.projectSettings('elsewise', 'main')).toEqual({ fileTree: { hidden: ['dist/'] } });
    expect(settings.getProjectSettings.mock.calls).toEqual([[{ projectId: 'elsewise', workspaceId: 'main' }]]);
  });
});

describe('pluginSettings', () => {
  test('returns parsed settings by plugin id', async () => {
    const { daemon: manager, settings } = daemon('{"greeting":"hi"}');

    expect(await manager.pluginSettings('@acme/hello')).toEqual({ greeting: 'hi' });
    expect(settings.getPluginSettings.mock.calls).toEqual([[{ pluginId: '@acme/hello' }]]);
  });

  test('returns undefined for empty settings', async () => {
    expect(await daemon().daemon.pluginSettings('@acme/hello')).toBeUndefined();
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

describe('pluginProjectSettings', () => {
  test('returns parsed settings by workspace and plugin id', async () => {
    const { daemon: manager, settings } = daemon('{"greeting":"hi"}');

    expect(await manager.pluginProjectSettings('@acme/hello', 'elsewise', 'main')).toEqual({ greeting: 'hi' });
    expect(settings.getPluginProjectSettings.mock.calls).toEqual([
      [{ projectId: 'elsewise', workspaceId: 'main', pluginId: '@acme/hello' }],
    ]);
  });

  test('returns undefined for empty settings', async () => {
    expect(await daemon().daemon.pluginProjectSettings('@acme/hello', 'elsewise', 'main')).toBeUndefined();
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
