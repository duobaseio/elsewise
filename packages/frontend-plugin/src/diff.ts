import type { EditorView } from '@codemirror/view';
import type { Scope } from '@elsewise/plugin';
import type { FileContent } from './fs';
import type { Application } from './plugin';
import type { WorkspaceId } from './projects/workspaces';

/**
 * The built-in diff groups and sources.
 *
 * See {@link DiffSourceGroup}.
 */
export const DEFAULT_DIFF_SOURCE_GROUPS = {
  git: {
    id: '@elsewise/diff/git',
    order: 10,
    sources: {
      unstaged: { id: '@elsewise/diff/unstaged', order: 10 },
      uncommitted: { id: '@elsewise/diff/uncommitted', order: 20 },
      branch: { id: '@elsewise/diff/branch', order: 30 },
    },
  },
} as const;

/**
 * The sources that files can be diffed against, such as the index or `HEAD`.
 */
export interface Diffs {
  /**
   * Adds `groups`, and their sources against which a file can be diffed.
   *
   * ```ts
   * diffs.add(scope, [
   *   // Sources in a built-in group
   *   {
   *     id: DEFAULT_DIFF_SOURCE_GROUPS.git.id,
   *     sources: [{ id: '@example/plugin/stash', order: 40, label: 'Stash', revision: stash }],
   *   },
   *
   *   // After the built-in groups
   *   {
   *     id: '@example/plugin/agent',
   *     order: 20,
   *     sources: [{ id: '@example/plugin/turn', label: 'This Turn', revision: turn }],
   *   },
   * ]);
   * ```
   *
   * Disposing `scope` removes the `groups`. The documents diffed against their sources stop being diffed.
   */
  add(scope: Scope, groups: readonly DiffSourceGroup[]): void;
}

/**
 * A group of sources, separated from other groups in menus.
 *
 * Groups with the same id are merged. `order` uses the first defined value.
 */
export interface DiffSourceGroup {
  /**
   * The id of this group, e.g. `DEFAULT_DIFF_SOURCE_GROUPS.git.id`.
   *
   * See {@link DEFAULT_DIFF_SOURCE_GROUPS} for the built-in groups.
   */
  readonly id: string;

  /**
   * The order of this group in menus, shown lowest first and by id when equal. Groups without one are shown last.
   *
   * A differing order added later is ignored.
   */
  readonly order?: number;

  /**
   * The sources in this group. A source whose id already exists in any group is ignored.
   */
  readonly sources: readonly DiffSource[];
}

/**
 * A source against which a file can be diffed, e.g. the index or `HEAD`.
 */
export interface DiffSource {
  /**
   * The source's id, namespaced by the plugin's, e.g. `@example/plugin/turn`.
   */
  readonly id: string;

  /**
   * The order of this source in its group, shown lowest first and by label when equal. Sources without one are shown
   * last.
   */
  readonly order?: number;

  /**
   * The label of the comparison, shown in menus, e.g. `Uncommitted`.
   */
  readonly label: string;

  /**
   * Returns whether the source is shown in menus. Defaults to true.
   */
  // TODO: Figure out how to implement this once git daemon is done.
  shown?(application: Application, view: EditorView): boolean;

  /**
   * Returns the file at `relativePath` in `workspace` as it is in this source, e.g. as staged or at `HEAD`.
   */
  revision(application: Application, workspace: WorkspaceId, relativePath: string): Promise<DiffContent>;
}

/**
 * A file as it is in a source.
 */
export interface DiffContent {
  /**
   * The revision's label, e.g. `HEAD (a1b2c3d)` or `Turn 3`. Defaults to the source's label.
   */
  readonly label?: string;

  /**
   * The file's content, or null if it did not exist.
   */
  readonly content: FileContent | null;
}
