import { create } from '@bufbuild/protobuf';
import type { EditorView } from '@codemirror/view';
import type { Platform } from '@elsewise/components/lib/platform';
import { APPLICATION_SCOPE } from '@elsewise/core';
import {
  DEFAULT_COMMAND_GROUPS,
  type EditorCommand,
  type FileTreeCommand,
  type FileTreeSelection,
  type Keys,
  type Panel,
  type PanelCommand,
  type Project,
  type ProjectCommand,
  type TerminalCommand,
  type TerminalSession,
  type TerminalView,
  type Workspace,
  type WorkspaceCommand,
} from '@elsewise/frontend-plugin';
import { QueryClient } from '@tanstack/react-query';
import { Terminal as XTerm } from '@xterm/xterm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { CommandManager } from '@/command/command-manager';
import type { DaemonManager } from '@/daemon/daemon-manager';
import { DaemonsManager, daemonQuery } from '@/daemon/daemons-manager';
import { DiffManager } from '@/diff/diff-manager';
import { EditorManager } from '@/editor/editor-manager';
import { CreateTerminalResponseSchema } from '@/gen/elsewise/daemon/terminal/v1/terminal_service_pb';
import { SettingsManager } from '@/settings/settings-manager';
import { TerminalManager } from '@/terminal/terminal-manager';
import { builtInApplication, EMPTY_KEYMAP } from '../../test/commands';

const APPLICATION = DEFAULT_COMMAND_GROUPS.application.id;
const EDITOR = DEFAULT_COMMAND_GROUPS.editor.id;
const TERMINAL = DEFAULT_COMMAND_GROUPS.terminal.id;

const SESSION: TerminalSession = {
  id: { daemon: 'local', project: 'p', workspace: 'w', session: 'a' },
  name: 'a',
  cwd: '',
  program: '',
  args: [],
  restore: true,
  agent: '',
  statuses: [],
  state: 'stopped',
  exit: null,
};

const PROJECT: Project = { id: { daemon: 'local', project: 'p' }, name: 'p', state: 'ok', absolutePath: '/p' };

const WORKSPACE: Workspace = {
  id: { daemon: 'local', project: 'p', workspace: 'w' },
  name: 'w',
  state: 'ok',
  main: false,
  absolutePath: '/p/w',
};

const FILE: Panel = { id: 'file:1', type: 'file', tab: true, closable: true, relativePath: 'a.ts' };

const TERMINAL_PANEL: Panel = {
  id: 'terminal:a',
  type: 'terminal',
  tab: true,
  closable: true,
  session: SESSION.id,
  closeConfirmation: false,
};

// Returns the commands of an application whose editor is `editor` and terminal is `terminals`, on `platform`.
function commands(
  editor = new EditorManager(new DiffManager()),
  platform: Platform = 'linux',
  terminals?: TerminalManager,
): CommandManager {
  return builtInApplication({ editor, terminals }, platform).commands;
}

// Returns commands on `platform` with an editor command for each id in `keys`, with those default keys, added in order.
function bound(keys: Record<string, Keys>, platform: Platform = 'linux'): CommandManager {
  const manager = commands(new EditorManager(new DiffManager()), platform);
  for (const [id, defaultKeys] of Object.entries(keys)) {
    manager.add(APPLICATION_SCOPE, [{ id, label: id, scope: 'editor', group: EDITOR, defaultKeys, run: () => true }]);
  }

  return manager;
}

// Returns a view that stands in for an editor, named `name`, without a language server.
function view(name: string): EditorView {
  return { name, plugin: () => null } as unknown as EditorView;
}

// Opens the terminal `name` in `terminals`, through the daemon that `client` fakes.
async function terminal(terminals: TerminalManager, client: QueryClient, name: string): Promise<TerminalView> {
  const createTerminal = async () => create(CreateTerminalResponseSchema, { terminal: { id: name, name } });
  client.setQueryData(daemonQuery('local').queryKey, { terminals: { createTerminal } } as unknown as DaemonManager);
  const { id } = await terminals.store.add({ daemon: 'local', project: 'p', workspace: 'w' });
  const view = await terminals.open(id);
  if (view === null) {
    throw new Error(`${name} is not open`);
  }
  return view;
}

