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
import { reaction } from 'mobx';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { DaemonManager } from '@/daemon/daemon-manager';
import { DaemonsManager, daemonQuery } from '@/daemon/daemons-manager';
import { ProjectSettingsStore } from '@/settings/project-settings-store';
import { SettingsManager } from '@/settings/settings-manager';

const DAEMONS = new DaemonsManager(new QueryClient());
const PROJECTS = new ProjectSettingsStore((id) => DAEMONS.get(id));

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
    const settings = new SettingsManager(DAEMONS, PROJECTS, [localPanel('a')]);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const b = localPanel('b');
    settings.add(APPLICATION_SCOPE, [localPanel('a'), b]);

    expect(settings.localPanels.get().map((panel) => panel.id)).toEqual(['a', 'b']);
    expect(settings.localPanels.get()[1]).toBe(b);
  });

  test('appends panels until disposed', async () => {
    const settings = new SettingsManager(DAEMONS, PROJECTS);
    const first = [localPanel('a')];
    const second = [localPanel('b')];
    const scope = APPLICATION_SCOPE.child();
    settings.add(scope, first);
    settings.add(APPLICATION_SCOPE, second);

    expect(settings.localPanels.get()).toEqual([...first, ...second]);

    await scope.dispose();

    expect(settings.localPanels.get()).toEqual(second);
  });

  test('omits existing id, warning', () => {
    const settings = new SettingsManager(DAEMONS, PROJECTS);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const a = localPanel('a');
    settings.add(APPLICATION_SCOPE, [a]);
    settings.add(APPLICATION_SCOPE, [localPanel('a'), localPanel('b')]);

    expect(settings.localPanels.get().map((panel) => panel.id)).toEqual(['a', 'b']);
    expect(settings.localPanels.get()[0]).toBe(a);
    expect(warn).toHaveBeenCalledWith('Settings panel a already exists');
  });

  test('frees disposed id', async () => {
    const settings = new SettingsManager(DAEMONS, PROJECTS);
    const scope = APPLICATION_SCOPE.child();
    settings.add(scope, [localPanel('a')]);
    await scope.dispose();
    const again = localPanel('a');
    settings.add(APPLICATION_SCOPE, [again]);

    expect(settings.localPanels.get()).toEqual([again]);
  });

  test('accepts top-level panel or panel in earlier panel', () => {
    const settings = new SettingsManager(DAEMONS, PROJECTS, [localPanel('a')]);
    settings.add(APPLICATION_SCOPE, [localPanel('b'), localPanel('c', 'a'), localPanel('d', 'b')]);

    expect(settings.localPanels.get().map((panel) => panel.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  test('omits panel in unknown panel, warning', () => {
    const settings = new SettingsManager(DAEMONS, PROJECTS);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    settings.add(APPLICATION_SCOPE, [localPanel('a', 'missing')]);

    expect(settings.localPanels.get()).toEqual([]);
    expect(warn).toHaveBeenCalledWith('Settings panel a is in unknown panel missing');
  });

  test('omits panel in nested panel, warning', () => {
    const settings = new SettingsManager(DAEMONS, PROJECTS, [localPanel('a'), localPanel('b', 'a')]);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    settings.add(APPLICATION_SCOPE, [localPanel('c', 'b')]);

    expect(settings.localPanels.get().map((panel) => panel.id)).toEqual(['a', 'b']);
    expect(warn).toHaveBeenCalledWith('Settings panel c is in b, which is itself in a panel');
  });

  test('separates panels by scope', () => {
    const settings = new SettingsManager(DAEMONS, PROJECTS, [localPanel('a')]);
    const b = remotePanel('b');
    settings.add(APPLICATION_SCOPE, [b, localPanel('c')]);

    expect(settings.localPanels.get().map((panel) => panel.id)).toEqual(['a', 'c']);
    expect(settings.remotePanels.get()).toEqual([b]);
  });

  test('omits existing id of other scope, warning', () => {
    const settings = new SettingsManager(DAEMONS, PROJECTS, [localPanel('a')]);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    settings.add(APPLICATION_SCOPE, [remotePanel('a')]);

    expect(settings.remotePanels.get()).toEqual([]);
    expect(warn).toHaveBeenCalledWith('Settings panel a already exists');
  });

  test('omits panel in panel of other scope, warning', () => {
    const settings = new SettingsManager(DAEMONS, PROJECTS, [localPanel('a')]);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    settings.add(APPLICATION_SCOPE, [remotePanel('b', 'a')]);

    expect(settings.remotePanels.get()).toEqual([]);
    expect(warn).toHaveBeenCalledWith('Settings panel b is remote, but a is local');
  });

  test('removes panels in disposed panel', async () => {
    const settings = new SettingsManager(DAEMONS, PROJECTS);
    const scope = APPLICATION_SCOPE.child();
    settings.add(scope, [localPanel('a')]);
    settings.add(APPLICATION_SCOPE, [localPanel('b', 'a'), localPanel('c')]);
    await scope.dispose();

    expect(settings.localPanels.get().map((panel) => panel.id)).toEqual(['c']);

    settings.add(APPLICATION_SCOPE, [localPanel('a')]);

    expect(settings.localPanels.get().map((panel) => panel.id)).toEqual(['c', 'a']);
  });

  test('notifies on add and dispose', async () => {
    const settings = new SettingsManager(DAEMONS, PROJECTS);
    const listener = vi.fn();
    reaction(() => settings.localPanels.get(), listener);
    const scope = APPLICATION_SCOPE.child();
    settings.add(scope, [localPanel('a')]);
    await scope.dispose();

    expect(listener).toHaveBeenCalledTimes(2);
  });

  test('adds nothing in disposed scope', async () => {
    const scope = APPLICATION_SCOPE.child();
    await scope.dispose();

    const settings = new SettingsManager(DAEMONS, PROJECTS);
    settings.add(scope, [localPanel('a')]);

    expect(settings.localPanels.get()).toEqual([]);
  });
});

describe('addLanguagePreviews', () => {
  test('keys previews by language, later addition replacing earlier', async () => {
    const settings = new SettingsManager(DAEMONS, PROJECTS);
    settings.addLanguagePreviews(APPLICATION_SCOPE, [
      { language: 'a', path: 'a.toy', code: 'first' },
      { language: 'b', path: 'b.toy', code: 'b' },
    ]);
    const scope = APPLICATION_SCOPE.child();
    settings.addLanguagePreviews(scope, [{ language: 'a', path: 'a.toy', code: 'second' }]);

    expect(settings.previews.get()).toEqual({
      a: { language: 'a', path: 'a.toy', code: 'second' },
      b: { language: 'b', path: 'b.toy', code: 'b' },
    });

    await scope.dispose();

    expect(settings.previews.get().a).toEqual({ language: 'a', path: 'a.toy', code: 'first' });
  });

  test('keys preview by name language is listed as', () => {
    const settings = new SettingsManager(DAEMONS, PROJECTS);
    settings.addLanguagePreviews(APPLICATION_SCOPE, [{ language: 'JSX', path: 'a.jsx', code: 'a' }]);

    expect(Object.keys(settings.previews.get())).toEqual(['JavaScript']);
  });

  test('notifies on addition and disposal', async () => {
    const settings = new SettingsManager(DAEMONS, PROJECTS);
    const listener = vi.fn();
    reaction(() => settings.previews.get(), listener);
    const scope = APPLICATION_SCOPE.child();
    settings.addLanguagePreviews(scope, [{ language: 'a', path: 'a.toy', code: 'a' }]);
    await scope.dispose();

    expect(listener).toHaveBeenCalledTimes(2);
  });

  test('adds nothing in disposed scope', async () => {
    const scope = APPLICATION_SCOPE.child();
    await scope.dispose();

    const settings = new SettingsManager(DAEMONS, PROJECTS);
    settings.addLanguagePreviews(scope, [{ language: 'a', path: 'a.toy', code: 'a' }]);

    expect(settings.previews.get()).toEqual({});
  });
});

const MINE: FrontendSettings = { ...DEFAULT_FRONTEND_SETTINGS, keymap: { source: 'user', id: 'mine' } };

describe('setFrontend', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('calls listener with each new settings', async () => {
    const settings = new SettingsManager(DAEMONS, PROJECTS);
    const changes: FrontendSettings[] = [];
    reaction(
      () => settings.frontend.get(),
      (frontend) => changes.push(frontend),
    );
    await settings.setFrontend(MINE);
    await settings.setFrontend(DEFAULT_FRONTEND_SETTINGS);

    expect(changes).toEqual([MINE, DEFAULT_FRONTEND_SETTINGS]);
  });

  test('ignores unchanged settings', async () => {
    const settings = new SettingsManager(DAEMONS, PROJECTS, [], MINE);
    const listener = vi.fn();
    reaction(() => settings.frontend.get(), listener);
    await settings.setFrontend(structuredClone(MINE));

    expect(listener).not.toHaveBeenCalled();
  });
});

describe('userProject', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('returns user project by project', async () => {
    const userProject = vi.fn(async () => ({ fileTree: { hidden: ['dist/'] } }));
    vi.stubGlobal('window', { bridge: { settings: { userProject } } });
    const settings = new SettingsManager(DAEMONS, PROJECTS);

    expect(await settings.userProject({ daemon: 'local', project: 'p' })).toEqual({ fileTree: { hidden: ['dist/'] } });
    expect(userProject.mock.calls).toEqual([[{ daemon: 'local', project: 'p' }]]);
  });
});

