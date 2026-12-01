import type { Application } from '../plugin';
import type { Project } from './projects';

/**
 * The ids of the built-in project sources.
 */
export const DEFAULT_PROJECT_SOURCES = {
  new: '@elsewise/project/source/new',
  import: '@elsewise/project/source/import',
} as const;

/**
 * A source from which a project can be added to a daemon, e.g. a new or existing folder.
 */
export interface ProjectSource {
  /**
   * The source's id, namespaced by the plugin's, e.g. `@example/plugin/github`.
   */
  readonly id: string;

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