let error: ReturnType<typeof vi.spyOn>;
let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  error = vi.spyOn(console, 'error').mockImplementation(() => {});
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('add', () => {
  test('keys each command by full id', () => {
    const manager = commands();
    const rename = {
      id: '@example/rename',
      label: 'Rename',
      scope: 'editor',
      group: EDITOR,
      run: () => true,
    } as const;
    manager.add(APPLICATION_SCOPE, [rename]);

    expect(manager.commands.get('@example/rename')).toBe(rename);
    expect(manager.commands.get('rename')).toBeUndefined();
  });

  test('rejects existing id', () => {
    const manager = commands();
    manager.add(APPLICATION_SCOPE, [{ id: 'rename', label: 'First', scope: 'editor', group: EDITOR, run: () => true }]);
    manager.add(APPLICATION_SCOPE, [
      { id: 'rename', label: 'Second', scope: 'editor', group: EDITOR, run: () => true },
    ]);

    expect(manager.commands.get('rename')?.label).toBe('First');
    expect(warn).toHaveBeenCalledWith('Command rename already exists');
  });

  test('rejects existing id in same addition', () => {
    const manager = commands();
    manager.add(APPLICATION_SCOPE, [
      { id: 'rename', label: 'First', scope: 'editor', group: EDITOR, run: () => true },
      { id: 'rename', label: 'Second', scope: 'editor', group: EDITOR, run: () => true },
    ]);

    expect(manager.commands.get('rename')?.label).toBe('First');
  });

  test('rejects unknown group', () => {
    const manager = commands();
    manager.add(APPLICATION_SCOPE, [
      { id: 'rename', label: 'Rename', scope: 'editor', group: '@example/plugin', run: () => true },
    ]);

    expect(manager.commands.has('rename')).toBe(false);
    expect(warn).toHaveBeenCalledOnce();
  });

  test('rejects built-in id', () => {
    const manager = commands();
    const builtIn = manager.commands.get('@elsewise/application/settings/open');
    manager.add(APPLICATION_SCOPE, [
      {
        id: '@elsewise/application/settings/open',
        label: 'Mine',
        scope: 'application',
        group: APPLICATION,
        run: () => true,
      },
    ]);

    expect(manager.commands.get('@elsewise/application/settings/open')).toBe(builtIn);
  });

  test('removes only disposed commands', async () => {
    const manager = commands();
    manager.add(APPLICATION_SCOPE, [{ id: 'rename', label: 'First', scope: 'editor', group: EDITOR, run: () => true }]);
    const scope = APPLICATION_SCOPE.child();
    manager.add(scope, [
      { id: 'rename', label: 'Second', scope: 'editor', group: EDITOR, run: () => true },
      { id: 'format', label: 'Format', scope: 'editor', group: EDITOR, run: () => true },
    ]);
    scope.dispose();

    expect(manager.commands.get('rename')?.label).toBe('First');
    expect(manager.commands.get('format')).toBeUndefined();
  });

  test('forgets rejected command', async () => {
    const manager = commands();
    const scope = APPLICATION_SCOPE.child();
    manager.add(scope, [{ id: 'rename', label: 'First', scope: 'editor', group: EDITOR, run: () => true }]);
    manager.add(APPLICATION_SCOPE, [
      { id: 'rename', label: 'Second', scope: 'editor', group: EDITOR, run: () => true },
    ]);
    scope.dispose();

    expect(manager.commands.get('rename')).toBeUndefined();
  });

  test('calls listeners', async () => {
    const manager = commands();
    const listener = vi.fn();
    manager.onChange(listener);
    const scope = APPLICATION_SCOPE.child();
    manager.add(scope, [{ id: 'rename', label: 'Rename', scope: 'editor', group: EDITOR, run: () => true }]);
    scope.dispose();

    expect(listener).toHaveBeenCalledTimes(2);
  });

  test('removes only disposed addition when added twice', async () => {
    const manager = commands();
    const added = [{ id: 'rename', label: 'Rename', scope: 'editor', group: EDITOR, run: () => true }] as const;
    manager.add(APPLICATION_SCOPE, added);
    const scope = APPLICATION_SCOPE.child();
    manager.add(scope, added);
    scope.dispose();

    expect(manager.commands.get('rename')).toBe(added[0]);
  });

  test('adds nothing in disposed scope', async () => {
    const scope = APPLICATION_SCOPE.child();
    scope.dispose();

    const manager = commands();
    manager.add(scope, [{ id: 'rename', label: 'Rename', scope: 'editor', group: EDITOR, run: () => true }]);

    expect(manager.commands.has('rename')).toBe(false);
  });
});