describe('project', () => {
  test('returns project by workspace', async () => {
    const daemon = { projectSettings: vi.fn(async () => ({ fileTree: { hidden: ['out/'] } })) };
    const client = new QueryClient();
    client.setQueryData(daemonQuery('local').queryKey, daemon as unknown as DaemonManager);
    const settings = new SettingsManager(new DaemonsManager(client), PROJECTS);

    expect(await settings.project({ daemon: 'local', project: 'p', workspace: 'w' })).toEqual({
      fileTree: { hidden: ['out/'] },
    });
    expect(daemon.projectSettings.mock.calls).toEqual([['p', 'w']]);
  });
});

describe('daemon', () => {
  test('returns daemon settings by daemon id', async () => {
    const daemon = { settings: { ...DEFAULT_DAEMON_SETTINGS } };
    const client = new QueryClient();
    client.setQueryData(daemonQuery('local').queryKey, daemon as unknown as DaemonManager);
    const settings = new SettingsManager(new DaemonsManager(client), PROJECTS);

    expect(await settings.daemon('local')).toBe(daemon.settings);
  });
});

describe('setUserProject', () => {
  const PROJECT = { daemon: 'local', project: 'p' };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('saves through bridge', async () => {
    const setUserProject = vi.fn(async () => {});
    vi.stubGlobal('window', { bridge: { settings: { setUserProject } } });
    const settings = new SettingsManager(DAEMONS, PROJECTS);

    await settings.setUserProject(PROJECT, { editor: { tabSize: 2 } });

    expect(setUserProject.mock.calls).toEqual([[PROJECT, { editor: { tabSize: 2 } }]]);
  });

  test('rejects when save fails', async () => {
    const setUserProject = vi.fn(async () => {
      throw new Error('Disk full');
    });
    vi.stubGlobal('window', { bridge: { settings: { setUserProject } } });
    const settings = new SettingsManager(DAEMONS, PROJECTS);

    await expect(settings.setUserProject(PROJECT, {})).rejects.toThrow('Disk full');
  });
});

