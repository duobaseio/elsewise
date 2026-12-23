import type { EditorView } from '@codemirror/view';
import type { ReadonlySignal, Scope } from '@elsewise/plugin';
import type { Panel } from './dock/panels';
import type { FileTreeSelection } from './file-tree';
import type { Key, Keys } from './keymap';
import type { Application } from './plugin';
import type { Project } from './projects/projects';
import type { Workspace } from './projects/workspaces';
import type { TerminalView } from './terminal';

/**
 * The ids of the built-in groups.
 */
export const DEFAULT_COMMAND_GROUPS = {
  application: { id: '@elsewise/application' },
  editor: {
    id: '@elsewise/editor',
    edit: '@elsewise/editor/edit',
    navigate: '@elsewise/editor/navigate',
    code: '@elsewise/editor/code',
    diff: '@elsewise/editor/diff',
  },
  terminal: { id: '@elsewise/terminal' },
  fileTree: { id: '@elsewise/file-tree' },
  project: { id: '@elsewise/project' },
  workspace: { id: '@elsewise/workspace' },
  panel: { id: '@elsewise/panel' },
} as const;

/**
 * The ids of the built-in commands.
 */
export const DEFAULT_COMMANDS = {
  application: {
    settings: {
      open: '@elsewise/application/settings/open',
    },
  },
  project: {
    workspace: {
      new: '@elsewise/project/workspace/new',
      import: '@elsewise/project/workspace/import',
    },
    clipboard: {
      copyPath: '@elsewise/project/clipboard/copy-path',
    },
    edit: {
      rename: '@elsewise/project/edit/rename',
      delete: '@elsewise/project/edit/delete',
    },
    open: {
      fileManager: '@elsewise/project/open/file-manager',
    },
  },
  workspace: {
    clipboard: {
      copyPath: '@elsewise/workspace/clipboard/copy-path',
    },
    edit: {
      rename: '@elsewise/workspace/edit/rename',
      delete: '@elsewise/workspace/edit/delete',
    },
    status: {
      markRead: '@elsewise/workspace/status/mark-read',
    },
    open: {
      fileManager: '@elsewise/workspace/open/file-manager',
    },
  },
  editor: {
    file: {
      save: '@elsewise/editor/file/save',
      revealFileTree: '@elsewise/editor/file/reveal-file-tree',
      openFileManager: '@elsewise/editor/file/open-file-manager',
      openTerminal: '@elsewise/editor/file/open-terminal',
    },
    clipboard: {
      cut: '@elsewise/editor/clipboard/cut',
      copy: '@elsewise/editor/clipboard/copy',
      paste: '@elsewise/editor/clipboard/paste',
    },
    history: {
      undo: '@elsewise/editor/history/undo',
      redo: '@elsewise/editor/history/redo',
      undoSelection: '@elsewise/editor/history/undo-selection',
      redoSelection: '@elsewise/editor/history/redo-selection',
    },
    search: {
      find: '@elsewise/editor/search/find',
      replace: '@elsewise/editor/search/replace',
      findNext: '@elsewise/editor/search/find-next',
      findPrevious: '@elsewise/editor/search/find-previous',
      selectNextOccurrence: '@elsewise/editor/search/select-next-occurrence',
      selectAllOccurrences: '@elsewise/editor/search/select-all-occurrences',
      goToLine: '@elsewise/editor/search/go-to-line',
    },
    fold: {
      fold: '@elsewise/editor/fold/fold',
      unfold: '@elsewise/editor/fold/unfold',
      foldAll: '@elsewise/editor/fold/fold-all',
      unfoldAll: '@elsewise/editor/fold/unfold-all',
    },
    edit: {
      indent: '@elsewise/editor/edit/indent',
      unindent: '@elsewise/editor/edit/unindent',
      autoIndent: '@elsewise/editor/edit/auto-indent',
      toggleLineComment: '@elsewise/editor/edit/toggle-line-comment',
      toggleBlockComment: '@elsewise/editor/edit/toggle-block-comment',
      duplicateLine: '@elsewise/editor/edit/duplicate-line',
      duplicateLineUp: '@elsewise/editor/edit/duplicate-line-up',
      deleteLine: '@elsewise/editor/edit/delete-line',
      moveLineUp: '@elsewise/editor/edit/move-line-up',
      moveLineDown: '@elsewise/editor/edit/move-line-down',
      startNewLine: '@elsewise/editor/edit/start-new-line',
      toggleTabFocusMode: '@elsewise/editor/edit/toggle-tab-focus-mode',
      format: '@elsewise/editor/edit/format',
    },
    caret: {
      addCaretAbove: '@elsewise/editor/caret/add-caret-above',
      addCaretBelow: '@elsewise/editor/caret/add-caret-below',
      selectLine: '@elsewise/editor/caret/select-line',
      extendSelection: '@elsewise/editor/caret/extend-selection',
      moveToMatchingBracket: '@elsewise/editor/caret/move-to-matching-bracket',
      syntaxLeft: '@elsewise/editor/caret/syntax-left',
      syntaxRight: '@elsewise/editor/caret/syntax-right',
      selectSyntaxLeft: '@elsewise/editor/caret/select-syntax-left',
      selectSyntaxRight: '@elsewise/editor/caret/select-syntax-right',
    },
    hover: {
      show: '@elsewise/editor/hover/show',
    },
    actions: {
      show: '@elsewise/editor/actions/show',
      applyTopFix: '@elsewise/editor/actions/apply-top-fix',
    },
    diagnostics: {
      next: '@elsewise/editor/diagnostics/next',
      previous: '@elsewise/editor/diagnostics/previous',
    },
    diff: {
      unstaged: '@elsewise/editor/diff/unstaged',
      uncommitted: '@elsewise/editor/diff/uncommitted',
      branch: '@elsewise/editor/diff/branch',
      close: '@elsewise/editor/diff/close',
      next: '@elsewise/editor/diff/next',
      previous: '@elsewise/editor/diff/previous',
      unified: '@elsewise/editor/diff/unified',
      split: '@elsewise/editor/diff/split',
    },
    lsp: {
      goToDefinition: '@elsewise/editor/lsp/go-to-definition',
      findUsages: '@elsewise/editor/lsp/find-usages',
      rename: '@elsewise/editor/lsp/rename',
      showSignatureHelp: '@elsewise/editor/lsp/show-signature-help',
    },
  },
  terminal: {
    clipboard: {
      copy: '@elsewise/terminal/clipboard/copy',
      paste: '@elsewise/terminal/clipboard/paste',
    },
    search: {
      find: '@elsewise/terminal/search/find',
    },
    selection: {
      selectAll: '@elsewise/terminal/selection/select-all',
    },
    buffer: {
      clear: '@elsewise/terminal/buffer/clear',
    },
  },
  fileTree: {
    new: {
      file: '@elsewise/file-tree/new/file',
      folder: '@elsewise/file-tree/new/folder',
    },
    clipboard: {
      cut: '@elsewise/file-tree/clipboard/cut',
      copy: '@elsewise/file-tree/clipboard/copy',
      copyPath: '@elsewise/file-tree/clipboard/copy-path',
      copyRelativePath: '@elsewise/file-tree/clipboard/copy-relative-path',
      paste: '@elsewise/file-tree/clipboard/paste',
      cancelCut: '@elsewise/file-tree/clipboard/cancel-cut',
    },
    edit: {
      rename: '@elsewise/file-tree/edit/rename',
      delete: '@elsewise/file-tree/edit/delete',
    },
    open: {
      file: '@elsewise/file-tree/open/file',
      fileManager: '@elsewise/file-tree/open/file-manager',
      goToLinkTarget: '@elsewise/file-tree/open/go-to-link-target',
      terminal: '@elsewise/file-tree/open/terminal',
    },
  },
  panel: {
    view: {
      close: '@elsewise/panel/view/close',
      closeOthers: '@elsewise/panel/view/close-others',
      closeAll: '@elsewise/panel/view/close-all',
      closeLeft: '@elsewise/panel/view/close-left',
      closeRight: '@elsewise/panel/view/close-right',
      hide: '@elsewise/panel/view/hide',
    },
    split: {
      moveRight: '@elsewise/panel/split/move-right',
      moveDown: '@elsewise/panel/split/move-down',
    },
    file: {
      copyPath: '@elsewise/panel/file/copy-path',
      copyRelativePath: '@elsewise/panel/file/copy-relative-path',
      revealFileTree: '@elsewise/panel/file/reveal-file-tree',
      openFileManager: '@elsewise/panel/file/open-file-manager',
      openTerminal: '@elsewise/panel/file/open-terminal',
    },
    terminal: {
      rename: '@elsewise/panel/terminal/rename',
    },
  },
} as const;

