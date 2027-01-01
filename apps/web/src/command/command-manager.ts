import type { EditorView } from '@codemirror/view';
import type { Platform } from '@elsewise/components/lib/platform';
import { APPLICATION_SCOPE } from '@elsewise/core';
import type {
  ActiveKeymap,
  Command,
  CommandGroup,
  Commands,
  FileTreeSelection,
  Keymap,
  Panel,
  Project,
  TerminalView,
  Workspace,
} from '@elsewise/frontend-plugin';
import type { Disposable, Scope } from '@elsewise/otherwise';
import { useCallback, useSyncExternalStore } from 'react';
import { type ApplicationManager, useApplicationManager } from '@/application-manager';
import { DEFAULT_COMMANDS, DEFAULT_GROUPS } from '@/command/commands';
import { ApplicationKeymap } from '@/command/keymap/application-keymap';

/**
 * The commands and their keys.
 */
export class CommandManager implements Commands {
  readonly keymap: ApplicationKeymap;
  readonly #listeners = new Set<() => void>();
  #addedGroups: ReadonlyArray<ReadonlyArray<CommandGroup>> = [];
  #currentGroups: ReadonlyMap<string, CommandGroup> = new Map();
  #addedCommands: ReadonlyArray<ReadonlyArray<Command>> = [];
  #currentCommands: ReadonlyMap<string, Command> = new Map();
  #currentSelected: Keymap;
  readonly #application: ApplicationManager;

  constructor(application: ApplicationManager, selected: Keymap, platform?: Platform) {
    this.#application = application;
    this.keymap = new ApplicationKeymap(platform);
    this.#currentSelected = selected;
    this.addGroups(APPLICATION_SCOPE, DEFAULT_GROUPS);
    this.add(APPLICATION_SCOPE, DEFAULT_COMMANDS);
  }

  /**
   * The groups by id, in order of addition.
   */
  get groups(): ReadonlyMap<string, CommandGroup> {
    return this.#currentGroups;
  }

  /**
   * The commands by id.
   */
  get commands(): ReadonlyMap<string, Command> {
    return this.#currentCommands;
  }

  /**
   * The selected keymap, whose entries replace the commands' default keys.
   */
  get selected(): Keymap {
    return this.#currentSelected;
  }

  set selected(keymap: Keymap) {
    this.#currentSelected = keymap;
    this.#update();
  }

  onKeymapChange(listener: (keymap: ActiveKeymap) => void): Disposable {
    let last = this.keymap.commands;
    return this.onChange(() => {
      if (this.keymap.commands === last) {
        return;
      }

      last = this.keymap.commands;
      try {
        listener(this.keymap);
      } catch (error) {
        console.error('Keymap listener failed', error);
      }
    });
  }

  addGroups(scope: Scope, groups: readonly CommandGroup[]): void {
    if (scope.disposed) {
      return;
    }

    const ids = new Set(this.#currentGroups.keys());
    const added = groups.filter((group) => {
      if (ids.has(group.id)) {
        console.warn(`Command group ${group.id} already exists`);
        return false;
      }

      if (group.in !== undefined && !ids.has(group.in)) {
        console.warn(`Command group ${group.id} is in unknown group ${group.in}`);
        return false;
      }

      ids.add(group.id);
      return true;
    });
    this.#addedGroups = [...this.#addedGroups, added];
    this.#update();
    scope.add(() => {
      // A group is added after the one it is in, so one pass in that order reaches every nested group.
      const removed = new Set(added.map((group) => group.id));
      this.#addedGroups = this.#addedGroups.map((other) =>
        other.filter((group) => {
          if (group.in !== undefined && removed.has(group.in)) {
            removed.add(group.id);
          }
          return !removed.has(group.id);
        }),
      );
      this.#addedCommands = this.#addedCommands.map((other) => other.filter((command) => !removed.has(command.group)));
      this.#update();
    });
  }

