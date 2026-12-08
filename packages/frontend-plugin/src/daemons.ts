import type { DaemonSettings, Json, PluginId, SettingUpdate } from '@elsewise/plugin';

/**
 * The daemons.
 */
export interface Daemons {
  /**
   * Returns the daemon with `id`.
   */
  get(id: string): Promise<Daemon>;
}

/**
 * A daemon.
 */
export interface Daemon {
  /**
   * The daemon's current settings.
   */
  readonly settings: DaemonSettings;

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