/**
 * The default keys of the built-in commands. Commands with no keys have empty lists.
 *
 * See {@link DEFAULT_COMMANDS}.
 */
export const DEFAULT_KEYS: KeysOf<typeof DEFAULT_COMMANDS> = {
  application: {
    settings: {
      open: [{ key: 'Ctrl-Alt-s', mac: 'Mod-,' }],
    },
  },
  project: {
    workspace: {
      new: [],
      import: [],
    },
    clipboard: {
      copyPath: ['Mod-Shift-c'],
    },
    edit: {
      rename: ['Shift-F6'],
      delete: ['Delete', 'Backspace'],
    },
    open: {
      fileManager: [],
    },
  },
  workspace: {
    clipboard: {
      copyPath: ['Mod-Shift-c'],
    },
    edit: {
      rename: ['Shift-F6'],
      delete: ['Delete', 'Backspace'],
    },
    status: {
      markRead: [],
    },
    open: {
      fileManager: [],
    },
  },
  editor: {
    file: {
      save: ['Mod-s'],
      revealFileTree: [],
      openFileManager: [],
      openTerminal: [],
    },
    clipboard: {
      cut: ['Mod-x', { windows: 'Shift-Delete', linux: 'Shift-Delete' }],
      copy: ['Mod-c', { windows: 'Ctrl-Insert', linux: 'Ctrl-Insert' }],
      paste: ['Mod-v', { windows: 'Shift-Insert', linux: 'Shift-Insert' }],
    },
    history: {
      undo: ['Mod-z'],
      redo: ['Mod-Shift-z'],
      undoSelection: ['Mod-u'],
      redoSelection: [{ key: 'Alt-u', mac: 'Mod-Shift-u' }],
    },
    search: {
      find: ['Mod-f'],
      replace: ['Mod-r'],
      findNext: [{ key: 'F3', mac: 'Mod-g' }],
      findPrevious: [{ key: 'Shift-F3', mac: 'Mod-Shift-g' }],
      selectNextOccurrence: [{ key: 'Alt-j', mac: 'Ctrl-g' }],
      // Uppercase since Windows has no Shift-form for keys pressed with Ctrl-Alt.
      selectAllOccurrences: [{ key: 'Ctrl-Alt-J', mac: 'Ctrl-Mod-g' }],
      goToLine: [{ key: 'Ctrl-g', mac: 'Mod-l' }],
    },
    fold: {
      fold: ['Mod--'],
      unfold: ['Mod-='],
      foldAll: ['Mod-Shift--'],
      unfoldAll: ['Mod-Shift-='],
    },
    edit: {
      indent: ['Tab'],
      unindent: ['Shift-Tab'],
      autoIndent: ['Ctrl-Alt-i'],
      toggleLineComment: ['Mod-/'],
      toggleBlockComment: [{ key: 'Ctrl-Shift-/', mac: 'Mod-Alt-/' }],
      duplicateLine: ['Mod-d'],
      duplicateLineUp: [],
      deleteLine: [{ key: 'Ctrl-y', mac: 'Mod-Backspace' }],
      moveLineUp: ['Shift-Alt-ArrowUp'],
      moveLineDown: ['Shift-Alt-ArrowDown'],
      startNewLine: ['Shift-Enter'],
      toggleTabFocusMode: [{ key: 'Ctrl-m', mac: 'Shift-Alt-m' }],
      format: ['Mod-Alt-l'],
    },
    caret: {
      addCaretAbove: ['Mod-Alt-ArrowUp'],
      addCaretBelow: ['Mod-Alt-ArrowDown'],
      selectLine: [{ key: 'Alt-l', mac: 'Ctrl-l' }],
      extendSelection: [{ key: 'Ctrl-w', mac: 'Alt-ArrowUp' }],
      moveToMatchingBracket: [{ key: 'Ctrl-Shift-m', mac: 'Ctrl-m' }],
      syntaxLeft: [{ key: 'Alt-ArrowLeft', mac: 'Ctrl-ArrowLeft' }],
      syntaxRight: [{ key: 'Alt-ArrowRight', mac: 'Ctrl-ArrowRight' }],
      selectSyntaxLeft: [{ key: 'Shift-Alt-ArrowLeft', mac: 'Shift-Ctrl-ArrowLeft' }],
      selectSyntaxRight: [{ key: 'Shift-Alt-ArrowRight', mac: 'Shift-Ctrl-ArrowRight' }],
    },
    hover: {
      show: [{ windows: 'Ctrl-q', mac: 'F1' }, { mac: 'Ctrl-j' }], // Ctrl-q quits application on Linux.
    },
    actions: {
      show: ['Alt-Enter'],
      applyTopFix: ['Shift-Alt-Enter'],
    },
    diagnostics: {
      next: ['F2'],
      previous: ['Shift-F2'],
    },
    diff: {
      unstaged: [],
      uncommitted: [],
      branch: [],
      close: [],
      next: ['F7'],
      previous: ['Shift-F7'],
      unified: [],
      split: [],
    },
    lsp: {
      goToDefinition: ['Mod-b'],
      findUsages: ['Mod-Alt-F7'],
      rename: ['Shift-F6'],
      showSignatureHelp: ['Mod-p'],
    },
  },
  terminal: {
    clipboard: {
      copy: [{ key: 'Ctrl-Shift-c', mac: 'Mod-c' }],
      paste: [{ key: 'Ctrl-Shift-v', mac: 'Mod-v' }],
    },
    search: {
      find: [{ key: 'Ctrl-Shift-f', mac: 'Mod-f' }],
    },
    selection: {
      selectAll: [{ key: 'Ctrl-Shift-a', mac: 'Mod-a' }],
    },
    buffer: {
      clear: [{ mac: 'Mod-k' }],
    },
  },
  fileTree: {
    new: {
      file: [{ key: 'Alt-Insert', mac: 'Mod-n' }],
      folder: [],
    },
    clipboard: {
      cut: ['Mod-x', { windows: 'Shift-Delete', linux: 'Shift-Delete' }],
      copy: ['Mod-c', { windows: 'Ctrl-Insert', linux: 'Ctrl-Insert' }],
      copyPath: ['Mod-Shift-c'],
      copyRelativePath: ['Mod-Shift-Alt-c'],
      paste: ['Mod-v', { windows: 'Shift-Insert', linux: 'Shift-Insert' }],
      cancelCut: ['Escape'],
    },
    edit: {
      rename: ['Shift-F6'],
      delete: ['Delete', 'Backspace'],
    },
    open: {
      file: ['Enter'],
      fileManager: [],
      goToLinkTarget: [],
      terminal: [],
    },
  },
  panel: {
    view: {
      close: [{ key: 'Ctrl-F4', mac: 'Mod-w' }],
      closeOthers: [],
      closeAll: [],
      closeLeft: [],
      closeRight: [],
      hide: ['Shift-Escape', { key: 'Ctrl-F4', mac: 'Mod-w' }],
    },
    split: {
      moveRight: [],
      moveDown: [],
    },
    file: {
      copyPath: ['Mod-Shift-c'],
      copyRelativePath: ['Mod-Shift-Alt-c'],
      revealFileTree: [],
      openFileManager: [],
      openTerminal: [],
    },
    terminal: {
      rename: [],
    },
  },
};

