import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import watcher from '@parcel/watcher';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { DirectoryWatcher } from './directory-watcher';

vi.mock('@parcel/watcher', () => ({ default: { subscribe: vi.fn() } }));

const subscribe = vi.mocked(watcher.subscribe);

let root: string;
let exclude: Record<string, string[]>;
let callback: watcher.SubscribeCallback | undefined;
let unsubscribe: ReturnType<typeof vi.fn<() => Promise<void>>>;
let directoryWatcher: DirectoryWatcher;

beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'elsewise-watcher-')));
  callback = undefined;
  unsubscribe = vi.fn(async () => {});
  subscribe.mockImplementation(async (_dir, fn) => {
    callback = fn;
    return { unsubscribe };
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  exclude = {};
  directoryWatcher = new DirectoryWatcher({
    refreshes: (relativeProtocolPath) => relativeProtocolPath === '.settings',
    exclude: (root) => exclude[root] ?? ['node_modules'],
    ignore: () => [],
  });
});

afterEach(async () => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
  await fs.rm(root, { recursive: true, force: true });
});

test('shares a single subscription between the watches of a root', async () => {
  const rootsListener = vi.fn();
  directoryWatcher.onRootsChange(rootsListener);
  const first = directoryWatcher.watch(root, () => {});
  const second = directoryWatcher.watch(root, () => {});
  await vi.waitFor(() => expect(directoryWatcher.roots()).toEqual([{ root, mode: 'notify' }]));

  expect(subscribe).toHaveBeenCalledExactlyOnceWith(root, expect.any(Function), { ignore: ['**/node_modules/**'] });
  expect(rootsListener).toHaveBeenCalledTimes(1);
  expect(directoryWatcher.roots()).toHaveLength(1);
  first.close();
  expect(directoryWatcher.roots()).toHaveLength(1);
  second.close();
  expect(directoryWatcher.roots()).toEqual([]);
  expect(rootsListener).toHaveBeenCalledTimes(2);
  await vi.waitFor(() => expect(unsubscribe).toHaveBeenCalledTimes(1));
});

test.each([
  ['*.log', '**/*.log/**'],
  ['node_modules', '**/node_modules/**'],
  ['out/', '**/out/**/*'],
  ['/build', 'build/**'],
  ['src/gen', 'src/gen/**'],
  ['/src/gen/', 'src/gen/**/*'],
  ['**/.git/objects/', '**/.git/objects/**/*'],
])('excludes %j as %j ahead of the ignored', async (pattern, glob) => {
  const ignored = /\.tmp$/;
  directoryWatcher = new DirectoryWatcher({ exclude: () => [pattern], ignore: () => [ignored] });
  directoryWatcher.watch(root, () => {});
  await vi.waitFor(() => expect(directoryWatcher.roots()).toHaveLength(1));

  expect(subscribe).toHaveBeenCalledExactlyOnceWith(root, expect.any(Function), { ignore: [glob, ignored] });
});

test('watches every root again once the excluded patterns change', async () => {
  const listener = vi.fn();
  directoryWatcher.watch(root, listener);
  await vi.waitFor(() => expect(directoryWatcher.roots()).toHaveLength(1));

  exclude[root] = ['dist/'];
  directoryWatcher.refresh();
  await vi.waitFor(() => expect(unsubscribe).toHaveBeenCalledTimes(1));

  expect(subscribe).toHaveBeenCalledTimes(2);
  expect(subscribe).toHaveBeenLastCalledWith(root, expect.any(Function), { ignore: ['**/dist/**/*'] });
  expect(unsubscribe.mock.invocationCallOrder[0]).toBeGreaterThan(subscribe.mock.invocationCallOrder[1] ?? 0);
  callback?.(null, [{ type: 'update', path: path.join(root, 'a.ts') }]);
  expect(listener).toHaveBeenCalledExactlyOnceWith(['a.ts']);
});

test('keeps the subscription when the excluded patterns are unchanged', async () => {
  directoryWatcher.watch(root, () => {});
  await vi.waitFor(() => expect(directoryWatcher.roots()).toHaveLength(1));

  directoryWatcher.refresh();
  await directoryWatcher.watch(root, () => {}).ready;

  expect(subscribe).toHaveBeenCalledTimes(1);
  expect(unsubscribe).not.toHaveBeenCalled();
});

test('leaves a closed root alone when the excluded patterns change', async () => {
  const watch = directoryWatcher.watch(root, () => {});
  await vi.waitFor(() => expect(directoryWatcher.roots()).toHaveLength(1));
  watch.close();

  exclude[root] = ['dist/'];
  directoryWatcher.refresh();
  await vi.waitFor(() => expect(unsubscribe).toHaveBeenCalledTimes(1));

  expect(subscribe).toHaveBeenCalledTimes(1);
});

test('excludes patterns of each root', async () => {
  const other = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'elsewise-watcher-')));
  exclude[other] = ['target/'];
  directoryWatcher.watch(root, () => {});
  directoryWatcher.watch(other, () => {});
  await vi.waitFor(() => expect(directoryWatcher.roots()).toHaveLength(2));

  expect(subscribe).toHaveBeenCalledWith(root, expect.any(Function), { ignore: ['**/node_modules/**'] });
  expect(subscribe).toHaveBeenCalledWith(other, expect.any(Function), { ignore: ['**/target/**/*'] });
  await fs.rm(other, { recursive: true, force: true });
});

