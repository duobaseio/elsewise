import { create } from '@bufbuild/protobuf';
import { effect, TreeScope } from '@elsewise/otherwise';
import { describe, expect, test, vi } from 'vitest';
import {
  type WatchProjectSettingsResponse,
  WatchProjectSettingsResponseSchema,
} from '@/gen/elsewise/daemon/settings/v1/settings_service_pb';
import { ProjectSettingsStore } from './project-settings-store';

const SINGAPORE = { daemon: 'local', project: 'elsewise', workspace: 'singapore' };
const TOKYO = { daemon: 'local', project: 'elsewise', workspace: 'tokyo' };

function response(settings: object): WatchProjectSettingsResponse {
  return create(WatchProjectSettingsResponseSchema, { settings: JSON.stringify(settings) });
}

// Returns a store whose daemon sends `responses` to each watch and then keeps it open until stopped.
function start(responses: WatchProjectSettingsResponse[]) {
  const signals: AbortSignal[] = [];
  const watchProjectSettings = vi.fn((_request: unknown, options?: { signal?: AbortSignal }) => {
    const signal = options?.signal;
    if (signal !== undefined) {
      signals.push(signal);
    }
    return (async function* () {
      yield* responses;
      await new Promise((resolve) => signal?.addEventListener('abort', resolve));
    })();
  });
  const store = new ProjectSettingsStore(async () => ({ settingsService: { watchProjectSettings } }));
  return { store, watchProjectSettings, signals };
}

describe('watch', () => {
  test('keeps latest project settings of workspace', async () => {
    const { store, watchProjectSettings } = start([
      response({ fileTree: { hidden: ['dist/'] } }),
      response({ fileTree: { hidden: ['target/'] } }),
    ]);

    store.watch(SINGAPORE);

    await expect.poll(() => store.get(SINGAPORE)).toEqual({ fileTree: { hidden: ['target/'] } });
    expect(store.get(TOKYO)).toBeUndefined();
    expect(watchProjectSettings).toHaveBeenCalledWith(
      { projectId: 'elsewise', workspaceId: 'singapore' },
      expect.anything(),
    );
  });

  test('drops values schema refuses', async () => {
    const { store } = start([response({ fileTree: { hidden: [''] }, editor: { tabSize: 2 } })]);

    store.watch(SINGAPORE);

    await expect.poll(() => store.get(SINGAPORE)).toEqual({ fileTree: {} });
  });

  test('shares stream between watches of workspace', async () => {
    const { store, watchProjectSettings, signals } = start([response({})]);

    const first = store.watch(SINGAPORE);
    const second = store.watch(SINGAPORE);
    await expect.poll(() => store.get(SINGAPORE)).toEqual({});

    expect(watchProjectSettings).toHaveBeenCalledTimes(1);
    first();
    expect(signals[0]?.aborted).toBe(false);
    second();
    expect(signals[0]?.aborted).toBe(true);
    expect(store.get(SINGAPORE)).toBeUndefined();
  });

  test('runs effect watching settings on each change', async () => {
    const { store } = start([response({ fileTree: { hidden: ['dist/'] } })]);
    const scope = new TreeScope('test');
    const seen: unknown[] = [];
    effect(scope, ({ watch }) => {
      seen.push(watch(store.settings).get(SINGAPORE));
    });

    store.watch(SINGAPORE);

    await expect.poll(() => seen).toEqual([undefined, { fileTree: { hidden: ['dist/'] } }]);
    scope.dispose();
  });

  test('keeps watching nothing after failed stream', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const store = new ProjectSettingsStore(async () => {
      throw new Error('No daemon');
    });

    store.watch(SINGAPORE);

    await expect.poll(() => error.mock.calls.length).toBe(1);
    expect(store.get(SINGAPORE)).toBeUndefined();
    error.mockRestore();
  });
});
