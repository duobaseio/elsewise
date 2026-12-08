import { DEFAULT_DAEMON_SETTINGS } from '@elsewise/daemon-plugin';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { DaemonManager } from './daemon-manager';

const CHANGED = { ...DEFAULT_DAEMON_SETTINGS, terminal: { ...DEFAULT_DAEMON_SETTINGS.terminal, scrollback: 7 } };

afterEach(() => {
  vi.restoreAllMocks();
});

describe('onSettingsChange', () => {
  test('calls listener with each new settings', () => {
    const daemon = new DaemonManager(DEFAULT_DAEMON_SETTINGS);
    const listener = vi.fn();
    daemon.onSettingsChange(listener);
    daemon.settings = CHANGED;
    daemon.settings = DEFAULT_DAEMON_SETTINGS;

    expect(listener.mock.calls).toEqual([[CHANGED], [DEFAULT_DAEMON_SETTINGS]]);
  });

  test('calls listener after settings are replaced', () => {
    const daemon = new DaemonManager(DEFAULT_DAEMON_SETTINGS);
    const seen: number[] = [];
    daemon.onSettingsChange(() => seen.push(daemon.settings.terminal.scrollback));
    daemon.settings = CHANGED;

    expect(seen).toEqual([7]);
  });

  test('stops once disposed', () => {
    const daemon = new DaemonManager(DEFAULT_DAEMON_SETTINGS);
    const listener = vi.fn();
    void daemon.onSettingsChange(listener)();
    daemon.settings = CHANGED;

    expect(listener).not.toHaveBeenCalled();
  });

  test('logs throwing listener and continues', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const daemon = new DaemonManager(DEFAULT_DAEMON_SETTINGS);
    const second = vi.fn();
    daemon.onSettingsChange(() => {
      throw new Error('broken');
    });
    daemon.onSettingsChange(second);

    daemon.settings = CHANGED;

    expect(second.mock.calls).toEqual([[CHANGED]]);
    expect(error).toHaveBeenCalledOnce();
  });
});
