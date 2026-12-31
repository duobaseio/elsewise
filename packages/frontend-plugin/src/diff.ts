import type { EditorView } from '@codemirror/view';
import type { Scope, ValueListenable } from '@elsewise/otherwise';
import type { FileContent } from '@elsewise/plugin';
import type { Application } from './plugin';
import type { WorkspaceId } from './projects/workspaces';

/**
 * The ids of the built-in diff sources.
 */
export const DEFAULT_DIFF_SOURCES = {
  unstaged: '@elsewise/diff/unstaged',
  uncommitted: '@elsewise/diff/uncommitted',
  branch: '@elsewise/diff/branch',
} as const;

/**
 * The sources that files can be diffed against, such as the index or `HEAD`.
 */
export interface Diffs {
  /**
   * The sources, by id.
   */
  readonly sources: ValueListenable<readonly DiffSource[]>;

  /**
   * Returns the source with `id`, or null if there is none.
   */
  get(id: string): DiffSource | null;

  /**
   * Adds `sources` against which a file can be diffed. A source whose id already exists is ignored.
   *
   * ```ts
   * diffs.addSources(scope, [{ id: '@example/plugin/stash', label: 'Stash', revision: stash }]);
   * ```
   *
   * See `Editor.addDiffMenu` for showing a source in the editor's diff menu.
   *
   * Disposing `scope` removes the `sources`. The documents diffed against them stop being diffed.
   */
  addSources(scope: Scope, sources: readonly DiffSource[]): void;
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
   * The label of the comparison, shown in menus, e.g. `Uncommitted`.
   */
  readonly label: string;

  /**
   * Returns whether the source is shown in menus. Defaults to true.
   */
  // TODO: Figure out how to implement this once git daemon is done.
  shown?(application: Application, view: EditorView): boolean;

  /**
   * Returns whether the file in `view` can be diffed against the source. Defaults to true.
   *
   * A disabled source is greyed out in menus.
   */
  enabled?(application: Application, view: EditorView): boolean;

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
