import type { Scope } from '@elsewise/otherwise';
import type { DaemonSettings, Json } from '@elsewise/plugin';
import type { Agents } from './agent';
import type { Settings } from './settings';
import type { Terminals } from './terminal';

/**
 * Returns the payload sent in response to `payload`.
 *
 * `signal` is aborted when:
 * * the frontend part cancels the call.
 * * the frontend disconnects.
 * * the handler's scope is disposed.
 */
export type CallHandler = (payload: Uint8Array, signal: AbortSignal) => Uint8Array | Promise<Uint8Array>;

/**
 * Returns the payloads to send to the frontend part.
 *
 * `payloads` ends once the frontend part half-closes the stream. The stream ends once the returned iterable ends.
 *
 * `signal` is aborted when:
 * * the frontend part cancels the stream.
 * * the frontend disconnects.
 * * the handler's scope is disposed.
 */
export type StreamHandler = (payloads: AsyncIterable<Uint8Array>, signal: AbortSignal) => AsyncIterable<Uint8Array>;

/**
 * An Elsewise plugin's daemon part, which runs in the daemon alongside a project's files and processes.
 *
 * ## Creating a daemon plugin
 *
 * To create a daemon plugin, export the following default function from your project's main module:
 * ```ts
 * export default function ({ id }: PluginInfo): Plugin {
 *   let index: Index;
 *   return {
 *     async onEnable(scope, daemon) {
 *       index = await buildIndex();
 *       daemon.handleCall(scope, 'search', (payload) => index.search(payload));
 *     },
 *     onDisable: () => index.close(),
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
   * Called when the plugin is disabled, before `scope` is disposed. No other listener is called once this method is
   * called.
   *
   * The plugin is not enabled again until this method completes. It is not called if {@link onEnable} threw an error.
   */
  onDisable?(daemon: Daemon): void | Promise<void>;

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
   * The coding agents.
   */
  readonly agents: Agents;

  /**
   * The terminals.
   */
  readonly terminals: Terminals;

  /**
   * Returns the absolute native path of the plugin's data folder. Creates the folder if it does not exist.
   *
   * ```ts
   * const file = path.join(await daemon.dataDir(scope), 'index.json');
   * ```
   *
   * The folder is kept when the plugin is updated.
   */
  dataDir(scope: Scope): Promise<string>;

  /**
   * Handles the calls the plugin's frontend part makes to `method`. All calls are automatically namespaced to the
   * plugin's id. Ignored if the plugin already handles calls to `method`.
   *
   * It is the plugin's responsibility to encode and decode the payloads.
   *
   * ```ts
   * daemon.handleCall(scope, 'count', async (payload) => {
   *   const query = new TextDecoder().decode(payload);
   *   return new TextEncoder().encode(String(await count(query)));
   * });
   * ```
   *
   * An error `handler` throws fails the call with the error's message.
   *
   * Disposing `scope` stops handling `method` and cancels its running calls.
   */
  handleCall(scope: Scope, method: string, handler: CallHandler): void;

  /**
   * Handles the streams the plugin's frontend part opens to `method`. All streams are automatically namespaced to the
   * plugin's id. Ignored if the plugin already handles streams to `method`.
   *
   * It is the plugin's responsibility to encode and decode the payloads.
   *
   * ```ts
   * daemon.handleStream(scope, 'search', async function* (payloads) {
   *   for await (const payload of payloads) {
   *     yield* search(payload);
   *   }
   * });
   * ```
   *
   * An error `handler` throws fails the stream with the error's message.
   *
   * Disposing `scope` stops handling `method` and cancels its open streams.
   */
  handleStream(scope: Scope, method: string, handler: StreamHandler): void;
}
