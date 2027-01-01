import { APPLICATION_SCOPE } from '@elsewise/core';
import {
  type DaemonSettings,
  DEFAULT_DAEMON_SETTINGS,
  DEFAULT_FRONTEND_SETTINGS,
  type FrontendSettings,
  type LocalSettingsPanel,
  type RemoteSettingsPanel,
  type UserProjectSettings,
} from '@elsewise/frontend-plugin';
import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { DaemonManager } from '@/daemon/daemon-manager';
import { DaemonsManager, daemonQuery } from '@/daemon/daemons-manager';
import { SettingsManager } from '@/settings/settings-manager';

const DAEMONS = new DaemonsManager(new QueryClient());

function localPanel(id: string, inside?: string): LocalSettingsPanel {
  return { scope: 'local', id, label: id, in: inside, terms: {}, component: () => null };
}

function remotePanel(id: string, inside?: string): RemoteSettingsPanel {
  return { scope: 'remote', id, label: id, in: inside, terms: {}, component: () => null };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('add', () => {
  test('appends after defaults, omitting default ids', () => {
    const settings = new SettingsManager(DAEMONS, [localPanel('a')]);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const b = localPanel('b');
    settings.add(APPLICATION_SCOPE, [localPanel('a'), b]);

    expect(settings.localPanels.peek().map((panel) => panel.id)).toEqual(['a', 'b']);
    expect(settings.localPanels.peek()[1]).toBe(b);
  });

  test('appends panels until disposed', async () => {
    const settings = new SettingsManager(DAEMONS);
    const first = [localPanel('a')];
    const second = [localPanel('b')];
    const scope = APPLICATION_SCOPE.child();
    settings.add(scope, first);
    settings.add(APPLICATION_SCOPE, second);

    expect(settings.localPanels.peek()).toEqual([...first, ...second]);

    scope.dispose();

    expect(settings.localPanels.peek()).toEqual(second);
  });

  test('omits existing id, warning', () => {
    const settings = new SettingsManager(DAEMONS);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const a = localPanel('a');
    settings.add(APPLICATION_SCOPE, [a]);
    settings.add(APPLICATION_SCOPE, [localPanel('a'), localPanel('b')]);

    expect(settings.localPanels.peek().map((panel) => panel.id)).toEqual(['a', 'b']);
    expect(settings.localPanels.peek()[0]).toBe(a);
    expect(warn).toHaveBeenCalledWith('Settings panel a already exists');
  });

  test('frees disposed id', async () => {
    const settings = new SettingsManager(DAEMONS);
    const scope = APPLICATION_SCOPE.child();
    settings.add(scope, [localPanel('a')]);
    scope.dispose();
    const again = localPanel('a');
    settings.add(APPLICATION_SCOPE, [again]);

    expect(settings.localPanels.peek()).toEqual([again]);
  });

  test('accepts top-level panel or panel in earlier panel', () => {
    const settings = new SettingsManager(DAEMONS, [localPanel('a')]);
    settings.add(APPLICATION_SCOPE, [localPanel('b'), localPanel('c', 'a'), localPanel('d', 'b')]);

    expect(settings.localPanels.peek().map((panel) => panel.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  test('omits panel in unknown panel, warning', () => {
    const settings = new SettingsManager(DAEMONS);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    settings.add(APPLICATION_SCOPE, [localPanel('a', 'missing')]);

    expect(settings.localPanels.peek()).toEqual([]);
    expect(warn).toHaveBeenCalledWith('Settings panel a is in unknown panel missing');
  });

  test('omits panel in nested panel, warning', () => {
    const settings = new SettingsManager(DAEMONS, [localPanel('a'), localPanel('b', 'a')]);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    settings.add(APPLICATION_SCOPE, [localPanel('c', 'b')]);

    expect(settings.localPanels.peek().map((panel) => panel.id)).toEqual(['a', 'b']);
    expect(warn).toHaveBeenCalledWith('Settings panel c is in b, which is itself in a panel');
  });

  test('separates panels by scope', () => {
    const settings = new SettingsManager(DAEMONS, [localPanel('a')]);
    const b = remotePanel('b');
    settings.add(APPLICATION_SCOPE, [b, localPanel('c')]);

    expect(settings.localPanels.peek().map((panel) => panel.id)).toEqual(['a', 'c']);
    expect(settings.remotePanels.peek()).toEqual([b]);
  });

  test('omits existing id of other scope, warning', () => {
    const settings = new SettingsManager(DAEMONS, [localPanel('a')]);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    settings.add(APPLICATION_SCOPE, [remotePanel('a')]);

    expect(settings.remotePanels.peek()).toEqual([]);
    expect(warn).toHaveBeenCalledWith('Settings panel a already exists');
  });

  test('omits panel in panel of other scope, warning', () => {
    const settings = new SettingsManager(DAEMONS, [localPanel('a')]);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    settings.add(APPLICATION_SCOPE, [remotePanel('b', 'a')]);

    expect(settings.remotePanels.peek()).toEqual([]);
    expect(warn).toHaveBeenCalledWith('Settings panel b is remote, but a is local');
  });

  test('removes panels in disposed panel', async () => {
    const settings = new SettingsManager(DAEMONS);
    const scope = APPLICATION_SCOPE.child();
    settings.add(scope, [localPanel('a')]);
    settings.add(APPLICATION_SCOPE, [localPanel('b', 'a'), localPanel('c')]);
    scope.dispose();

    expect(settings.localPanels.peek().map((panel) => panel.id)).toEqual(['c']);

    settings.add(APPLICATION_SCOPE, [localPanel('a')]);

    expect(settings.localPanels.peek().map((panel) => panel.id)).toEqual(['c', 'a']);
  });

  test('calls listener with panels on add and dispose', async () => {
    const settings = new SettingsManager(DAEMONS);
    const listener = vi.fn();
    settings.localPanels.watchUnscoped(listener);
    const scope = APPLICATION_SCOPE.child();
    const a = localPanel('a');
    settings.add(scope, [a]);
    scope.dispose();

    expect(listener.mock.calls).toEqual([[[a]], [[]]]);
  });

  test('adds nothing in disposed scope', async () => {
    const scope = APPLICATION_SCOPE.child();
    scope.dispose();

    const settings = new SettingsManager(DAEMONS);
    settings.add(scope, [localPanel('a')]);

    expect(settings.localPanels.peek()).toEqual([]);
  });
});

describe('addLanguagePreviews', () => {
  test('keys previews by language, later addition replacing earlier', async () => {
    const settings = new SettingsManager(DAEMONS);
    settings.addLanguagePreviews(APPLICATION_SCOPE, [
      { language: 'a', path: 'a.toy', code: 'first' },
      { language: 'b', path: 'b.toy', code: 'b' },
    ]);
    const scope = APPLICATION_SCOPE.child();
    settings.addLanguagePreviews(scope, [{ language: 'a', path: 'a.toy', code: 'second' }]);

    expect(settings.previews.peek()).toEqual({
      a: { language: 'a', path: 'a.toy', code: 'second' },
      b: { language: 'b', path: 'b.toy', code: 'b' },
    });

    scope.dispose();

    expect(settings.previews.peek().a).toEqual({ language: 'a', path: 'a.toy', code: 'first' });
  });

  test('keys preview by name language is listed as', () => {
    const settings = new SettingsManager(DAEMONS);
    settings.addLanguagePreviews(APPLICATION_SCOPE, [{ language: 'JSX', path: 'a.jsx', code: 'a' }]);

    expect(Object.keys(settings.previews.peek())).toEqual(['JavaScript']);
  });

  test('calls listener with previews on add and dispose', async () => {
    const settings = new SettingsManager(DAEMONS);
    const listener = vi.fn();
    settings.previews.watchUnscoped(listener);
    const scope = APPLICATION_SCOPE.child();
    const a = { language: 'a', path: 'a.toy', code: 'a' };
    settings.addLanguagePreviews(scope, [a]);
    scope.dispose();

    expect(listener.mock.calls).toEqual([[{ a }], [{}]]);
  });

  test('adds nothing in disposed scope', async () => {
    const scope = APPLICATION_SCOPE.child();
    scope.dispose();

    const settings = new SettingsManager(DAEMONS);
    settings.addLanguagePreviews(scope, [{ language: 'a', path: 'a.toy', code: 'a' }]);

    expect(settings.previews.peek()).toEqual({});
  });
});

const MINE: FrontendSettings = { ...DEFAULT_FRONTEND_SETTINGS, keymap: { source: 'user', id: 'mine' } };

describe('frontend', () => {
  test('holds given settings', () => {
    expect(new SettingsManager(DAEMONS, [], MINE).frontend.peek()).toBe(MINE);
  });
});

describe('updateFrontend', () => {
  function bridge(setFrontend = vi.fn(async () => {})) {
    vi.stubGlobal('window', { bridge: { settings: { setFrontend } } });
    return setFrontend;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('replaces settings with what update returns for them', () => {
    bridge();
    const settings = new SettingsManager(DAEMONS);
    const update = vi.fn(() => MINE);

    settings.updateFrontend(update);

    expect(update).toHaveBeenCalledWith(DEFAULT_FRONTEND_SETTINGS);
    expect(settings.frontend.peek()).toBe(MINE);
  });

  test('saves settings', () => {
    const setFrontend = bridge();
    const settings = new SettingsManager(DAEMONS);

    settings.updateFrontend(() => MINE);

    expect(setFrontend).toHaveBeenCalledExactlyOnceWith(MINE);
  });

  test('keeps settings whose save fails', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    bridge(vi.fn(async () => Promise.reject(new Error('disk full'))));
    const settings = new SettingsManager(DAEMONS);

    settings.updateFrontend(() => MINE);

    await vi.waitFor(() => expect(error).toHaveBeenCalled());
    expect(settings.frontend.peek()).toBe(MINE);
    error.mockRestore();
  });

  test('replaces settings without bridge', () => {
    vi.stubGlobal('window', {});
    const settings = new SettingsManager(DAEMONS);

    settings.updateFrontend(() => MINE);

    expect(settings.frontend.peek()).toBe(MINE);
  });

  test('calls listener with each new settings', () => {
    bridge();
    const settings = new SettingsManager(DAEMONS);
    const listener = vi.fn();
    settings.frontend.watchUnscoped(listener);
    settings.updateFrontend(() => MINE);
    settings.updateFrontend(() => DEFAULT_FRONTEND_SETTINGS);

    expect(listener.mock.calls).toEqual([[MINE], [DEFAULT_FRONTEND_SETTINGS]]);
  });
});

describe('plugin settings', () => {
  const PROJECT = { daemon: 'local', project: 'p' };

  function bridge() {
    const settings = {
      pluginFrontend: vi.fn(async () => ({ greeting: 'hi' })),
      setPluginFrontend: vi.fn(async () => {}),
      userProject: vi.fn(async () => ({ fileTree: { hidden: ['dist/'] } })),
      pluginUserProject: vi.fn(async () => ({ greeting: 'hello' })),
      setPluginUserProject: vi.fn(async () => {}),
    };
    vi.stubGlobal('window', { bridge: { settings } });
    return settings;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('returns and sets by plugin id', async () => {
    const stored = bridge();
    const settings = new SettingsManager(DAEMONS);

    expect(await settings.pluginFrontend('@acme/hello')).toEqual({ greeting: 'hi' });
    expect(stored.pluginFrontend.mock.calls).toEqual([['@acme/hello']]);
    await settings.setPluginFrontend('@acme/hello', { greeting: 'bye' });

    expect(stored.setPluginFrontend.mock.calls).toEqual([['@acme/hello', { greeting: 'bye' }]]);
  });

  test('calls plugin frontend listener after set', async () => {
    const stored = bridge();
    const settings = new SettingsManager(DAEMONS);
    const listener = vi.fn(() => expect(stored.setPluginFrontend).toHaveBeenCalledOnce());
    settings.onPluginFrontendChange(listener);

    await settings.setPluginFrontend('@acme/hello', { greeting: 'bye' });

    expect(listener.mock.calls).toEqual([['@acme/hello', { greeting: 'bye' }]]);
  });

  test('skips plugin frontend listener when unchanged', async () => {
    bridge();
    const settings = new SettingsManager(DAEMONS);
    const listener = vi.fn();
    settings.onPluginFrontendChange(listener);

    await settings.setPluginFrontend('@acme/hello', { greeting: 'hi' });

    expect(listener).not.toHaveBeenCalled();
  });

  test('stops calling plugin frontend listener on dispose', async () => {
    bridge();
    const settings = new SettingsManager(DAEMONS);
    const listener = vi.fn();
    settings.onPluginFrontendChange(listener)();

    await settings.setPluginFrontend('@acme/hello', { greeting: 'bye' });

    expect(listener).not.toHaveBeenCalled();
  });

  test('returns and sets user project by plugin id and project', async () => {
    const stored = bridge();
    const settings = new SettingsManager(DAEMONS);

    expect(await settings.pluginUserProject('@acme/hello', PROJECT)).toEqual({ greeting: 'hello' });
    await settings.setPluginUserProject('@acme/hello', PROJECT, { greeting: 'bye' });

    expect(stored.pluginUserProject.mock.calls).toEqual([['@acme/hello', PROJECT]]);
    expect(stored.setPluginUserProject.mock.calls).toEqual([['@acme/hello', PROJECT, { greeting: 'bye' }]]);
  });

  // Returns settings over a connected `local` daemon, and the daemon.
  function connected() {
    const daemon = {
      settings: { ...DEFAULT_DAEMON_SETTINGS },
      pluginSettings: vi.fn(async () => ({ greeting: 'hey' })),
      updatePluginSettings: vi.fn(async () => {}),
      projectSettings: vi.fn(async () => ({ fileTree: { hidden: ['out/'] } })),
      pluginProjectSettings: vi.fn(async () => ({ greeting: 'yo' })),
      updatePluginProjectSettings: vi.fn(async () => {}),
    };
    const client = new QueryClient();
    client.setQueryData(daemonQuery('local').queryKey, daemon as unknown as DaemonManager);
    return { daemon, settings: new SettingsManager(new DaemonsManager(client)) };
  }

  test('returns user project by project', async () => {
    const stored = bridge();
    const settings = new SettingsManager(DAEMONS);

    expect(await settings.userProject(PROJECT)).toEqual({ fileTree: { hidden: ['dist/'] } });
    expect(stored.userProject.mock.calls).toEqual([[PROJECT]]);
  });

  test('returns project by workspace', async () => {
    const { daemon, settings } = connected();

    expect(await settings.project({ ...PROJECT, workspace: 'w' })).toEqual({
      fileTree: { hidden: ['out/'] },
    });
    expect(daemon.projectSettings.mock.calls).toEqual([['p', 'w']]);
  });

  test('returns daemon settings by daemon id', async () => {
    const { daemon, settings } = connected();

    expect(await settings.daemon('local')).toBe(daemon.settings);
  });

  test('returns and updates daemon by plugin id and daemon', async () => {
    const { daemon, settings } = connected();
    const updates = [{ path: ['greeting'], value: 'bye' }];

    expect(await settings.pluginDaemon('@acme/hello', 'local')).toEqual({ greeting: 'hey' });
    await settings.updatePluginDaemon('@acme/hello', 'local', updates);

    expect(daemon.pluginSettings.mock.calls).toEqual([['@acme/hello']]);
    expect(daemon.updatePluginSettings.mock.calls).toEqual([['@acme/hello', updates]]);
  });

  test('returns and updates project by plugin id and workspace', async () => {
    const { daemon, settings } = connected();
    const workspace = { ...PROJECT, workspace: 'w' };
    const updates = [{ path: ['greeting'], value: undefined }];

    expect(await settings.pluginProject('@acme/hello', workspace)).toEqual({ greeting: 'yo' });
    await settings.updatePluginProject('@acme/hello', workspace, updates);

    expect(daemon.pluginProjectSettings.mock.calls).toEqual([['@acme/hello', 'p', 'w']]);
    expect(daemon.updatePluginProjectSettings.mock.calls).toEqual([['@acme/hello', 'p', 'w', updates]]);
  });
});

describe('resolvedFrontend', () => {
  const WORKSPACE = { daemon: 'local', project: 'p', workspace: 'w' };

  // Returns settings over a connected `local` daemon and a bridge, and the daemon.
  function stored(user: UserProjectSettings) {
    const daemon = { projectSettings: vi.fn(async () => ({ fileTree: { hidden: ['out/'] } })) };
    const client = new QueryClient();
    client.setQueryData(daemonQuery('local').queryKey, daemon as unknown as DaemonManager);
    vi.stubGlobal('window', { bridge: { settings: { userProject: vi.fn(async () => user) } } });
    return { daemon, settings: new SettingsManager(new DaemonsManager(client)) };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('takes user project setting over project', async () => {
    const { settings } = stored({ fileTree: { hidden: ['dist/'] } });

    expect((await settings.resolvedFrontend(WORKSPACE)).fileTree.hidden).toEqual(['dist/']);
  });

  test('takes project setting over frontend', async () => {
    const { settings } = stored({});

    expect((await settings.resolvedFrontend(WORKSPACE)).fileTree.hidden).toEqual(['out/']);
  });

  test('rejects for unknown workspace', async () => {
    const { daemon, settings } = stored({});
    daemon.projectSettings.mockRejectedValue(new Error('Workspace w does not exist'));

    await expect(settings.resolvedFrontend(WORKSPACE)).rejects.toThrow('Workspace w does not exist');
  });
});

describe('onDaemonChange', () => {
  // Returns settings over a connected `local` daemon, its listeners, and a function that changes its settings.
  function connected() {
    const listeners = new Set<() => void>();
    const daemon = {
      settings: DEFAULT_DAEMON_SETTINGS,
      onSettingsChange: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    const client = new QueryClient();
    client.setQueryData(daemonQuery('local').queryKey, daemon as unknown as DaemonManager);
    function change(settings: DaemonSettings) {
      daemon.settings = settings;
      for (const listener of listeners) {
        listener();
      }
    }
    return { listeners, change, settings: new SettingsManager(new DaemonsManager(client)) };
  }

  test('calls listener with local and new settings', async () => {
    const { listeners, change, settings } = connected();
    const listener = vi.fn();
    settings.onDaemonChange(listener);
    await vi.waitFor(() => expect(listeners.size).toBe(1));
    const changed = structuredClone(DEFAULT_DAEMON_SETTINGS);
    change(changed);

    expect(listener.mock.calls).toEqual([['local', changed]]);
    expect(listener.mock.calls[0]?.[1]).toBe(changed);
  });

  test('stops on dispose', async () => {
    const { listeners, change, settings } = connected();
    const listener = vi.fn();
    const dispose = settings.onDaemonChange(listener);
    await vi.waitFor(() => expect(listeners.size).toBe(1));
    dispose();
    change(structuredClone(DEFAULT_DAEMON_SETTINGS));

    expect(listener).not.toHaveBeenCalled();
  });

  test('never listens when disposed before connecting', async () => {
    const { listeners, settings } = connected();
    settings.onDaemonChange(vi.fn())();
    await new Promise((resolve) => setTimeout(resolve));

    expect(listeners.size).toBe(0);
  });

  test('logs missing daemon', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const settings = new SettingsManager(DAEMONS);
    const listener = vi.fn();
    settings.onDaemonChange(listener);

    await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());
    expect(error.mock.calls[0]?.[0]).toBe('Listening to the settings of the local daemon failed');
    expect(listener).not.toHaveBeenCalled();
  });
});
