import type { DaemonSettings, Scope } from '@elsewise/plugin';
import type { Settings } from './settings';

/**
 * A `Plugin`.
 *
 * To create a plugin, declare the following default function in your project's main module:
 * ```ts
 * export default function ({ id }: PluginInfo): Plugin {
 *   return {
 *     async onEnable(scope) {
 *       const index = await buildIndex();
 *       scope.add(() => index.close());
 *     },
 *   };
 * }
 * ```
 */
export interface Plugin {
  /**
   * Called when the plugin is enabled.
   *
   * `scope` is disposed when the plugin is disabled. It is recommended to avoid computationally expensive and high
   * latency operations in this function since it may affect start-up time.
   *
   * Throwing an error causes the plugin to be disabled and `scope` to be disposed.
   */
  onEnable?(scope: Scope, daemon: Daemon): void | Promise<void>;

  /**
   * Called with the daemon's new settings when they change.
   */
  onDaemonSettingsChange?(daemon: Daemon, settings: DaemonSettings): void;
}

/**
 * The daemon.
 */
export interface Daemon {
  /**
   * The settings.
   */
  readonly settings: Settings;
}