test('watches root again once deciding entry changes', async () => {
  directoryWatcher.watch(root, () => {});
  await vi.waitFor(() => expect(directoryWatcher.roots()).toHaveLength(1));

  exclude[root] = ['dist/'];
  callback?.(null, [{ type: 'update', path: path.join(root, '.settings') }]);
  await vi.waitFor(() => expect(unsubscribe).toHaveBeenCalledTimes(1));

  expect(subscribe).toHaveBeenLastCalledWith(root, expect.any(Function), { ignore: ['**/dist/**/*'] });
});

test('keeps subscription when other entry changes', async () => {
  directoryWatcher.watch(root, () => {});
  await vi.waitFor(() => expect(directoryWatcher.roots()).toHaveLength(1));

  exclude[root] = ['dist/'];
  callback?.(null, [{ type: 'update', path: path.join(root, 'a.ts') }]);
  await directoryWatcher.watch(root, () => {}).ready;

  expect(subscribe).toHaveBeenCalledTimes(1);
});

test('notifies every watch of the same root when changes occurs', async () => {
  const listener = vi.fn();
  directoryWatcher.watch(root, listener);
  directoryWatcher.watch(root, listener);
  await vi.waitFor(() => expect(callback).toBeDefined());

  callback?.(null, [
    { type: 'update', path: path.join(root, 'src', 'a.ts') },
    { type: 'create', path: path.join(path.dirname(root), 'outside.ts') },
  ]);

  expect(listener).toHaveBeenCalledTimes(2);
  expect(listener).toHaveBeenCalledWith(['src/a.ts']);
});

test.each([
  ['the watch limit', Object.assign(new Error('No space left on device'), { code: 'ENOSPC' }), 'watch-limit'],
  ['another error', new Error('boom'), 'other'],
])('degrades a root when subscribing fails with %s', async (_name, error, reason) => {
  subscribe.mockRejectedValue(error);

  directoryWatcher.watch(root, () => {});

  await vi.waitFor(() => expect(directoryWatcher.roots()).toEqual([{ root, mode: 'poll', reason }]));
});

test('polls a root that does not exist', async () => {
  const missing = path.join(root, 'missing');

  directoryWatcher.watch(missing, () => {});

  await vi.waitFor(() => expect(directoryWatcher.roots()).toEqual([{ root: missing, mode: 'poll', reason: 'other' }]));
  expect(subscribe).not.toHaveBeenCalled();
});

test('polls a root whose subscription reports an error', async () => {
  const rootsListener = vi.fn();
  directoryWatcher.onRootsChange(rootsListener);
  const listener = vi.fn();
  directoryWatcher.watch(root, listener);
  await vi.waitFor(() => expect(directoryWatcher.roots()).toEqual([{ root, mode: 'notify' }]));

  callback?.(new Error('boom'), []);

  await vi.waitFor(() => expect(directoryWatcher.roots()).toEqual([{ root, mode: 'poll', reason: 'other' }]));
  expect(rootsListener).toHaveBeenCalledTimes(2);
  expect(listener).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(unsubscribe).toHaveBeenCalledTimes(1));
});

test('ignores an error reported after a root was closed', async () => {
  const rootsListener = vi.fn();
  directoryWatcher.onRootsChange(rootsListener);
  const watch = directoryWatcher.watch(root, () => {});
  await vi.waitFor(() => expect(directoryWatcher.roots()).toEqual([{ root, mode: 'notify' }]));
  watch.close();
  await vi.waitFor(() => expect(unsubscribe).toHaveBeenCalledTimes(1));

  callback?.(new Error('boom'), []);

  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(unsubscribe).toHaveBeenCalledTimes(1);
  expect(console.error).not.toHaveBeenCalled();
  expect(rootsListener).toHaveBeenCalledTimes(2);
});

test('drops a subscription that reported an error before it was established', async () => {
  subscribe.mockImplementation(async (_dir, fn) => {
    fn(new Error('boom'), []);
    return { unsubscribe };
  });

  directoryWatcher.watch(root, () => {});

  await vi.waitFor(() => expect(directoryWatcher.roots()).toEqual([{ root, mode: 'poll', reason: 'other' }]));
  await vi.waitFor(() => expect(unsubscribe).toHaveBeenCalledTimes(1));
});

test('unsubscribes a root closed before its subscription was established', async () => {
  let establish: (() => void) | undefined;
  subscribe.mockImplementation(async () => {
    await new Promise<void>((resolve) => {
      establish = resolve;
    });
    return { unsubscribe };
  });
  const rootsListener = vi.fn();
  directoryWatcher.onRootsChange(rootsListener);
  const watch = directoryWatcher.watch(root, () => {});
  await vi.waitFor(() => expect(establish).toBeDefined());

  watch.close();
  establish?.();

  await vi.waitFor(() => expect(unsubscribe).toHaveBeenCalledTimes(1));
  expect(directoryWatcher.roots()).toEqual([]);
  expect(rootsListener).not.toHaveBeenCalled();
});
