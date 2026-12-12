import type { DaemonSettings, Json, Scope } from '@elsewise/plugin';
import type { StreamHandler } from '@elsewise/transport';
import type { Settings } from './settings';

/**
 * An Elsewise plugin's daemon half, which runs in the daemon alongside a project's files and processes.
 *
 * ## Creating a daemon plugin
 *
 * To create a daemon plugin, export the following default function from your project's main module:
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
 *
 * ## Event listeners
 *
 * `Plugin` contains event listeners which are called only after {@link onEnable} completes. Events that occur before
 * or during {@link onEnable} are not replayed.
 */
export interface Plugin {
  /**
   * Called when the plugin is enabled. No other listener is called until this method completes.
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

  /**
   * Called with the plugin's new daemon settings when they change.
   */
  onPluginDaemonSettingsChange?(daemon: Daemon, settings: Json): void;
}

/**
 * The daemon.
 */
export interface Daemon {
  /**
   * The settings.
   */
  readonly settings: Settings;

  /**
   * Handles the byte stream opened by the frontend part of the plugin. Omitted if the plugin already handles `id`.
   *
   * It is the plugin's responsibility to encode and decode the byte stream.
   *
   * ```ts
   * daemon.handle(scope, 'search', async (stream) => {
   *   for await (const request of stream.requests) {
   *     await stream.send(search(request));
   *   }
   * });
   * ```
   *
   * Disposing `scope` stops handling `id` and ends its streams with `Code.UNAVAILABLE`.
   */
  handle(scope: Scope, id: string, handler: StreamHandler): void;
}