type KeysOf<T> = { readonly [K in keyof T]: T[K] extends string ? Keys : KeysOf<T[K]> };

/**
 * An action that a user can invoke.
 */
export type Command =
  | ApplicationCommand
  | ProjectCommand
  | WorkspaceCommand
  | EditorCommand
  | TerminalCommand
  | FileTreeCommand
  | PanelCommand;

/**
 * The commands.
 */
export interface Commands {
  /**
   * The active keymap.
   */
  readonly keymap: ReadonlySignal<ActiveKeymap>;

  /**
   * Adds `groups`.
   *
   * A group with an already existing id, or in a group that does not exist, is rejected. Groups are listed in order
   * of addition.
   *
   * Disposing `scope` removes the added `groups`, the groups in them, and the commands in any of those.
   */
  addGroups(scope: Scope, groups: readonly CommandGroup[]): void;

  /**
   * Adds `commands`.
   *
   * A command with an already existing id or an unknown group is rejected. Commands that share a key are tried from
   * the last added to the first, until one applies.
   *
   * Disposing `scope` removes the added `commands`.
   */
  add(scope: Scope, commands: readonly Command[]): void;

  /**
   * Runs the command with `id` against an optional `target` of the command's scope, e.g. an editor for an editor
   * command. Without `target`, it runs against the active workspace, editor, terminal or panel, and a project or file
   * tree command does nothing.
   *
   * Does nothing if the command is unknown, has nothing to run against, or is disabled.
   *
   * Returns whether the command ran and applied.
   */
  run(id: string, target?: Project | Workspace | EditorView | TerminalView | FileTreeSelection | Panel): boolean;
}

