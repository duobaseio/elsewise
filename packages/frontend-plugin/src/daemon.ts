import type { Scope } from '@elsewise/plugin';
import type { RequesterStream } from '@elsewise/transport';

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
   * Opens a byte stream to the daemon part of the plugin. It is the plugin's responsibility to encode and decode the
   * byte stream.
   *
   * The stream ends with:
   * * `Code.UNIMPLEMENTED` if the daemon part of the plugin does not handle the stream.
   * * `Code.UNAVAILABLE` if the daemon part of the plugin is not running.
   *
   * ```ts
   * const daemon = await app.daemons.get('local');
   * const stream = daemon.open(scope, 'search');
   *
   * await stream.send(new TextEncoder().encode('query'));
   *
   * for await (const response of stream.responses) {
   *   ...
   * }
   *
   * stream.close(); // half-closes the stream
   * ```
   *
   * Disposing `scope` cancels the stream.
   */
  open(scope: Scope, id: string): RequesterStream;
}
