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

test('calls observer every poll interval without notification', () => {
  const observer = vi.fn();
  new ProjectSettingsStore(watcher, () => POLL_INTERVAL).observe('/workspace', observer);

  vi.advanceTimersByTime(POLL_INTERVAL * 2);

  expect(observer).toHaveBeenCalledTimes(2);
});

test('stops polling once closed', () => {
  const observer = vi.fn();
  const observation = new ProjectSettingsStore(watcher, () => POLL_INTERVAL).observe('/workspace', observer);

  observation.close();
  vi.advanceTimersByTime(POLL_INTERVAL * 2);

  expect(observer).not.toHaveBeenCalled();
});