/**
 * The active keymap.
 */
export interface ActiveKeymap {
  /**
   * The keymap's display name.
   */
  readonly name: string;

  /**
   * The commands and their keys for the current platform.
   *
   * For example, `{ key: 'Mod-r', windows: 'Ctrl-Alt-r' }` is `Ctrl-Alt-r` on Windows, `Mod-r` elsewhere. `Mod` is
   * never resolved to `Ctrl` or `Cmd`.
   */
  readonly commands: ReadonlyMap<string, readonly Key[]>;
}

/**
 * A group for visually organizing commands.
 */
export interface CommandGroup {
  /**
   * The group's id, namespaced by the plugin's, e.g. `@example/plugin/tone`. Omitted if the id already exists.
   */
  readonly id: string;

  /**
   * The id of the group it is listed in, e.g. `@example/plugin`. Omitted if the group does not exist.
   *
   * See {@link DEFAULT_COMMAND_GROUPS} for the built-in groups.
   */
  readonly in?: string;

  /**
   * The user-facing label.
   */
  readonly label: string;
}

/**
 * The fields that every command has.
 */
export interface BaseCommand {
  /**
   * The surface the command runs in.
   */
  readonly scope: 'application' | 'project' | 'workspace' | 'editor' | 'terminal' | 'fileTree' | 'panel';