describe('addGroups', () => {
  test('appends after defaults', () => {
    const manager = commands();
    manager.addGroups(APPLICATION_SCOPE, [{ id: '@example/plugin', label: 'Example' }]);

    expect([...manager.groups.keys()].slice(-2)).toEqual([DEFAULT_COMMAND_GROUPS.panel.id, '@example/plugin']);
    expect(manager.groups.get('@example/plugin')?.label).toBe('Example');
  });

  test('rejects existing id', () => {
    const manager = commands();
    manager.addGroups(APPLICATION_SCOPE, [{ id: '@example/plugin', label: 'First' }]);
    manager.addGroups(APPLICATION_SCOPE, [{ id: '@example/plugin', label: 'Second' }]);

    expect(manager.groups.get('@example/plugin')?.label).toBe('First');
    expect(warn).toHaveBeenCalledOnce();
  });

  test('accepts group in built-in or earlier group', () => {
    const manager = commands();
    manager.addGroups(APPLICATION_SCOPE, [
      { id: '@example/plugin', in: EDITOR, label: 'Example' },
      { id: '@example/tone', in: '@example/plugin', label: 'Tone' },
    ]);

    expect(manager.groups.get('@example/tone')?.in).toBe('@example/plugin');
  });

  test('rejects group in unknown group', () => {
    const manager = commands();
    manager.addGroups(APPLICATION_SCOPE, [
      { id: '@example/tone', in: '@example/plugin', label: 'Tone' },
      { id: '@example/plugin', label: 'Example' },
    ]);

    expect(manager.groups.has('@example/tone')).toBe(false);
    expect(manager.groups.has('@example/plugin')).toBe(true);
    expect(warn).toHaveBeenCalledOnce();
  });

  test('removes nested groups and their commands on dispose', async () => {
    const manager = commands();
    const scope = APPLICATION_SCOPE.child();
    manager.addGroups(scope, [{ id: 'a', label: 'A' }]);
    manager.addGroups(APPLICATION_SCOPE, [
      { id: 'b', in: 'a', label: 'B' },
      { id: 'c', in: 'b', label: 'C' },
      { id: 'd', label: 'D' },
    ]);
    manager.add(APPLICATION_SCOPE, [
      { id: 'inC', label: 'In C', scope: 'editor', group: 'c', run: () => true },
      { id: 'inD', label: 'In D', scope: 'editor', group: 'd', run: () => true },
    ]);
    scope.dispose();

    expect([...manager.groups.keys()].filter((id) => id.length === 1)).toEqual(['d']);
    expect(manager.commands.has('inC')).toBe(false);
    expect(manager.commands.has('inD')).toBe(true);
  });

  test('keeps disposing commands after group removed some', async () => {
    const manager = commands();
    const groupScope = APPLICATION_SCOPE.child();
    manager.addGroups(groupScope, [{ id: 'a', label: 'A' }]);
    const commandScope = APPLICATION_SCOPE.child();
    manager.add(commandScope, [
      { id: 'inA', label: 'In A', scope: 'editor', group: 'a', run: () => true },
      { id: 'inEditor', label: 'In editor', scope: 'editor', group: EDITOR, run: () => true },
    ]);
    groupScope.dispose();
    commandScope.dispose();

    expect(manager.commands.has('inEditor')).toBe(false);
  });

  test('calls listeners', async () => {
    const manager = commands();
    const listener = vi.fn();
    manager.onChange(listener);
    const scope = APPLICATION_SCOPE.child();
    manager.addGroups(scope, [{ id: 'a', label: 'A' }]);
    scope.dispose();

    expect(listener).toHaveBeenCalledTimes(2);
  });

  test('adds nothing in disposed scope', async () => {
    const scope = APPLICATION_SCOPE.child();
    scope.dispose();

    const manager = commands();
    manager.addGroups(scope, [{ id: '@example/plugin', label: 'Example' }]);

    expect(manager.groups.has('@example/plugin')).toBe(false);
  });
});

