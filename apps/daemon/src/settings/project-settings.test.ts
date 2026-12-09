import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { DirectoryWatcher } from '../directory-watcher';
import { ProjectSettingsStore } from './project-settings';

const POLL_INTERVAL = 5000;

const watcher = {
  watch: () => ({ ready: Promise.resolve(), close: () => {} }),
  refresh: () => {},
} as unknown as DirectoryWatcher;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test('calls listener every poll interval without notification', () => {
  const listener = vi.fn();
  new ProjectSettingsStore(watcher, () => POLL_INTERVAL).onChange('/workspace', listener);

  vi.advanceTimersByTime(POLL_INTERVAL * 2);

  expect(listener).toHaveBeenCalledTimes(2);
});

test('stops polling once closed', () => {
  const listener = vi.fn();
  const subscription = new ProjectSettingsStore(watcher, () => POLL_INTERVAL).onChange('/workspace', listener);

  subscription.close();
  vi.advanceTimersByTime(POLL_INTERVAL * 2);

  expect(listener).not.toHaveBeenCalled();
});
