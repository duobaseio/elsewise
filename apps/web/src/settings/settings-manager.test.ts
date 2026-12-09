import { APPLICATION_SCOPE } from '@elsewise/core';
import {
  DEFAULT_DAEMON_SETTINGS,
  DEFAULT_FRONTEND_SETTINGS,
  type FrontendSettings,
  type LocalSettingsPanel,
  type RemoteSettingsPanel,
} from '@elsewise/frontend-plugin';
import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Daemon } from '@/daemon/daemon';
import { DaemonStore, daemonQuery } from '@/daemon/daemon-store';
import { SettingsManager } from '@/settings/settings-manager';

const DAEMONS = new DaemonStore(new QueryClient());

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

    expect(settings.localPanels.map((panel) => panel.id)).toEqual(['a', 'b']);
    expect(settings.localPanels[1]).toBe(b);
  });

  test('appends panels until disposed', async () => {
    const settings = new SettingsManager(DAEMONS);
    const first = [localPanel('a')];
    const second = [localPanel('b')];
    const scope = APPLICATION_SCOPE.child();
    settings.add(scope, first);
    settings.add(APPLICATION_SCOPE, second);

    expect(settings.localPanels).toEqual([...first, ...second]);

    await scope.dispose();

    expect(settings.localPanels).toEqual(second);
  });

  test('omits existing id, warning', () => {
    const settings = new SettingsManager(DAEMONS);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const a = localPanel('a');
    settings.add(APPLICATION_SCOPE, [a]);
    settings.add(APPLICATION_SCOPE, [localPanel('a'), localPanel('b')]);

    expect(settings.localPanels.map((panel) => panel.id)).toEqual(['a', 'b']);
    expect(settings.localPanels[0]).toBe(a);
    expect(warn).toHaveBeenCalledWith('Settings panel a already exists');
  });

  test('frees disposed id', async () => {
    const settings = new SettingsManager(DAEMONS);
    const scope = APPLICATION_SCOPE.child();
    settings.add(scope, [localPanel('a')]);
    await scope.dispose();
    const again = localPanel('a');
    settings.add(APPLICATION_SCOPE, [again]);

    expect(settings.localPanels).toEqual([again]);
  });

  test('accepts top-level panel or panel in earlier panel', () => {
    const settings = new SettingsManager(DAEMONS, [localPanel('a')]);
    settings.add(APPLICATION_SCOPE, [localPanel('b'), localPanel('c', 'a'), localPanel('d', 'b')]);

    expect(settings.localPanels.map((panel) => panel.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  test('omits panel in unknown panel, warning', () => {
    const settings = new SettingsManager(DAEMONS);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    settings.add(APPLICATION_SCOPE, [localPanel('a', 'missing')]);

    expect(settings.localPanels).toEqual([]);
    expect(warn).toHaveBeenCalledWith('Settings panel a is in unknown panel missing');
  });

  test('omits panel in nested panel, warning', () => {
    const settings = new SettingsManager(DAEMONS, [localPanel('a'), localPanel('b', 'a')]);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    settings.add(APPLICATION_SCOPE, [localPanel('c', 'b')]);

    expect(settings.localPanels.map((panel) => panel.id)).toEqual(['a', 'b']);
    expect(warn).toHaveBeenCalledWith('Settings panel c is in b, which is itself in a panel');
  });

  test('separates panels by scope', () => {
    const settings = new SettingsManager(DAEMONS, [localPanel('a')]);
    const b = remotePanel('b');
    settings.add(APPLICATION_SCOPE, [b, localPanel('c')]);

    expect(settings.localPanels.map((panel) => panel.id)).toEqual(['a', 'c']);
    expect(settings.remotePanels).toEqual([b]);
  });

  test('omits existing id of other scope, warning', () => {
    const settings = new SettingsManager(DAEMONS, [localPanel('a')]);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    settings.add(APPLICATION_SCOPE, [remotePanel('a')]);

    expect(settings.remotePanels).toEqual([]);
    expect(warn).toHaveBeenCalledWith('Settings panel a already exists');
  });

  test('omits panel in panel of other scope, warning', () => {
    const settings = new SettingsManager(DAEMONS, [localPanel('a')]);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    settings.add(APPLICATION_SCOPE, [remotePanel('b', 'a')]);

    expect(settings.remotePanels).toEqual([]);
    expect(warn).toHaveBeenCalledWith('Settings panel b is remote, but a is local');
  });

  test('removes panels in disposed panel', async () => {
    const settings = new SettingsManager(DAEMONS);
    const scope = APPLICATION_SCOPE.child();
    settings.add(scope, [localPanel('a')]);
    settings.add(APPLICATION_SCOPE, [localPanel('b', 'a'), localPanel('c')]);
    await scope.dispose();

    expect(settings.localPanels.map((panel) => panel.id)).toEqual(['c']);

    settings.add(APPLICATION_SCOPE, [localPanel('a')]);

    expect(settings.localPanels.map((panel) => panel.id)).toEqual(['c', 'a']);
  });

  test('notifies on add and dispose', async () => {
    const settings = new SettingsManager(DAEMONS);
    const listener = vi.fn();
    settings.onChange(listener);
    const scope = APPLICATION_SCOPE.child();
    settings.add(scope, [localPanel('a')]);
    await scope.dispose();

    expect(listener).toHaveBeenCalledTimes(2);
  });

  test('adds nothing in disposed scope', async () => {
    const scope = APPLICATION_SCOPE.child();
    await scope.dispose();

    const settings = new SettingsManager(DAEMONS);
    settings.add(scope, [localPanel('a')]);

    expect(settings.localPanels).toEqual([]);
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

    expect(settings.previews).toEqual({
      a: { language: 'a', path: 'a.toy', code: 'second' },
      b: { language: 'b', path: 'b.toy', code: 'b' },
    });

    await scope.dispose();

    expect(settings.previews.a).toEqual({ language: 'a', path: 'a.toy', code: 'first' });
  });

  test('keys preview by name language is listed as', () => {
    const settings = new SettingsManager(DAEMONS);
    settings.addLanguagePreviews(APPLICATION_SCOPE, [{ language: 'JSX', path: 'a.jsx', code: 'a' }]);

    expect(Object.keys(settings.previews)).toEqual(['JavaScript']);
  });

  test('notifies on addition and disposal', async () => {
    const settings = new SettingsManager(DAEMONS);
    const listener = vi.fn();
    settings.onChange(listener);
    const scope = APPLICATION_SCOPE.child();
    settings.addLanguagePreviews(scope, [{ language: 'a', path: 'a.toy', code: 'a' }]);
    await scope.dispose();

    expect(listener).toHaveBeenCalledTimes(2);
  });

  test('adds nothing in disposed scope', async () => {
    const scope = APPLICATION_SCOPE.child();
    await scope.dispose();

    const settings = new SettingsManager(DAEMONS);
    settings.addLanguagePreviews(scope, [{ language: 'a', path: 'a.toy', code: 'a' }]);

    expect(settings.previews).toEqual({});
  });
});

const MINE: FrontendSettings = { ...DEFAULT_FRONTEND_SETTINGS, keymap: { source: 'user', id: 'mine' } };

describe('frontend', () => {
  test('holds frozen copy', () => {
    const settings = new SettingsManager(DAEMONS, [], MINE);

    expect(settings.frontend).not.toBe(MINE);
    expect(settings.frontend).toEqual(MINE);
    expect(Object.isFrozen(settings.frontend.editor.visualGuides)).toBe(true);
    expect(Object.isFrozen(MINE)).toBe(false);
  });
});

describe('onFrontendChange', () => {
  test('calls listener with each new settings', () => {
    const settings = new SettingsManager(DAEMONS);
    const listener = vi.fn();
    settings.onFrontendChange(listener);
    settings.frontend = MINE;
    settings.frontend = DEFAULT_FRONTEND_SETTINGS;

    expect(listener.mock.calls).toEqual([[MINE], [DEFAULT_FRONTEND_SETTINGS]]);
  });

  test('ignores unchanged settings', () => {
    const settings = new SettingsManager(DAEMONS, [], MINE);
    const listener = vi.fn();
    settings.onFrontendChange(listener);
    settings.frontend = MINE;

    expect(listener).not.toHaveBeenCalled();
  });

  test('stops once disposed', () => {
    const settings = new SettingsManager(DAEMONS);
    const listener = vi.fn();
    settings.onFrontendChange(listener)();
    settings.frontend = MINE;

    expect(listener).not.toHaveBeenCalled();
  });

  test('logs throwing listener and continues', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const settings = new SettingsManager(DAEMONS);
    const second = vi.fn();
    settings.onFrontendChange(() => {
      throw new Error('broken');
    });
    settings.onFrontendChange(second);

    settings.frontend = MINE;

    expect(second.mock.calls).toEqual([[MINE]]);
    expect(error).toHaveBeenCalledOnce();
  });
});

describe('plugin settings', () => {
  const PROJECT = { daemon: 'local', project: 'p' };

  function bridge() {
    const settings = {
      loadPluginSettings: vi.fn(async () => ({ greeting: 'hi' })),
      savePluginSettings: vi.fn(async () => {}),
      loadUserProject: vi.fn(async () => ({ fileTree: { hidden: ['dist/'] } })),
      loadPluginUserProjectSettings: vi.fn(async () => ({ greeting: 'hello' })),
      savePluginUserProjectSettings: vi.fn(async () => {}),
    };
    vi.stubGlobal('window', { bridge: { settings } });
    return settings;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('loads and saves by plugin id', async () => {
    const stored = bridge();
    const settings = new SettingsManager(DAEMONS);

    expect(await settings.loadPluginSettings('@acme/hello')).toEqual({ greeting: 'hi' });
    await settings.savePluginSettings('@acme/hello', { greeting: 'bye' });

    expect(stored.loadPluginSettings.mock.calls).toEqual([['@acme/hello']]);
    expect(stored.savePluginSettings.mock.calls).toEqual([['@acme/hello', { greeting: 'bye' }]]);
  });

  test('loads and saves user project by plugin id and project', async () => {
    const stored = bridge();
    const settings = new SettingsManager(DAEMONS);

    expect(await settings.loadPluginUserProjectSettings('@acme/hello', PROJECT)).toEqual({ greeting: 'hello' });
    await settings.savePluginUserProjectSettings('@acme/hello', PROJECT, { greeting: 'bye' });

    expect(stored.loadPluginUserProjectSettings.mock.calls).toEqual([['@acme/hello', PROJECT]]);
    expect(stored.savePluginUserProjectSettings.mock.calls).toEqual([['@acme/hello', PROJECT, { greeting: 'bye' }]]);
  });

  // Returns settings over a connected `local` daemon, and the daemon.
  function connected() {
    const daemon = {
      settings: { ...DEFAULT_DAEMON_SETTINGS },
      loadPluginSettings: vi.fn(async () => ({ greeting: 'hey' })),
      updatePluginSettings: vi.fn(async () => {}),
      loadProjectSettings: vi.fn(async () => ({ fileTree: { hidden: ['out/'] } })),
      loadPluginProjectSettings: vi.fn(async () => ({ greeting: 'yo' })),
      updatePluginProjectSettings: vi.fn(async () => {}),
    };
    const client = new QueryClient();
    client.setQueryData(daemonQuery('local').queryKey, daemon as unknown as Daemon);
    return { daemon, settings: new SettingsManager(new DaemonStore(client)) };
  }

  test('loads user project by project', async () => {
    const stored = bridge();
    const settings = new SettingsManager(DAEMONS);

    expect(await settings.loadUserProjectSettings(PROJECT)).toEqual({ fileTree: { hidden: ['dist/'] } });
    expect(stored.loadUserProject.mock.calls).toEqual([[PROJECT]]);
  });

  test('loads project by workspace', async () => {
    const { daemon, settings } = connected();

    expect(await settings.loadProjectSettings({ ...PROJECT, workspace: 'w' })).toEqual({
      fileTree: { hidden: ['out/'] },
    });
    expect(daemon.loadProjectSettings.mock.calls).toEqual([['p', 'w']]);
  });

  test('returns daemon settings by daemon id', async () => {
    const { daemon, settings } = connected();

    expect(await settings.daemon('local')).toBe(daemon.settings);
  });

  test('loads and updates daemon by plugin id and daemon', async () => {
    const { daemon, settings } = connected();
    const updates = [{ path: ['greeting'], value: 'bye' }];

    expect(await settings.loadPluginDaemonSettings('@acme/hello', 'local')).toEqual({ greeting: 'hey' });
    await settings.updatePluginDaemonSettings('@acme/hello', 'local', updates);

    expect(daemon.loadPluginSettings.mock.calls).toEqual([['@acme/hello']]);
    expect(daemon.updatePluginSettings.mock.calls).toEqual([['@acme/hello', updates]]);
  });

  test('loads and updates project by plugin id and workspace', async () => {
    const { daemon, settings } = connected();
    const workspace = { ...PROJECT, workspace: 'w' };
    const updates = [{ path: ['greeting'], value: undefined }];

    expect(await settings.loadPluginProjectSettings('@acme/hello', workspace)).toEqual({ greeting: 'yo' });
    await settings.updatePluginProjectSettings('@acme/hello', workspace, updates);

    expect(daemon.loadPluginProjectSettings.mock.calls).toEqual([['@acme/hello', 'p', 'w']]);
    expect(daemon.updatePluginProjectSettings.mock.calls).toEqual([['@acme/hello', 'p', 'w', updates]]);
  });
});
