import type { Application } from '../plugin';
import type { Project } from './projects';

/**
 * The built-in project source groups and sources.
 *
 * See {@link ProjectSourceGroup}.
 */
export const DEFAULT_PROJECT_SOURCE_GROUPS = {
  add: {
    id: '@elsewise/project/sources/add',
    order: 10,
    sources: {
      new: { id: '@elsewise/project/source/new', order: 10 },
      import: { id: '@elsewise/project/source/import', order: 20 },
    },
  },
} as const;

/**
 * A group of sources, separated from other groups in menus.
 *
 * Groups with the same id are merged. `order` and `in` use the first defined values.
 */
export interface ProjectSourceGroup {
  /**
   * The id of this group, e.g. `DEFAULT_PROJECT_SOURCE_GROUPS.add.id`.
   *
   * See {@link DEFAULT_PROJECT_SOURCE_GROUPS} for the built-in groups.
   */
  readonly id: string;

  /**
   * The order of this group in menus, shown lowest first and by id when equal. Groups without one are shown last.
   *
   * A differing order added later is ignored.
   */
  readonly order?: number;

  /**
   * The id of the submenu this group is in, or none for the menu itself.
   *
   * A differing submenu added later is ignored.
   *
   * See {@link ProjectSourceSubmenu} for opening a submenu.
   */
  readonly in?: string;

  /**
   * The sources in this group. A source whose id already exists in any group is ignored.
   */
  readonly sources: readonly (ProjectSource | ProjectSourceSubmenu)[];
}

/**
 * A source from which a project can be added to a daemon, e.g. a new or existing folder.
 */
export interface ProjectSource {
  /**
   * The source's id, namespaced by the plugin's, e.g. `@example/plugin/github`.
   */
  readonly id: string;

  /**
   * The order of this source in its group, shown lowest first and by label when equal. Sources without one are shown
   * last.
   */
  readonly order?: number;

  /**
   * The label shown in menus, e.g. `Import project…`.
   */
  readonly label: string;

  /**
   * Returns whether the source is shown in menus for the daemon with `daemonId`. Defaults to true.
   */
  shown?(application: Application, daemonId: string): boolean;

  /**
   * Returns whether the source can add a project to the daemon with `daemonId`. Defaults to true.
   *
   * A disabled source is greyed out in menus. A source is also disabled while it adds a project.
   */
  enabled?(application: Application, daemonId: string): boolean;

  /**
   * Adds a project to the daemon with `daemonId`, or returns null if none was added, e.g. when canceled or failed. It
   * reports its own errors.
   *
   * The project's main workspace is opened once it is added.
   */
  // TODO: Let sources ask for input in a dialog once the plugin API can open one.
  // TODO: Report errors through the plugin API once plugins can show toasts.
  add(application: Application, daemonId: string): Promise<Project | null>;
}

/**
 * An item that opens a submenu.
 *
 * The submenu shows the groups whose `in` is the item's `submenu`. The item is hidden when none of them has a source to
 * show.
 */
export interface ProjectSourceSubmenu {
  /**
   * The order of this item in its group, shown lowest first and by label when equal. Items without one are shown last.
   */
  readonly order?: number;

  /**
   * The label shown.
   *
   * It is possible for there to be multiple submenu items with different labels in different groups.
   */
  readonly label: string;

  /**
   * The id of the submenu it opens, namespaced by the plugin's, e.g. `@example/plugin/clone`.
   *
   * See {@link ProjectSourceGroup.in} for adding a group to it.
   */
  readonly submenu: string;
}