describe('run', () => {
  test('returns false for unknown id', () => {
    const manager = commands();

    expect(manager.run('unknown')).toBe(false);
    expect(warn).toHaveBeenCalledOnce();
  });

  test('returns false for disabled command', () => {
    const manager = commands();
    const run = vi.fn(() => true);
    manager.add(APPLICATION_SCOPE, [
      {
        id: 'application',
        label: 'Application',
        scope: 'application',
        group: APPLICATION,
        enabled: () => false,
        run,
      },
      { id: 'editor', label: 'Editor', scope: 'editor', group: EDITOR, enabled: () => false, run },
    ]);

    expect(manager.run('application')).toBe(false);
    expect(manager.run('editor', view('a'))).toBe(false);
    expect(run).not.toHaveBeenCalled();
  });

  test('returns false for unapplied command', () => {
    const manager = commands();
    manager.add(APPLICATION_SCOPE, [
      { id: 'application', label: 'Application', scope: 'application', group: APPLICATION, run: () => false },
      { id: 'editor', label: 'Editor', scope: 'editor', group: EDITOR, run: () => false },
    ]);

    expect(manager.run('application')).toBe(false);
    expect(manager.run('editor', view('a'))).toBe(false);
  });

  test('runs project command against project only', () => {
    const manager = commands();
    const run = vi.fn<ProjectCommand['run']>(() => true);
    manager.add(APPLICATION_SCOPE, [{ id: 'c', label: 'C', scope: 'project', group: APPLICATION, run }]);

    expect(manager.run('c')).toBe(false);
    expect(run).not.toHaveBeenCalled();

    expect(manager.run('c', PROJECT)).toBe(true);
    expect(run.mock.lastCall?.[1]).toBe(PROJECT);
  });

  test('runs workspace command against workspace', () => {
    const manager = commands();
    const run = vi.fn<WorkspaceCommand['run']>(() => true);
    manager.add(APPLICATION_SCOPE, [{ id: 'c', label: 'C', scope: 'workspace', group: APPLICATION, run }]);

    expect(manager.run('c')).toBe(false);
    expect(run).not.toHaveBeenCalled();

    expect(manager.run('c', WORKSPACE)).toBe(true);
    expect(run.mock.lastCall?.[1]).toBe(WORKSPACE);
  });

  test('runs editor command against view, else active editor', () => {
    const editor = new EditorManager(new DiffManager());
    const manager = commands(editor);
    const run = vi.fn<EditorCommand['run']>(() => true);
    manager.add(APPLICATION_SCOPE, [{ id: 'c', label: 'C', scope: 'editor', group: EDITOR, run }]);
    const active = view('active');
    const target = view('target');

    expect(manager.run('c')).toBe(false);
    expect(run).not.toHaveBeenCalled();

    editor.activate(active);
    expect(manager.run('c')).toBe(true);
    expect(run.mock.lastCall?.[1]).toBe(active);

    expect(manager.run('c', target)).toBe(true);
    expect(run.mock.lastCall?.[1]).toBe(target);
  });

  test('runs terminal command against terminal, else active terminal', async () => {
    const client = new QueryClient();
    const terminals = new TerminalManager(
      client,
      new DaemonsManager(client),
      new SettingsManager(APPLICATION_SCOPE, new DaemonsManager(client)),
    );
    const manager = commands(new EditorManager(new DiffManager()), 'linux', terminals);
    const run = vi.fn<TerminalCommand['run']>(() => true);
    manager.add(APPLICATION_SCOPE, [{ id: 'c', label: 'C', scope: 'terminal', group: TERMINAL, run }]);
    const active = await terminal(terminals, client, 'active');
    const target = await terminal(terminals, client, 'target');

    expect(manager.run('c')).toBe(false);
    expect(run).not.toHaveBeenCalled();

    terminals.activate(active.session.id);
    expect(manager.run('c')).toBe(true);
    expect(run.mock.lastCall?.[1]).toEqual(active);

    expect(manager.run('c', target)).toBe(true);
    expect(run.mock.lastCall?.[1]).toBe(target);
  });

  test('runs file tree command against selection only', () => {
    const manager = commands();
    const run = vi.fn<FileTreeCommand['run']>(() => true);
    manager.add(APPLICATION_SCOPE, [{ id: 'c', label: 'C', scope: 'fileTree', group: APPLICATION, run }]);
    const selection: FileTreeSelection = { workspace: WORKSPACE, entries: [{ relativePath: 'src/' }] };

    expect(manager.run('c')).toBe(false);
    expect(run).not.toHaveBeenCalled();

    expect(manager.run('c', selection)).toBe(true);
    expect(run.mock.lastCall?.[1]).toBe(selection);
  });

  test('runs panel command against panel, else active panel', () => {
    const application = builtInApplication();
    const run = vi.fn<PanelCommand['run']>(() => true);
    application.commands.add(APPLICATION_SCOPE, [{ id: 'c', label: 'C', scope: 'panel', group: APPLICATION, run }]);

    expect(application.commands.run('c')).toBe(false);
    expect(run).not.toHaveBeenCalled();

    application.docks.active = { activePanel: FILE } as never;
    expect(application.commands.run('c')).toBe(true);
    expect(run.mock.lastCall?.[1]).toBe(FILE);

    expect(application.commands.run('c', TERMINAL_PANEL)).toBe(true);
    expect(run.mock.lastCall?.[1]).toBe(TERMINAL_PANEL);
  });

  test('refuses panel for command of other surface', () => {
    const manager = commands();
    const run = vi.fn(() => true);
    manager.add(APPLICATION_SCOPE, [
      { id: 'editor', label: 'Editor', scope: 'editor', group: EDITOR, run },
      { id: 'terminal', label: 'Terminal', scope: 'terminal', group: TERMINAL, run },
      { id: 'fileTree', label: 'File tree', scope: 'fileTree', group: APPLICATION, run },
      { id: 'panel', label: 'Panel', scope: 'panel', group: APPLICATION, run },
    ]);

    expect(manager.run('editor', FILE)).toBe(false);
    expect(manager.run('terminal', TERMINAL_PANEL)).toBe(false);
    expect(manager.run('fileTree', FILE)).toBe(false);
    expect(manager.run('panel', view('a'))).toBe(false);
    expect(manager.run('panel', { session: SESSION, terminal: new XTerm({ allowProposedApi: true }) })).toBe(false);
    expect(run).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(5);
  });

  test('refuses target of other surface', () => {
    const manager = commands();
    const run = vi.fn(() => true);
    manager.add(APPLICATION_SCOPE, [
      { id: 'project', label: 'Project', scope: 'project', group: APPLICATION, run },
      { id: 'workspace', label: 'Workspace', scope: 'workspace', group: APPLICATION, run },
      { id: 'editor', label: 'Editor', scope: 'editor', group: EDITOR, run },
      { id: 'terminal', label: 'Terminal', scope: 'terminal', group: TERMINAL, run },
      { id: 'fileTree', label: 'File tree', scope: 'fileTree', group: APPLICATION, run },
    ]);

    expect(manager.run('project', WORKSPACE)).toBe(false);
    expect(manager.run('workspace', PROJECT)).toBe(false);
    expect(manager.run('editor', PROJECT)).toBe(false);
    expect(manager.run('editor', { workspace: WORKSPACE, entries: [] })).toBe(false);
    expect(manager.run('editor', { session: SESSION, terminal: new XTerm({ allowProposedApi: true }) })).toBe(false);
    expect(manager.run('terminal', view('a'))).toBe(false);
    expect(manager.run('fileTree', WORKSPACE)).toBe(false);
    expect(run).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(7);
  });

  test('runs application command regardless of view', () => {
    const manager = commands();
    const run = vi.fn(() => true);
    manager.add(APPLICATION_SCOPE, [{ id: 'c', label: 'C', scope: 'application', group: APPLICATION, run }]);

    expect(manager.run('c', view('a'))).toBe(true);
    expect(run).toHaveBeenCalledOnce();
  });

  test('logs throwing command and returns true', () => {
    const manager = commands();
    manager.add(APPLICATION_SCOPE, [
      {
        id: 'throws',
        label: 'Throws',
        scope: 'application',
        group: APPLICATION,
        run: () => {
          throw new Error('failed');
        },
      },
    ]);

    expect(manager.run('throws')).toBe(true);
    expect(error).toHaveBeenCalledOnce();
    expect(error.mock.calls[0]?.[0]).toContain('Throws');
  });
});

