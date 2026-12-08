import type { DaemonSettings, Json, PluginId, SettingUpdate } from '@elsewise/plugin';

/**
 * The settings.
 */
export interface Settings {
  /**
   * The daemon's settings.
   */
  readonly daemon: DaemonSettings;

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
}
