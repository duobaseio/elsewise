import type { EditorView } from '@codemirror/view';
import {
  type ContextMenuGroup,
  DEFAULT_COMMAND_GROUPS,
  DEFAULT_COMMANDS,
  DEFAULT_EDITOR_CONTEXT_MENU,
  DEFAULT_KEYS,
  type EditorCommand,
} from '@elsewise/frontend-plugin';
import { FILE_MANAGER } from '@/projects/commands';

const { actions, clipboard, navigate, diff, refactor, open } = DEFAULT_EDITOR_CONTEXT_MENU;
const { compare } = diff.items;
const { openIn } = open.items;
const { lsp } = DEFAULT_COMMANDS.editor;

export const DEFAULT_CONTEXT_MENU: readonly ContextMenuGroup[] = [
  {
    id: actions.id,
    order: actions.order,
    items: [{ order: actions.items.show, command: DEFAULT_COMMANDS.editor.actions.show }],
  },
  {
    id: clipboard.id,
    order: clipboard.order,
    items: [
      { order: clipboard.items.cut, command: DEFAULT_COMMANDS.editor.clipboard.cut },
      { order: clipboard.items.copy, command: DEFAULT_COMMANDS.editor.clipboard.copy },
      { order: clipboard.items.paste, command: DEFAULT_COMMANDS.editor.clipboard.paste },
    ],
  },
  {
    id: navigate.id,
    order: navigate.order,
    items: [
      { order: navigate.items.usages, command: lsp.findUsages },
      { order: navigate.items.definition, command: lsp.goToDefinition },
    ],
  },
  { id: diff.id, order: diff.order, items: [{ order: compare.order, label: 'Compare with', submenu: compare.id }] },
  {
    id: compare.groups.changes.id,
    order: compare.groups.changes.order,
    in: compare.id,
    items: [
      { order: compare.groups.changes.items.unstaged, command: DEFAULT_COMMANDS.editor.diff.unstaged },
      { order: compare.groups.changes.items.uncommitted, command: DEFAULT_COMMANDS.editor.diff.uncommitted },
      { order: compare.groups.changes.items.branch, command: DEFAULT_COMMANDS.editor.diff.branch },
    ],
  },
  {
    id: compare.groups.none.id,
    order: compare.groups.none.order,
    in: compare.id,
    items: [{ order: compare.groups.none.items.none, label: 'None', command: DEFAULT_COMMANDS.editor.diff.close }],
  },
  { id: refactor.id, order: refactor.order, items: [{ order: refactor.items.rename, command: lsp.rename }] },
  { id: open.id, order: open.order, items: [{ order: openIn.order, label: 'Open in', submenu: openIn.id }] },
  {
    id: openIn.groups.views.id,
    order: openIn.groups.views.order,
    in: openIn.id,
    items: [
      {
        order: openIn.groups.views.items.fileTree,
        label: 'File tree',
        command: DEFAULT_COMMANDS.editor.file.revealFileTree,
      },
      {
        order: openIn.groups.views.items.terminal,
        label: 'Terminal',
        command: DEFAULT_COMMANDS.editor.file.openTerminal,
      },
    ],
  },
  {
    id: openIn.groups.apps.id,
    order: openIn.groups.apps.order,
    in: openIn.id,
    items: [
      {
        order: openIn.groups.apps.items.fileManager,
        label: FILE_MANAGER,
        command: DEFAULT_COMMANDS.editor.file.openFileManager,
      },
    ],
  },
];

export const EDITOR_CUT: EditorCommand = {
  scope: 'editor',
  id: DEFAULT_COMMANDS.editor.clipboard.cut,
  group: DEFAULT_COMMAND_GROUPS.editor.edit,
  label: 'Cut',
  defaultKeys: DEFAULT_KEYS.editor.clipboard.cut,
  enabled: (_, view) => !view.state.readOnly,
  shown: (_, view) => view.state.selection.ranges.some((range) => !range.empty),
  run: (_, view) => {
    perform(view, 'cut');
    return true;
  },
};

export const EDITOR_COPY: EditorCommand = {
  scope: 'editor',
  id: DEFAULT_COMMANDS.editor.clipboard.copy,
  group: DEFAULT_COMMAND_GROUPS.editor.edit,
  label: 'Copy',
  defaultKeys: DEFAULT_KEYS.editor.clipboard.copy,
  shown: (_, view) => view.state.selection.ranges.some((range) => !range.empty),
  run: (_, view) => {
    perform(view, 'copy');
    return true;
  },
};

export const EDITOR_PASTE: EditorCommand = {
  scope: 'editor',
  id: DEFAULT_COMMANDS.editor.clipboard.paste,
  group: DEFAULT_COMMAND_GROUPS.editor.edit,
  label: 'Paste',
  defaultKeys: DEFAULT_KEYS.editor.clipboard.paste,
  enabled: (_, view) => !view.state.readOnly,
  run: (_, view) => {
    perform(view, 'paste');
    return true;
  },
};

function perform(view: EditorView, action: 'cut' | 'copy' | 'paste') {
  // Focuses the editor first since the action runs in whatever has focus.
  view.focus();
  if (window.bridge?.window) {
    window.bridge?.window[action]();
  }
}