  /**
   * The command's id, namespaced by the plugin's, e.g. `@example/plugin/rename`.
   */
  readonly id: string;

  /**
   * The group's id, used for visually organizing commands.
   *
   * See {@link DEFAULT_COMMAND_GROUPS} for the built-in groups.
   */
  readonly group: string;

  /**
   * The label shown in menus, e.g. `Rename…`.
   */
  readonly label: string;

  /**
   * The default keys in CodeMirror's notation, e.g. `Mod-Shift-k`, that a keymap can override.
   */
  readonly defaultKeys?: Keys;
}

/**
 * A command that runs regardless of what is focused, e.g. opening the settings.
 */
export interface ApplicationCommand extends BaseCommand {
  readonly scope: 'application';

  /**
   * Returns whether the command can run. Defaults to true.
   *
   * A disabled command is greyed out in menus, and pressing its keys does not run it.
   */
  enabled?(application: Application): boolean;

  /**
   * Returns whether the command is shown in menus. Defaults to true.
   */
  shown?(application: Application): boolean;

  /**
   * Returns whether the command's effect is active, e.g. the source that the file is compared with. Menus show a
   * check beside an active command. Defaults to none, for a command that is neither.
   */
  active?(application: Application): boolean;

  /**
   * Runs the command.
   *
   * Returns whether the command applied. If it did not, its keys fall through to the next command.
   */
  run(application: Application): boolean;
}

/**
 * A command that runs on a project, e.g. from its context menu.
 *
 * Its keys fire while the project's sidebar row has focus.
 */
export interface ProjectCommand extends BaseCommand {
  readonly scope: 'project';

  /**
   * Returns whether the command can run. Defaults to true.
   *
   * A disabled command is greyed out in menus, and pressing its keys does not run it.
   */
  enabled?(application: Application, project: Project): boolean;

  /**
   * Returns whether the command is shown in menus. Defaults to true.
   */
  shown?(application: Application, project: Project): boolean;

  /**
   * Returns whether the command's effect is active. Menus show a check beside an active command. Defaults to none, for
   * a command that is neither.
   */
  active?(application: Application, project: Project): boolean;

  /**
   * Runs the command on `project`.
   *
   * Returns whether the command applied. If it did not, its keys fall through to the next command.
   */
  run(application: Application, project: Project): boolean;
}

/**
 * A command that runs on a workspace, e.g. from its context menu.
 *
 * Its keys fire while the workspace's sidebar row has focus.
 */
export interface WorkspaceCommand extends BaseCommand {
  readonly scope: 'workspace';

