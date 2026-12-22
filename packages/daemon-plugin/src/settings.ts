import type { DaemonSettings, Json, PluginId, ProjectSettings, SettingUpdate } from '@elsewise/plugin';

/**
 * The settings.
 */
export interface Settings {
  /**
   * The plugins' settings.
   */
  readonly plugins: PluginSettings;

  /**
   * The daemon's unresolved settings, i.e. without merging a project's settings. See {@link resolvedDaemon}.
   */
  readonly daemon: DaemonSettings;

  /**
   * Returns the resolved daemon settings for `workspace` in `project` that merge the daemon and project settings.
   *
   * Throws an error if `workspace` does not exist.
   */
  resolvedDaemon(project: string, workspace: string): Promise<DaemonSettings>;

  /**
   * Returns the project settings of `workspace` in `project`.
   *
   * Throws an error if `workspace` does not exist.
   */
  project(project: string, workspace: string): Promise<ProjectSettings>;
}

/**
 * The plugins' settings.
 */
export interface PluginSettings {
  /**
   * Returns `plugin`'s daemon settings.
   *
   * Throws an error if `plugin` is not a plugin's id.
   */
  daemon(plugin: PluginId): Promise<Json | undefined>;

  /**
   * Applies `updates` to `plugin`'s daemon settings.
   *
   * Throws an error if `plugin` is not a plugin's id or its settings file does not contain a JSON object.
   */
  updateDaemon(plugin: PluginId, updates: readonly SettingUpdate[]): Promise<void>;

  /**
   * Returns `plugin`'s project settings for `workspace` in `project`.
   *
   * Throws an error if `plugin` is not a plugin's id or `workspace` does not exist.
   */
  project(plugin: PluginId, project: string, workspace: string): Promise<Json | undefined>;

  /**
   * Applies `updates` to `plugin`'s project settings for `workspace` in `project`.
   *
   * Throws an error if `plugin` is not a plugin's id, `workspace` does not exist or its settings file does not contain
   * a JSON object.
   */
  updateProject(plugin: PluginId, project: string, workspace: string, updates: readonly SettingUpdate[]): Promise<void>;
}
