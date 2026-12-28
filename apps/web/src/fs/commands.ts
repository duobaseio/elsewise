import { toast } from '@elsewise/components/components/toast';
import {
  DEFAULT_COMMAND_GROUPS,
  DEFAULT_COMMANDS,
  DEFAULT_KEYS,
  type FileTreeCommand,
  type Workspace,
} from '@elsewise/frontend-plugin';
import { isEqual } from '@elsewise/otherwise';
import type { ApplicationManager } from '@/application-manager';
import { LOCAL_DAEMON_ID } from '@/daemon/daemons-manager';
import { FILE_MANAGER } from '@/projects/commands';
import { openTerminal } from '@/terminal/open-terminal';

export const FILE_TREE_NEW_FILE: FileTreeCommand = {
  scope: 'fileTree',
  id: DEFAULT_COMMANDS.fileTree.new.file,
  group: DEFAULT_COMMAND_GROUPS.fileTree.id,
  label: 'New file…',
  defaultKeys: DEFAULT_KEYS.fileTree.new.file,
  enabled: (_, { entries }) => entries.length <= 1,
  run: ({ fileTree }: ApplicationManager, { workspace, entries: [entry] }) => {
    fileTree.newDialog.openWithPayload({ workspace, folder: folderOf(entry?.relativePath), kind: 'file' });
    return true;
  },
};

export const FILE_TREE_NEW_FOLDER: FileTreeCommand = {
  scope: 'fileTree',
  id: DEFAULT_COMMANDS.fileTree.new.folder,
  group: DEFAULT_COMMAND_GROUPS.fileTree.id,
  label: 'New folder…',
  defaultKeys: DEFAULT_KEYS.fileTree.new.folder,
  enabled: (_, { entries }) => entries.length <= 1,
  run: ({ fileTree }: ApplicationManager, { workspace, entries: [entry] }) => {
    fileTree.newDialog.openWithPayload({ workspace, folder: folderOf(entry?.relativePath), kind: 'folder' });
    return true;
  },
};

export const FILE_TREE_CUT: FileTreeCommand = {
  scope: 'fileTree',
  id: DEFAULT_COMMANDS.fileTree.clipboard.cut,
  group: DEFAULT_COMMAND_GROUPS.fileTree.id,
  label: 'Cut',
  defaultKeys: DEFAULT_KEYS.fileTree.clipboard.cut,
  shown: (_, { entries }) => entries.length > 0,
  enabled: (_, { entries }) => entries.length > 0,
  run: ({ fileTree }: ApplicationManager, { workspace, entries }) => {
    fileTree.clipboard = {
      cut: true,
      workspace: workspace.id,
      paths: entries.map(({ relativePath }) => relativePath),
    };
    return true;
  },
};

export const FILE_TREE_COPY: FileTreeCommand = {
  scope: 'fileTree',
  id: DEFAULT_COMMANDS.fileTree.clipboard.copy,
  group: DEFAULT_COMMAND_GROUPS.fileTree.id,
  label: 'Copy',
  defaultKeys: DEFAULT_KEYS.fileTree.clipboard.copy,
  shown: (_, { entries }) => entries.length > 0,
  enabled: (_, { entries }) => entries.length > 0,
  run: ({ fileTree }: ApplicationManager, { workspace, entries }) => {
    fileTree.clipboard = {
      cut: false,
      workspace: workspace.id,
      paths: entries.map(({ relativePath }) => relativePath),
    };
    return true;
  },
};

export const FILE_TREE_COPY_PATH: FileTreeCommand = {
  scope: 'fileTree',
  id: DEFAULT_COMMANDS.fileTree.clipboard.copyPath,
  group: DEFAULT_COMMAND_GROUPS.fileTree.id,
  label: 'Copy absolute path',
  defaultKeys: DEFAULT_KEYS.fileTree.clipboard.copyPath,
  shown: (_, { entries }) => entries.length > 0,
  enabled: (_, { entries }) => entries.length > 0,
  run: (_, { workspace, entries }) => {
    void navigator.clipboard.writeText(
      entries.map(({ relativePath }) => absolutePath(workspace, relativePath)).join('\n'),
    );
    return true;
  },
};

