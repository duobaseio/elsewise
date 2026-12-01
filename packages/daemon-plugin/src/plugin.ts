import type { Scope } from '@elsewise/plugin';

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
}

/**
 * The daemon.
 */
// TODO: Add what the daemon provides a plugin, once it has an API for plugins.
// biome-ignore lint/suspicious/noEmptyInterface: Nothing to provide yet, see above.
export interface Daemon {}
