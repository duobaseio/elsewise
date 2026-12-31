import type { Scope } from '@elsewise/otherwise';

/**
 * The daemons.
 */
export interface Daemons {
  /**
   * Returns the daemon with `id`, connecting to it first if it is not connected.
   *
   * Throws an error if `id` is not a daemon's id or the daemon cannot be connected to.
   */
  get(id: string): Promise<Daemon>;
}

/**
 * A connected daemon.
 */
export interface Daemon {
  /**
   * Sends `payload` to the handler for `method` in the plugin's daemon part. All calls are automatically namespaced to
   * the plugin's id.
   *
   * It is the plugin's responsibility to encode and decode the payloads.
   *
   * ```ts
   * const daemon = await app.daemons.get('local');
   * const response = await daemon.call(scope, 'search', new TextEncoder().encode('query'));
   * ```
   *
   * Throws an error if:
   * * the plugin's daemon part does not handle `method`.
   * * the plugin's daemon part is not running or stops handling `method`.
   * * the handler throws an error.
   *
   * Disposing `scope` cancels the call.
   */
  call(scope: Scope, method: string, payload: Uint8Array): Promise<Uint8Array>;

  /**
   * Opens a stream to the handler for `method` in the plugin's daemon part. All streams are automatically namespaced to
   * the plugin's id.
   *
   * It is the plugin's responsibility to encode and decode the payloads.
   *
   * ```ts
   * const daemon = await app.daemons.get('local');
   * const stream = daemon.stream(scope, 'search');
   *
   * await stream.send(new TextEncoder().encode('query'));
   * stream.close();
   *
   * for await (const response of stream.responses) {
   *   ...
   * }
   * ```
   *
   * Disposing `scope` cancels the stream.
   */
  stream(scope: Scope, method: string): DaemonStream;
}

/**
 * A stream between a plugin's frontend and daemon parts.
 */
export interface DaemonStream {
  /**
   * The payloads sent by the daemon part.
   *
   * Throws an error if:
   * * the plugin's daemon part does not handle `method`.
   * * the plugin's daemon part is not running or stops handling `method`.
   * * the handler throws an error.
   */
  readonly responses: AsyncIterable<Uint8Array>;

  /**
   * Sends `payload` to the daemon part.
   *
   * Throws an error if the stream is half-closed.
   */
  send(payload: Uint8Array): Promise<void>;

  /**
   * Half-closes the bidirectional stream. The daemon part may still send responses.
   */
  close(): void;

  /**
   * Cancels the stream.
   */
  cancel(): void;
}