export const FILE_TREE_COPY_RELATIVE_PATH: FileTreeCommand = {
  scope: 'fileTree',
  id: DEFAULT_COMMANDS.fileTree.clipboard.copyRelativePath,
  group: DEFAULT_COMMAND_GROUPS.fileTree.id,
  label: 'Copy path from workspace',
  defaultKeys: DEFAULT_KEYS.fileTree.clipboard.copyRelativePath,
  shown: (_, { entries }) => entries.length > 0,
  enabled: (_, { entries }) => entries.length > 0,
  run: (_, { entries }) => {
    void navigator.clipboard.writeText(entries.map(({ relativePath }) => relativePath.replace(/\/$/, '')).join('\n'));
    return true;
  },
};

export const FILE_TREE_PASTE: FileTreeCommand = {
  scope: 'fileTree',
  id: DEFAULT_COMMANDS.fileTree.clipboard.paste,
  group: DEFAULT_COMMAND_GROUPS.fileTree.id,
  label: 'Paste…',
  defaultKeys: DEFAULT_KEYS.fileTree.clipboard.paste,
  enabled: ({ fileTree }: ApplicationManager, { workspace, entries }) =>
    entries.length <= 1 && fileTree.clipboard !== null && isEqual(fileTree.clipboard.workspace, workspace.id),
  run: ({ fileTree }: ApplicationManager, { workspace, entries: [entry] }) => {
    if (fileTree.clipboard !== null) {
      fileTree.pasteDialog.openWithPayload({
        workspace,
        folder: folderOf(entry?.relativePath),
        clipboard: fileTree.clipboard,
      });
    }
    return true;
  },
};

export const FILE_TREE_CANCEL_CUT: FileTreeCommand = {
  scope: 'fileTree',
  id: DEFAULT_COMMANDS.fileTree.clipboard.cancelCut,
  group: DEFAULT_COMMAND_GROUPS.fileTree.id,
  label: 'Cancel cut',
  defaultKeys: DEFAULT_KEYS.fileTree.clipboard.cancelCut,
  enabled: ({ fileTree }: ApplicationManager, { workspace }) =>
    fileTree.clipboard?.cut === true && isEqual(fileTree.clipboard.workspace, workspace.id),
  run: ({ fileTree }: ApplicationManager) => {
    fileTree.clipboard = null;
    return true;
  },
};

export const FILE_TREE_RENAME: FileTreeCommand = {
  scope: 'fileTree',
  id: DEFAULT_COMMANDS.fileTree.edit.rename,
  group: DEFAULT_COMMAND_GROUPS.fileTree.id,
  label: 'Rename…',
  defaultKeys: DEFAULT_KEYS.fileTree.edit.rename,
  shown: (_, { entries }) => entries.length > 0,
  enabled: (_, { entries }) => entries.length === 1,
  run: ({ fileTree }: ApplicationManager, { workspace, entries: [entry] }) => {
    if (entry !== undefined) {
      fileTree.renaming = { workspace: workspace.id, path: entry.relativePath };
    }
    return true;
  },
};

export const FILE_TREE_DELETE: FileTreeCommand = {
  scope: 'fileTree',
  id: DEFAULT_COMMANDS.fileTree.edit.delete,
  group: DEFAULT_COMMAND_GROUPS.fileTree.id,
  label: 'Delete…',
  defaultKeys: DEFAULT_KEYS.fileTree.edit.delete,
  shown: (_, { entries }) => entries.length > 0,
  enabled: (_, { entries }) => entries.length > 0,
  run: ({ fileTree }: ApplicationManager, selection) => {
    fileTree.deleteDialog.openWithPayload(selection);
    return true;
  },
};

export const FILE_TREE_OPEN_FILE: FileTreeCommand = {
  scope: 'fileTree',
  id: DEFAULT_COMMANDS.fileTree.open.file,
  group: DEFAULT_COMMAND_GROUPS.fileTree.id,
  label: 'Open',
  defaultKeys: DEFAULT_KEYS.fileTree.open.file,
  shown: (_, { entries }) => entries.some(({ relativePath }) => !relativePath.endsWith('/')),
  run: ({ docks }: ApplicationManager, { workspace, entries }) => {
    const dock = docks.active;
    const files = entries.map(({ relativePath }) => relativePath).filter((path) => !path.endsWith('/'));
    if (dock === null || !isEqual(dock.workspaceId, workspace.id) || files.length === 0) {
      return false;
    }

    // TODO: How are hidden file tree panels handled?
    for (const path of files) {
      const active = dock.activeTabPanel;
      const fileTree = dock.panels.find((panel) => panel.type === 'fileTree');
      dock.addFile(
        path,
        active !== null
          ? { tab: 'last', with: active }
          : fileTree !== undefined
            ? { group: 'left', of: fileTree }
            : { edge: 'left' },
      );
    }
    return true;
  },
};

