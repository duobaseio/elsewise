import { createDialogHandle } from '@elsewise/components/components/dialog';
import { isEqual } from '@elsewise/core';
import {
  type ContextMenuGroup,
  DEFAULT_ROUTES,
  type Disposable,
  type FileTree,
  type FileTreeSelection,
  type Scope,
  type Workspace,
  type WorkspaceId,
} from '@elsewise/frontend-plugin';
import type { AnyRouter } from '@tanstack/react-router';
import { reaction } from 'mobx';
import { useCallback, useSyncExternalStore } from 'react';
import { useApplicationManager } from '@/application-context';
import { GroupSet } from '@/collection/group-set';
import { DEFAULT_CONTEXT_MENU } from '@/fs/default-context-menu';
import type { PasteEntry } from '@/fs/paste';
import type { WorkspaceManager } from '@/projects/workspace-manager';

export interface FileTreeClipboard {
  readonly cut: boolean;
  readonly workspace: WorkspaceId;
  readonly paths: readonly string[];
}

export interface FileTreeReveal {
  readonly workspace: WorkspaceId;
  readonly path: string;
  readonly focus: boolean;
  resolve(revealed: boolean): void;
  reject(error: Error): void;
}

/**
 * The file tree as plugins see it.
 */
export class FileTreeManager implements FileTree {
  readonly newDialog = createDialogHandle<{
    readonly workspace: Workspace;
    readonly folder: string;
    readonly kind: 'file' | 'folder';
    readonly name?: string;
  }>();
  readonly deleteDialog = createDialogHandle<FileTreeSelection>();
  readonly pasteDialog = createDialogHandle<{
    readonly workspace: Workspace;
    readonly folder: string;
    readonly clipboard: FileTreeClipboard;
  }>();
  readonly overwriteDialog = createDialogHandle<{
    readonly workspace: Workspace;
    readonly folder: string;
    readonly cut: boolean;
    readonly entries: readonly PasteEntry[];
  }>();

  readonly #listeners = new Set<() => void>();
  readonly #contextMenus = new GroupSet(DEFAULT_CONTEXT_MENU, 'Context menu');
  readonly #router: AnyRouter;
  readonly #workspaces: WorkspaceManager;
  #currentClipboard: FileTreeClipboard | null = null;
  #currentRenaming: { readonly workspace: WorkspaceId; readonly path: string } | null = null;
  #currentRevealing: FileTreeReveal | null = null;

  constructor(router: AnyRouter, workspaces: WorkspaceManager) {
    this.#router = router;
    this.#workspaces = workspaces;
    // TODO: Remove once the context menu is exposed as a signal.
    reaction(
      () => this.#contextMenus.groups.get(),
      () => this.#notify(),
    );
    workspaces.onActiveChange((active) => {
      const revealing = this.#currentRevealing;
      if (revealing !== null && !isEqual(active?.id, revealing.workspace)) {
        this.revealing = null;
        revealing.resolve(false);
      }
    });
  }

  /**
   * The context menu's deduplicated groups, in order of first addition.
   */
  get contextMenu(): readonly ContextMenuGroup[] {
    return this.#contextMenus.groups.get();
  }

  addContextMenu(scope: Scope, groups: readonly ContextMenuGroup[]): void {
    if (scope.disposed) {
      return;
    }

    scope.add(this.#contextMenus.add(groups));
  }

  /**
   * The paths that were cut or copied, which a paste moves or copies.
   */
  get clipboard(): FileTreeClipboard | null {
    return this.#currentClipboard;
  }

  set clipboard(clipboard: FileTreeClipboard | null) {
    this.#currentClipboard = clipboard;
    this.#notify();
  }

  /**
   * Points the clipboard's paths at or under `source` in `workspace` to `destination`.
   */
  moveClipboardPaths(workspace: WorkspaceId, source: string, destination: string) {
    const clipboard = this.#currentClipboard;
    if (clipboard === null || !isEqual(clipboard.workspace, workspace)) {
      return;
    }

    const paths = clipboard.paths.map((path) =>
      path === source || (source.endsWith('/') && path.startsWith(source))
        ? destination + path.slice(source.length)
        : path,
    );
    this.clipboard = { ...clipboard, paths };
  }

  /**
   * Deletes the clipboard's paths at or under `path` in `workspace`, and clears it once none are left.
   */
  deleteClipboardPaths(workspace: WorkspaceId, path: string) {
    const clipboard = this.#currentClipboard;
    if (clipboard === null || !isEqual(clipboard.workspace, workspace)) {
      return;
    }

    const paths = clipboard.paths.filter((other) => other !== path && !(path.endsWith('/') && other.startsWith(path)));
    this.clipboard = paths.length === 0 ? null : { ...clipboard, paths };
  }

  /**
   * The path whose name is edited in its workspace's file tree.
   */
  get renaming(): { readonly workspace: WorkspaceId; readonly path: string } | null {
    return this.#currentRenaming;
  }

  set renaming(renaming: { readonly workspace: WorkspaceId; readonly path: string } | null) {
    this.#currentRenaming = renaming;
    this.#notify();
  }

  /**
   * The path that its workspace's file tree is to reveal, which the file tree takes and settles.
   */
  get revealing(): FileTreeReveal | null {
    return this.#currentRevealing;
  }

  set revealing(revealing: FileTreeReveal | null) {
    this.#currentRevealing = revealing;
    this.#notify();
  }

  async reveal(workspace: WorkspaceId, relativePath: string, { focus = true } = {}): Promise<boolean> {
    if ((await this.#workspaces.get(workspace)) === null) {
      return false;
    }

    if (!isEqual(this.#workspaces.active?.id, workspace)) {
      const to: string = DEFAULT_ROUTES.workspace(workspace.daemon, workspace.project, workspace.workspace);
      await this.#router.navigate({ to });
      const params: Record<string, unknown> = this.#router.state.matches.at(-1)?.params ?? {};
      if (!isEqual({ daemon: params.daemon, project: params.project, workspace: params.workspace }, workspace)) {
        return false;
      }
    }

    this.#currentRevealing?.resolve(false);
    return new Promise((resolve, reject) => {
      this.revealing = { workspace, path: relativePath, focus, resolve, reject };
    });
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
        console.error('File tree listener failed', error);
      }
    }
  }
}

export function useFileTreeManager(): FileTreeManager;
export function useFileTreeManager<T>(select: (fileTree: FileTreeManager) => T): T;
export function useFileTreeManager<T>(select?: (fileTree: FileTreeManager) => T): FileTreeManager | T {
  const fileTree = useApplicationManager().fileTree;
  const subscribe = useCallback((listener: () => void) => fileTree.onChange(listener), [fileTree]);
  return useSyncExternalStore(subscribe, () => (select === undefined ? fileTree : select(fileTree)));
}