  add(scope: Scope, commands: readonly Command[]): void {
    if (scope.disposed) {
      return;
    }

    const ids = new Set(this.#currentCommands.keys());
    const added = commands.filter((command) => {
      if (ids.has(command.id)) {
        console.warn(`Command ${command.id} already exists`);
        return false;
      }

      if (!this.#currentGroups.has(command.group)) {
        console.warn(`Command ${command.id} is in unknown group ${command.group}`);
        return false;
      }

      ids.add(command.id);
      return true;
    });
    this.#addedCommands = [...this.#addedCommands, added];
    this.#update();
    scope.add(() => {
      // By command rather than addition, since removing a group may have thinned the addition already.
      this.#addedCommands = this.#addedCommands.map((other) => other.filter((command) => !added.includes(command)));
      this.#update();
    });
  }

  #update() {
    const groups = new Map<string, CommandGroup>();
    for (const group of this.#addedGroups.flat()) {
      groups.set(group.id, group);
    }
    this.#currentGroups = groups;

    const commands = new Map<string, Command>();
    for (const command of this.#addedCommands.flat()) {
      commands.set(command.id, command);
    }

    this.keymap.update(this.#currentSelected, commands.values());
    this.#currentCommands = commands;
    this.#notify();
  }

  run(id: string, target?: Project | Workspace | EditorView | TerminalView | FileTreeSelection | Panel): boolean {
    const command = this.#currentCommands.get(id);
    if (command === undefined) {
      console.warn(`Unknown command ${id}`);
      return false;
    }

    try {
      if (command.scope === 'project') {
        if (target === undefined) {
          return false;
        }

        if (!isProject(target)) {
          console.warn(`Command ${id} runs on a project`);
          return false;
        }

        if (command.enabled?.(this.#application, target) === false) {
          return false;
        }

        return command.run(this.#application, target);
      }

      if (command.scope === 'workspace') {
        if (target !== undefined && !isWorkspace(target)) {
          console.warn(`Command ${id} runs on a workspace`);
          return false;
        }

        const workspace = target ?? this.#application.projects.workspaces.active;
        if (workspace === null) {
          return false;
        }

        if (command.enabled?.(this.#application, workspace) === false) {
          return false;
        }

        return command.run(this.#application, workspace);
      }

      if (command.scope === 'editor') {
        if (target !== undefined && !isEditor(target)) {
          console.warn(`Command ${id} runs in an editor`);
          return false;
        }

        const editor = target ?? this.#application.editor.active.peek();
        if (editor === null) {
          return false;
        }

        if (command.enabled?.(this.#application, editor) === false) {
          return false;
        }

        return command.run(this.#application, editor);
      }

      if (command.scope === 'terminal') {
        if (target !== undefined && !isTerminalView(target)) {
          console.warn(`Command ${id} runs in a terminal`);
          return false;
        }

        const terminal = target ?? this.#application.terminals.active;
        if (terminal === null) {
          return false;
        }

        if (command.enabled?.(this.#application, terminal) === false) {
          return false;
        }

        return command.run(this.#application, terminal);
      }

      if (command.scope === 'fileTree') {
        if (target === undefined) {
          return false;
        }

        if (!isFileTreeSelection(target)) {
          console.warn(`Command ${id} runs on a file tree selection`);
          return false;
        }

        if (command.enabled?.(this.#application, target) === false) {
          return false;
        }

        return command.run(this.#application, target);
      }

      if (command.scope === 'panel') {
        if (target !== undefined && !isPanel(target)) {
          console.warn(`Command ${id} runs on a panel`);
          return false;
        }

        const panel = target ?? this.#application.docks.active?.activePanel ?? null;
        if (panel === null) {
          return false;
        }

        if (command.enabled?.(this.#application, panel) === false) {
          return false;
        }

        return command.run(this.#application, panel);
      }

      if (command.enabled?.(this.#application) === false) {
        return false;
      }

      return command.run(this.#application);
    } catch (error) {
      console.error(`Command ${command.label} failed`, error);
      return true;
    }
  }

  onChange(listener: () => void): Disposable {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  #notify() {
    for (const listener of this.#listeners) {
      try {
        listener();
      } catch (error) {
        console.error('Commands listener failed', error);
      }
    }
  }
}

export function isProject(
  target: Project | Workspace | EditorView | TerminalView | FileTreeSelection | Panel,
): target is Project {
  return 'absolutePath' in target && !('main' in target);
}

export function isWorkspace(
  target: Project | Workspace | EditorView | TerminalView | FileTreeSelection | Panel,
): target is Workspace {
  return 'absolutePath' in target && 'main' in target;
}

export function isEditor(
  target: Project | Workspace | EditorView | TerminalView | FileTreeSelection | Panel,
): target is EditorView {
  return !('absolutePath' in target) && !('entries' in target) && !('session' in target) && !isPanel(target);
}

export function isTerminalView(
  target: Project | Workspace | EditorView | TerminalView | FileTreeSelection | Panel,
): target is TerminalView {
  return 'session' in target && !isPanel(target);
}

export function isFileTreeSelection(
  target: Project | Workspace | EditorView | TerminalView | FileTreeSelection | Panel,
): target is FileTreeSelection {
  return 'entries' in target;
}

export function isPanel(
  target: Project | Workspace | EditorView | TerminalView | FileTreeSelection | Panel,
): target is Panel {
  return 'closable' in target;
}

export function useCommandManager(): CommandManager;
export function useCommandManager<T>(select: (commands: CommandManager) => T): T;
export function useCommandManager<T>(select?: (commands: CommandManager) => T): CommandManager | T {
  const commands = useApplicationManager().commands;
  const subscribe = useCallback((listener: () => void) => commands.onChange(listener), [commands]);
  return useSyncExternalStore(subscribe, () => (select === undefined ? commands : select(commands)));
}