export const FILE_TREE_OPEN_FILE_MANAGER: FileTreeCommand = {
  scope: 'fileTree',
  id: DEFAULT_COMMANDS.fileTree.open.fileManager,
  group: DEFAULT_COMMAND_GROUPS.fileTree.id,
  label: `Open in ${FILE_MANAGER}`,
  defaultKeys: DEFAULT_KEYS.fileTree.open.fileManager,
  shown: (_, { workspace, entries }) =>
    entries.length > 0 &&
    workspace.id.daemon === LOCAL_DAEMON_ID &&
    workspace.state !== 'missing' &&
    window.bridge?.window?.showPath !== undefined,
  enabled: (_, { entries }) => entries.length === 1,
  run: ({ platform }, { workspace, entries: [entry] }) => {
    if (entry === undefined) {
      return true;
    }

    void platform
      .showPath(absolutePath(workspace, entry.relativePath))
      .catch((error: Error) =>
        toast.add({ type: 'error', title: `Opening ${FILE_MANAGER} failed`, description: error.message }),
      );
    return true;
  },
};

export const FILE_TREE_GO_TO_LINK_TARGET: FileTreeCommand = {
  scope: 'fileTree',
  id: DEFAULT_COMMANDS.fileTree.open.goToLinkTarget,
  group: DEFAULT_COMMAND_GROUPS.fileTree.id,
  label: 'Go to link target',
  defaultKeys: DEFAULT_KEYS.fileTree.open.goToLinkTarget,
  shown: (_, { entries }) => entries.length === 1 && entries[0]?.targetAbsolutePath !== undefined,
  enabled: (_, { workspace, entries: [entry] }) =>
    entry?.targetAbsolutePath?.startsWith(`${workspace.absolutePath}/`) === true,
  run: ({ fileTree }: ApplicationManager, { workspace, entries: [entry] }) => {
    const target = entry?.targetAbsolutePath;
    if (entry === undefined || target === undefined || !target.startsWith(`${workspace.absolutePath}/`)) {
      return false;
    }

    const name = target.slice(target.lastIndexOf('/') + 1);
    const folder = entry.relativePath.endsWith('/') ? '/' : '';
    fileTree.reveal(workspace.id, `${target.slice(workspace.absolutePath.length + 1)}${folder}`).then(
      (revealed) => {
        if (!revealed) {
          toast.add({ type: 'error', title: `“${name}” is not shown in the file tree` });
        }
      },
      (error: Error) => toast.add({ type: 'error', title: `Revealing “${name}” failed`, description: error.message }),
    );
    return true;
  },
};

export const FILE_TREE_OPEN_TERMINAL: FileTreeCommand = {
  scope: 'fileTree',
  id: DEFAULT_COMMANDS.fileTree.open.terminal,
  group: DEFAULT_COMMAND_GROUPS.fileTree.id,
  label: 'Open in terminal',
  defaultKeys: DEFAULT_KEYS.fileTree.open.terminal,
  shown: (_, { workspace, entries }) => entries.length > 0 && workspace.state !== 'missing',
  enabled: (_, { entries }) => entries.length === 1,
  run: (application: ApplicationManager, { workspace, entries: [entry] }) =>
    entry !== undefined &&
    isEqual(application.docks.active?.workspaceId, workspace.id) &&
    openTerminal(application, entry.relativePath, undefined),
};

/**
 * Returns the absolute path of `path`, relative to `workspace`, joined with the workspace's separator.
 */
export function absolutePath(workspace: Workspace, path: string): string {
  const separator = workspace.absolutePath.includes('\\') ? '\\' : '/';
  return [workspace.absolutePath.replace(/[\\/]$/, ''), ...path.split('/').filter((segment) => segment !== '')].join(
    separator,
  );
}

function folderOf(path: string | undefined): string {
  return path === undefined || path.endsWith('/') ? (path ?? '') : path.slice(0, path.lastIndexOf('/') + 1);
}
