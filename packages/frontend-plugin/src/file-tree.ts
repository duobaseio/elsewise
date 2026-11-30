import type { Scope } from '@elsewise/plugin';
import type { ContextMenuGroup } from './context-menu';
import type { Workspace } from './projects/workspaces';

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
