import { create } from '@bufbuild/protobuf';
import { describe, expect, test, vi } from 'vitest';
import {
  type WatchProjectSettingsResponse,
  WatchProjectSettingsResponseSchema,
} from '@/gen/elsewise/daemon/project/v1/project_service_pb';
import { ProjectSettingsStore } from './project-settings-store';

const ELSEWISE = { daemon: 'local', project: 'elsewise' };
const SINGAPORE = { ...ELSEWISE, workspace: 'singapore' };
const TOKYO = { ...ELSEWISE, workspace: 'tokyo' };

function response(settings: object): WatchProjectSettingsResponse {
  return create(WatchProjectSettingsResponseSchema, { settings: JSON.stringify(settings) });
}

// Returns a store whose daemon sends `responses` to each watch and then keeps it open until stopped.
function start(responses: WatchProjectSettingsResponse[], user: object = {}) {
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
  const bridge = { loadUserProject: vi.fn(async () => user), deleteUserProject: vi.fn(async () => {}) };
  const store = new ProjectSettingsStore(bridge, async () => ({ projects: { watchProjectSettings } }));
  return { store, bridge, watchProjectSettings, signals };
}

describe('watch', () => {
  test('keeps latest shared settings of workspace', async () => {
    const { store, watchProjectSettings } = start([
      response({ fileTree: { hidden: ['dist/'] } }),
      response({ fileTree: { hidden: ['target/'] } }),
    ]);

    store.watch(SINGAPORE);

    await expect.poll(() => store.shared(SINGAPORE)).toEqual({ fileTree: { hidden: ['target/'] } });
    expect(store.shared(TOKYO)).toBeUndefined();
    expect(watchProjectSettings).toHaveBeenCalledWith(
      { projectId: 'elsewise', workspaceId: 'singapore' },
      expect.anything(),
    );
  });

  test('drops values schema refuses', async () => {
    const { store } = start([response({ fileTree: { hidden: [''] }, editor: { tabSize: 2 } })]);

    store.watch(SINGAPORE);

    await expect.poll(() => store.shared(SINGAPORE)).toEqual({ fileTree: {} });
  });

  test('loads user settings of project once', async () => {
    const { store, bridge } = start([], { editor: { tabSize: 2 } });

    store.watch(SINGAPORE);
    store.watch(TOKYO);

    await expect.poll(() => store.user(ELSEWISE)).toEqual({ editor: { tabSize: 2 } });
    expect(bridge.loadUserProject).toHaveBeenCalledExactlyOnceWith(ELSEWISE);
  });

  test('shares stream between watches of workspace', async () => {
    const { store, watchProjectSettings, signals } = start([response({})]);

    const first = store.watch(SINGAPORE);
    const second = store.watch(SINGAPORE);
    await expect.poll(() => store.shared(SINGAPORE)).toEqual({});

    expect(watchProjectSettings).toHaveBeenCalledTimes(1);
    first();
    expect(signals[0]?.aborted).toBe(false);
    second();
    expect(signals[0]?.aborted).toBe(true);
    expect(store.shared(SINGAPORE)).toBeUndefined();
  });

  test('notifies listeners of each change', async () => {
    const { store } = start([response({ fileTree: { hidden: ['dist/'] } })], { editor: { tabSize: 2 } });
    const listener = vi.fn();
    store.onChange(listener);

    store.watch(SINGAPORE);

    await expect.poll(() => listener.mock.calls.length).toBe(2);
  });

  test('keeps watching nothing after failed stream', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const store = new ProjectSettingsStore(undefined, async () => {
      throw new Error('No daemon');
    });

    store.watch(SINGAPORE);

    await expect.poll(() => error.mock.calls.length).toBe(1);
    expect(store.shared(SINGAPORE)).toBeUndefined();
    error.mockRestore();
  });
});

describe('delete', () => {
  test('forgets user settings of project and deletes them', async () => {
    const { store, bridge } = start([], { editor: { tabSize: 2 } });
    store.watch(SINGAPORE);
    await expect.poll(() => store.user(ELSEWISE)).toEqual({ editor: { tabSize: 2 } });

    await store.delete(ELSEWISE);

    expect(store.user(ELSEWISE)).toBeUndefined();
    expect(bridge.deleteUserProject).toHaveBeenCalledExactlyOnceWith(ELSEWISE);
  });
});
