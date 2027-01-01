import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { DaemonManager } from '@/daemon/daemon-manager';
import { DaemonsManager, daemonQuery } from '@/daemon/daemons-manager';
import { PluginSettingsManager } from '@/settings/plugin-settings-manager';

const DAEMONS = new DaemonsManager(new QueryClient());
const PROJECT = { daemon: 'local', project: 'p' };

function bridge() {
  const settings = {
    pluginFrontend: vi.fn(async () => ({ greeting: 'hi' })),
    setPluginFrontend: vi.fn(async () => {}),
    pluginUserProject: vi.fn(async () => ({ greeting: 'hello' })),
    setPluginUserProject: vi.fn(async () => {}),
  };
  vi.stubGlobal('window', { bridge: { settings } });
  return settings;
}

// Returns settings over a connected `local` daemon, and the daemon.
function connected() {
  const daemon = {
    pluginSettings: vi.fn(async () => ({ greeting: 'hey' })),
    updatePluginSettings: vi.fn(async () => {}),
    pluginProjectSettings: vi.fn(async () => ({ greeting: 'yo' })),
    updatePluginProjectSettings: vi.fn(async () => {}),
  };
  const client = new QueryClient();
  client.setQueryData(daemonQuery('local').queryKey, daemon as unknown as DaemonManager);
  return { daemon, settings: new PluginSettingsManager(new DaemonsManager(client)) };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('frontend', () => {
  test('returns and sets by plugin id', async () => {
    const stored = bridge();
    const settings = new PluginSettingsManager(DAEMONS);

    expect(await settings.frontend('@acme/hello')).toEqual({ greeting: 'hi' });
    expect(stored.pluginFrontend.mock.calls).toEqual([['@acme/hello']]);
    await settings.setFrontend('@acme/hello', { greeting: 'bye' });

    expect(stored.setPluginFrontend.mock.calls).toEqual([['@acme/hello', { greeting: 'bye' }]]);
  });
});

describe('onFrontendChange', () => {
  test('calls listener after set', async () => {
    const stored = bridge();
    const settings = new PluginSettingsManager(DAEMONS);
    const listener = vi.fn(() => expect(stored.setPluginFrontend).toHaveBeenCalledOnce());
    settings.onFrontendChange(listener);

    await settings.setFrontend('@acme/hello', { greeting: 'bye' });

    expect(listener.mock.calls).toEqual([['@acme/hello', { greeting: 'bye' }]]);
  });

  test('skips listener when unchanged', async () => {
    bridge();
    const settings = new PluginSettingsManager(DAEMONS);
    const listener = vi.fn();
    settings.onFrontendChange(listener);

    await settings.setFrontend('@acme/hello', { greeting: 'hi' });

    expect(listener).not.toHaveBeenCalled();
  });

  test('stops calling listener on dispose', async () => {
    bridge();
    const settings = new PluginSettingsManager(DAEMONS);
    const listener = vi.fn();
    settings.onFrontendChange(listener)();

    await settings.setFrontend('@acme/hello', { greeting: 'bye' });

    expect(listener).not.toHaveBeenCalled();
  });
});

describe('userProject', () => {
  test('returns and sets by plugin id and project', async () => {
    const stored = bridge();
    const settings = new PluginSettingsManager(DAEMONS);

    expect(await settings.userProject('@acme/hello', PROJECT)).toEqual({ greeting: 'hello' });
    await settings.setUserProject('@acme/hello', PROJECT, { greeting: 'bye' });

    expect(stored.pluginUserProject.mock.calls).toEqual([['@acme/hello', PROJECT]]);
    expect(stored.setPluginUserProject.mock.calls).toEqual([['@acme/hello', PROJECT, { greeting: 'bye' }]]);
  });
});

describe('daemon', () => {
  test('returns and updates by plugin id and daemon', async () => {
    const { daemon, settings } = connected();
    const updates = [{ path: ['greeting'], value: 'bye' }];

    expect(await settings.daemon('@acme/hello', 'local')).toEqual({ greeting: 'hey' });
    await settings.updateDaemon('@acme/hello', 'local', updates);

    expect(daemon.pluginSettings.mock.calls).toEqual([['@acme/hello']]);
    expect(daemon.updatePluginSettings.mock.calls).toEqual([['@acme/hello', updates]]);
  });
});

describe('project', () => {
  test('returns and updates by plugin id and workspace', async () => {
    const { daemon, settings } = connected();
    const workspace = { ...PROJECT, workspace: 'w' };
    const updates = [{ path: ['greeting'], value: undefined }];

    expect(await settings.project('@acme/hello', workspace)).toEqual({ greeting: 'yo' });
    await settings.updateProject('@acme/hello', workspace, updates);

    expect(daemon.pluginProjectSettings.mock.calls).toEqual([['@acme/hello', 'p', 'w']]);
    expect(daemon.updatePluginProjectSettings.mock.calls).toEqual([['@acme/hello', 'p', 'w', updates]]);
  });
});