describe('onUserProjectChange', () => {
  const PROJECT = { daemon: 'local', project: 'p' };

  beforeEach(() => {
    vi.stubGlobal('window', {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('calls listener with project and settings', async () => {
    const settings = new SettingsManager(DAEMONS, PROJECTS);
    const listener = vi.fn();
    settings.onUserProjectChange(listener);

    await settings.setUserProject(PROJECT, { editor: { tabSize: 2 } });

    expect(listener.mock.calls).toEqual([[PROJECT, { editor: { tabSize: 2 } }]]);
  });

  test('stops calling removed listener', async () => {
    const settings = new SettingsManager(DAEMONS, PROJECTS);
    const listener = vi.fn();
    const unsubscribe = settings.onUserProjectChange(listener);

    await unsubscribe();
    await settings.setUserProject(PROJECT, {});

    expect(listener).not.toHaveBeenCalled();
  });

  test('continues after listener throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const settings = new SettingsManager(DAEMONS, PROJECTS);
    const listener = vi.fn();
    settings.onUserProjectChange(() => {
      throw new Error('Broken');
    });
    settings.onUserProjectChange(listener);

    await settings.setUserProject(PROJECT, {});

    expect(listener).toHaveBeenCalledOnce();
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
    return { daemon, settings: new SettingsManager(new DaemonsManager(client), PROJECTS) };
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
    return { listeners, change, settings: new SettingsManager(new DaemonsManager(client), PROJECTS) };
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
    const settings = new SettingsManager(DAEMONS, PROJECTS);
    const listener = vi.fn();
    settings.onDaemonChange(listener);

    await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());
    expect(error.mock.calls[0]?.[0]).toBe('Listening to the settings of the local daemon failed');
    expect(listener).not.toHaveBeenCalled();
  });
});