describe('keymap', () => {
  test('follows selected keymap', () => {
    const manager = bound({ rename: ['Shift-F6'] });
    manager.selected = { name: 'Eclipse', keys: { rename: ['Alt-r'] } };

    expect(manager.keymap.name).toBe('Eclipse');
    expect(manager.keymap.commands.get('rename')).toEqual(['Alt-r']);
    expect(manager.keymap.keys.editor.get('Alt-r')).toEqual(['rename']);
  });

  test('lists later-added command first', () => {
    expect(bound({ first: ['Mod-k'], second: ['Ctrl-k'] }).keymap.keys.editor.get('Ctrl-k')).toEqual([
      'second',
      'first',
    ]);
  });

  test('follows added commands', async () => {
    const manager = commands();
    const scope = APPLICATION_SCOPE.child();
    manager.add(scope, [
      { id: 'rename', label: 'Rename', scope: 'editor', group: EDITOR, defaultKeys: ['Mod-k'], run: () => true },
    ]);

    expect(manager.keymap.keys.editor.get('Ctrl-k')).toEqual(['rename']);

    scope.dispose();
    expect(manager.keymap.keys.editor.has('Ctrl-k')).toBe(false);
  });
});

describe('onKeymapChange', () => {
  test('calls listener with changed keymap', () => {
    const manager = commands();
    const listener = vi.fn();
    manager.onKeymapChange(listener);
    manager.add(APPLICATION_SCOPE, [
      { id: 'rename', label: 'Rename', scope: 'editor', group: EDITOR, defaultKeys: ['Mod-r'], run: () => true },
    ]);

    expect(listener).toHaveBeenCalledExactlyOnceWith(manager.keymap);
    expect(manager.keymap.commands.get('rename')).toEqual(['Mod-r']);
  });

  test('ignores unchanged keymap', () => {
    const manager = bound({ format: ['Shift-F6'] });
    const listener = vi.fn();
    manager.onKeymapChange(listener);
    manager.selected = { ...EMPTY_KEYMAP, keys: { format: ['Shift-F6'] } };
    manager.add(APPLICATION_SCOPE, [
      {
        id: 'format',
        label: 'Format',
        scope: 'application',
        group: APPLICATION,
        defaultKeys: ['Shift-F6'],
        run: () => true,
      },
    ]);

    expect(listener).not.toHaveBeenCalled();
  });

  test('continues past throwing listener', () => {
    const manager = commands();
    const listener = vi.fn();
    manager.onKeymapChange(() => {
      throw new Error('failed');
    });
    manager.onKeymapChange(listener);
    manager.add(APPLICATION_SCOPE, [
      { id: 'rename', label: 'Rename', scope: 'editor', group: EDITOR, defaultKeys: ['Mod-r'], run: () => true },
    ]);

    expect(error).toHaveBeenCalledOnce();
    expect(listener).toHaveBeenCalledOnce();
  });
});