  /**
   * Returns whether the command can run. Defaults to true.
   *
   * A disabled command is greyed out in menus, and pressing its keys does not run it.
   */
  enabled?(application: Application, workspace: Workspace): boolean;

  /**
   * Returns whether the command is shown in menus. Defaults to true.
   */
  shown?(application: Application, workspace: Workspace): boolean;

  /**
   * Returns whether the command's effect is active. Menus show a check beside an active command. Defaults to none, for
   * a command that is neither.
   */
  active?(application: Application, workspace: Workspace): boolean;

  /**
   * Runs the command on `workspace`.
   *
   * Returns whether the command applied. If it did not, its keys fall through to the next command.
   */
  run(application: Application, workspace: Workspace): boolean;
}

/**
 * A command that runs in an active editor.
 *
 * Its keys fire while an editor has focus.
 */
export interface EditorCommand extends BaseCommand {
  readonly scope: 'editor';

  /**
   * Returns whether the command can run. Defaults to true.
   *
   * A disabled command is greyed out in menus, and pressing its keys does not run it.
   */
  enabled?(application: Application, view: EditorView): boolean;

  /**
   * Returns whether the command is shown in menus. Defaults to true.
   */
  shown?(application: Application, view: EditorView): boolean;

  /**
   * Returns whether the command's effect is active, e.g. the source that the file is compared with. Menus show a
   * check beside an active command. Defaults to none, for a command that is neither.
   */
  active?(application: Application, view: EditorView): boolean;

  /**
   * Runs the command against `view`.
   *
   * Returns whether the command applied. If it did not, its keys fall through to the next command.
   */
  run(application: Application, view: EditorView): boolean;
}

/**
 * A command that runs in an active terminal.
 *
 * Its keys fire while a terminal has focus, instead of being sent to the shell.
 */
export interface TerminalCommand extends BaseCommand {
  readonly scope: 'terminal';

  /**
   * Returns whether the command can run. Defaults to true.
   *
   * A disabled command is greyed out in menus, and pressing its keys does not run it.
   */
  enabled?(application: Application, view: TerminalView): boolean;

  /**
   * Returns whether the command is shown in menus. Defaults to true.
   */
  shown?(application: Application, view: TerminalView): boolean;

  /**
   * Returns whether the command's effect is active. Menus show a check beside an active command. Defaults to none, for
   * a command that is neither.
   */
  active?(application: Application, view: TerminalView): boolean;

  /**
   * Runs the command against `view`.
   *
   * Returns whether the command applied. If it did not, its keys fall through to the next command, and then to the
   * shell.
   */
  run(application: Application, view: TerminalView): boolean;
}

/**
 * A command that runs on files and folders in a file tree, e.g. from its context menu.
 */
export interface FileTreeCommand extends BaseCommand {
  readonly scope: 'fileTree';

  /**
   * Returns whether the command can run. Defaults to true.
   *
   * A disabled command is greyed out in menus.
   */
  enabled?(application: Application, selection: FileTreeSelection): boolean;

  /**
   * Returns whether the command is shown in menus. Defaults to true.
   */
  shown?(application: Application, selection: FileTreeSelection): boolean;

  /**
   * Returns whether the command's effect is active. Menus show a check beside an active command. Defaults to none, for
   * a command that is neither.
   */
  active?(application: Application, selection: FileTreeSelection): boolean;

  /**
   * Runs the command on `selection`.
   *
   * Returns whether the command applied.
   */
  run(application: Application, selection: FileTreeSelection): boolean;
}

/**
 * A command that runs on a panel, e.g. from its tab's context menu.
 *
 * Its keys fire while the dock has focus, on the active panel.
 */
export interface PanelCommand extends BaseCommand {
  readonly scope: 'panel';

  /**
   * Returns whether the command can run. Defaults to true.
   *
   * A disabled command is greyed out in menus.
   */
  enabled?(application: Application, panel: Panel): boolean;

  /**
   * Returns whether the command is shown in menus. Defaults to true.
   */
  shown?(application: Application, panel: Panel): boolean;

  /**
   * Returns whether the command's effect is active. Menus show a check beside an active command. Defaults to none, for
   * a command that is neither.
   */
  active?(application: Application, panel: Panel): boolean;

  /**
   * Runs the command on `panel`.
   *
   * Returns whether the command applied.
   */
  run(application: Application, panel: Panel): boolean;
}
