import type { DaemonSettings, Json, PluginId, ProjectSettings, SettingUpdate } from '@elsewise/plugin';

/**
 * The settings.
 */
export interface Settings {
  /**
   * The daemon's unresolved settings, i.e. without merging a project's settings.
   */
  readonly daemon: DaemonSettings;

  /**
   * Returns the project settings of `workspace` in `project`.
   *
   * Throws an error if `workspace` does not exist.
   */
  loadProjectSettings(project: string, workspace: string): Promise<ProjectSettings>;

  /**
   * Returns `plugin`'s daemon settings.
   *
   * Throws an error if `plugin` is not a plugin's id.
   */
  loadPluginSettings(plugin: PluginId): Promise<Json | undefined>;

  /**
   * Applies `updates` to `plugin`'s daemon settings.
   *
   * Throws an error if `plugin` is not a plugin's id or its settings file does not contain a JSON object.
   */
  updatePluginSettings(plugin: PluginId, updates: readonly SettingUpdate[]): Promise<void>;

  /**
   * Returns `plugin`'s project settings for `workspace` in `project`.
   *
   * Throws an error if `plugin` is not a plugin's id or `workspace` does not exist.
   */
  loadPluginProjectSettings(plugin: PluginId, project: string, workspace: string): Promise<Json | undefined>;

  /**
   * Applies `updates` to `plugin`'s project settings for `workspace` in `project`.
   *
   * Throws an error if `plugin` is not a plugin's id, `workspace` does not exist or its settings file does not contain
   * a JSON object.
   */
  updatePluginProjectSettings(
    plugin: PluginId,
    project: string,
    workspace: string,
    updates: readonly SettingUpdate[],
  ): Promise<void>;
}
