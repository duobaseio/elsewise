import type { Scope } from '@elsewise/otherwise';
import type { ContextMenuGroup } from '../context-menu';
import type { DropdownMenuGroup } from '../dropdown-menu';
import type { RepositorySource } from './repositories';
import type { ProjectIcon, ProjectSidebarItem } from './sidebar';
import type { ProjectSource } from './sources';
import type { Workspaces } from './workspaces';

/**
 * The projects across daemons.
 */
export interface Projects {
  /**
   * The projects' workspaces.
   */
  readonly workspaces: Workspaces;

  /**
   * Returns the projects on the daemon with `daemonId`.
   */
  list(daemonId: string): Promise<readonly Project[]>;

  /**
   * Returns `project`, or null if it does not exist.
   */
  get(project: ProjectId): Promise<Project | null>;

  /**
   * Adds a project on the daemon with `daemonId`.
   */
  add(daemonId: string, project: NewProject | ExistingProject): Promise<Project>;

  /**
   * Clones a new project from `clone.url` on the daemon with `daemonId`.
   *
   * Calls `onProgress` as the clone advances. Aborting `signal` stops the clone, removes the folder and rejects.
   */
  clone(
    daemonId: string,
    clone: ProjectClone,
    options?: { onProgress?: (progress: CloneProgress) => void; signal?: AbortSignal },
  ): Promise<Project>;

  /**
   * Renames `project`.
   */
  rename(project: ProjectId, name: string): Promise<Project>;

  /**
   * Deletes `project` and its workspaces, closing whatever is open in them first. The daemon stops tracking them, and
   * `deleteFiles` deletes their folders.
   */
  delete(project: ProjectId, options?: { deleteFiles?: boolean }): Promise<void>;

  /**
   * Adds `icons` to each project's sidebar row, in place of its default icon.
   *
   * ```ts
   * projects.addIcons(scope, [{ id: '@example/plugin/github', component: GitHubIcon }]);
   * ```
   *
   * Disposing `scope` removes the `icons`.
   */
  addIcons(scope: Scope, icons: readonly ProjectIcon[]): void;

  /**
   * Adds `items` to each project's sidebar row, between its name and its chevron.
   *
   * ```ts
   * projects.addSidebarItems(scope, [{ id: '@example/plugin/ci', component: CiStatus }]);
   * ```
   *
   * Disposing `scope` removes the `items`.
   */
  addSidebarItems(scope: Scope, items: readonly ProjectSidebarItem[]): void;

  /**
   * Adds `groups`, and their items, to each project's context menu.
   *
   * See {@link ContextMenuGroup} for adding to a built-in group or submenu.
   *
   * Disposing `scope` removes the `groups`.
   */
  addContextMenu(scope: Scope, groups: readonly ContextMenuGroup[]): void;

  /**
   * Adds `sources` from which a project can be added to a daemon. A source whose id already exists is ignored.
   *
   * ```ts
   * projects.addSources(scope, [{ id: '@example/plugin/template', label: 'New from template…', add: template }]);
   * ```
   *
   * See {@link Projects.addSourceMenu} for showing a source in the menu.
   *
   * Disposing `scope` removes the `sources`.
   */
  addSources(scope: Scope, sources: readonly ProjectSource[]): void;

  /**
   * Adds `groups`, and their items, to the menu from which a project is added. An item's `value` is the id of a
   * {@link ProjectSource}.
   *
   * ```ts
   * projects.addSourceMenu(scope, [
   *   // In a built-in group
   *   { id: DEFAULT_PROJECT_SOURCE_MENU.add.id, items: [{ order: 30, value: '@example/plugin/template' }] },
   *
   *   // Submenu trigger, after the built-in groups
   *   { id: '@example/plugin/from', order: 20, items: [{ label: 'Clone from', submenu: '@example/plugin/from' }] },
   *   // Submenu content
   *   { id: '@example/plugin/hosts', in: '@example/plugin/from', items: [{ value: '@example/plugin/gitlab' }] },
   * ]);
   * ```
   *
   * Disposing `scope` removes the `groups`.
   */
  addSourceMenu(scope: Scope, groups: readonly DropdownMenuGroup[]): void;

  /**
   * Adds `sources` from which the 'New project' dialog finds cloneable git repositories.
   *
   * ```ts
   * projects.addRepositorySources(scope, [
   *   async (query, { signal }) => [
   *     {
   *       id: '@example/plugin/github/pante',
   *       order: 10,
   *       label: 'GitHub · Pante',
   *       items: await search(query, signal),
   *     },
   *   ],
   * ]);
   * ```
   *
   * See {@link RepositoryGroup} for merging groups.
   *
   * Disposing `scope` removes the `sources`.
   */
  addRepositorySources(scope: Scope, sources: readonly RepositorySource[]): void;
}

/**
 * A project's id.
 */
export interface ProjectId {
  readonly daemon: string;
  readonly project: string;
}

/**
 * A project.
 */
export interface Project {
  readonly id: ProjectId;
  readonly name: string;
  /**
   * `missing` if the folder is gone, `broken` if it is there but no longer a project.
   */
  readonly state: 'ok' | 'missing' | 'broken';

  /**
   * The main workspace's path.
   */
  readonly absolutePath: string;
}

/**
 * A new, empty project the daemon creates.
 */
export interface NewProject {
  readonly type: 'new';
  readonly name: string;

  /**
   * Defaults to a folder named after `name` in the daemon's projects directory.
   */
  readonly absolutePath?: string;
}

/**
 * A folder on the daemon's machine, which no project has yet.
 */
export interface ExistingProject {
  readonly type: 'existing';

  /**
   * Defaults to the folder's name.
   */
  readonly name?: string;

  readonly absolutePath: string;
}

/**
 * A project to clone.
 */
export interface ProjectClone {
  readonly url: string;

  /**
   * Defaults to the folder's name.
   */
  readonly name?: string;

  /**
   * Defaults to a folder in the daemon's projects directory.
   */
  readonly absolutePath?: string;
}

/**
 * A git clone's progress.
 */
export interface CloneProgress {
  readonly phase:
    | 'enumerating'
    | 'counting'
    | 'compressing'
    | 'receiving'
    | 'resolving'
    | 'unpacking'
    | 'checking-out'
    | 'other';

  /**
   * How much of the phase is done, from 0 to 100.
   */
  readonly percent: number;
}
