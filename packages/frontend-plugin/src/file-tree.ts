import type { Scope } from '@elsewise/plugin';
import type { ContextMenuGroup } from './context-menu';
import type { Workspace, WorkspaceId } from './projects/workspaces';

/**
 * The file tree.
 */
export interface FileTree {
  /**
   * Adds `groups`, and their items, to the context menu.
   *
   * See {@link ContextMenuGroup} for adding to a built-in group or submenu.
   *
   * Disposing `scope` removes the `groups`.
   */
  addContextMenu(scope: Scope, groups: readonly ContextMenuGroup[]): void;

  /**
   * Selects `relativePath` in `workspace`, navigating to the workspace and showing the file tree if either is not open.
   *
   * A folder, which ends with `/`, is selected without being opened.
   *
   * Focus determines whether the file tree panel becomes the active panel. Defaults to true.
   *
   * Returns true if the `relativePath` was revealed, and `false` if the `workspace`/`relativePath` does not exist or
   * is hidden in the file tree.
   */
  reveal(workspace: WorkspaceId, relativePath: string, options?: { readonly focus?: boolean }): Promise<boolean>;
}

/**
 * A file tree's selection, which file tree commands act on.
 */
export interface FileTreeSelection {
  /**
   * The workspace that the paths are in.
   */
  readonly workspace: Workspace;

  /**
   * The selected files and folders, relative to the workspace, e.g. `src/` and `src/main.rs`. Folders end with `/`.
   */
  readonly relativePaths: readonly string[];
}
