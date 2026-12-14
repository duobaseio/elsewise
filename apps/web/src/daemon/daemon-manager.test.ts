import { create, type MessageInitShape } from '@bufbuild/protobuf';
import { PluginScope } from '@elsewise/core';
import type { BidiCall, CallOptions, Client } from '@elsewise/transport';
import { describe, expect, test, vi } from 'vitest';
import { DaemonManager } from '@/daemon/daemon-manager';
import type { FileSystemService } from '@/gen/elsewise/daemon/file_system/v1/file_system_service_pb';
import type { GitService } from '@/gen/elsewise/daemon/git/v1/git_service_pb';
import {
  CallResponseSchema,
  type PluginService,
  type StreamRequestSchema,
  type StreamResponse,
  StreamResponseSchema,
} from '@/gen/elsewise/daemon/plugin/v1/plugin_service_pb';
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
  const sent: MessageInitShape<typeof StreamRequestSchema>[] = [];
  const signals: (AbortSignal | undefined)[] = [];
  const { promise: finished, resolve: finish } = Promise.withResolvers<void>();
  const stream = {
    send: vi.fn(async (request: MessageInitShape<typeof StreamRequestSchema>) => {
      sent.push(request);
    }),
    close: vi.fn(),
    cancel: vi.fn(),
    responses: (async function* () {
      yield create(StreamResponseSchema, { payload: new Uint8Array([7]) });
      yield create(StreamResponseSchema, { payload: new Uint8Array([8]) });
    })(),
    finished,
  } satisfies BidiCall<MessageInitShape<typeof StreamRequestSchema>, StreamResponse>;
  const plugins = {
    call: vi.fn(async (_request: unknown, options?: CallOptions) => {
      signals.push(options?.signal);
      return create(CallResponseSchema, { payload: new Uint8Array([9]) });
    }),
    stream: vi.fn((options?: CallOptions) => {
      signals.push(options?.signal);
      return stream;
    }),
  };
  return {
    settings,
    plugins,
    stream,
    finish,
    sent,
    signals,
    daemon: new DaemonManager(
      {} as Client<typeof FileSystemService>,
      {} as Client<typeof GitService>,
      plugins as unknown as Client<typeof PluginService>,
      {} as Client<typeof ProjectService>,
      settings as unknown as Client<typeof SettingsService>,
      {} as Client<typeof TerminalService>,
    ),
  };
}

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

describe('call', () => {
  test('sends payload by scope id and returns response payload', async () => {
    const { daemon: manager, plugins } = daemon();

    const response = await manager.call(new PluginScope('@acme/hello'), 'count', new Uint8Array([1]));

    expect(response).toEqual(new Uint8Array([9]));
    expect(plugins.call.mock.calls.map(([request]) => request)).toEqual([
      { pluginId: '@acme/hello', method: 'count', payload: new Uint8Array([1]) },
    ]);
  });

  test('cancels on scope dispose', async () => {
    const { daemon: manager, plugins, signals } = daemon();
    plugins.call.mockImplementation((_request, options) => {
      signals.push(options?.signal);
      return new Promise(() => {});
    });
    const scope = new PluginScope('@acme/hello');
    void manager.call(scope, 'count', new Uint8Array());
    expect(signals[0]?.aborted).toBe(false);

    await scope.dispose();

    expect(signals[0]?.aborted).toBe(true);
  });
});

describe('stream', () => {
  test('opens by scope id before payloads', async () => {
    const { daemon: manager, sent } = daemon();

    const stream = manager.stream(new PluginScope('@acme/hello'), 'search');
    await stream.send(new Uint8Array([1]));

    expect(sent).toEqual([
      { kind: { case: 'open', value: { pluginId: '@acme/hello', method: 'search' } } },
      { kind: { case: 'payload', value: new Uint8Array([1]) } },
    ]);
  });

  test('returns response payloads', async () => {
    const { daemon: manager } = daemon();

    const responses: Uint8Array[] = [];
    for await (const response of manager.stream(new PluginScope('@acme/hello'), 'search').responses) {
      responses.push(response);
    }

    expect(responses).toEqual([new Uint8Array([7]), new Uint8Array([8])]);
  });

  test('closes and cancels call', () => {
    const { daemon: manager, stream: call } = daemon();
    const stream = manager.stream(new PluginScope('@acme/hello'), 'search');

    stream.close();
    stream.cancel();

    expect(call.close).toHaveBeenCalledOnce();
    expect(call.cancel).toHaveBeenCalledOnce();
  });

  test('disposes custom scope once unread stream finishes', async () => {
    const { daemon: manager, finish } = daemon();
    const scope = new PluginScope('@acme/hello');
    const child = scope.child();
    const dispose = vi.spyOn(child, 'dispose');
    vi.spyOn(scope, 'child').mockReturnValue(child);
    manager.stream(scope, 'search');
    expect(dispose).not.toHaveBeenCalled();

    finish();

    await expect.poll(() => dispose.mock.calls.length).toBe(1);
  });

  test('cancels on scope dispose', async () => {
    const { daemon: manager, signals } = daemon();
    const scope = new PluginScope('@acme/hello');
    manager.stream(scope, 'search');
    expect(signals[0]?.aborted).toBe(false);

    await scope.dispose();

    expect(signals[0]?.aborted).toBe(true);
  });
});
