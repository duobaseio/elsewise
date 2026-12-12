import type { Daemon, Scope, StreamHandler } from '@elsewise/daemon-plugin';
import { Code, type ResponderStream, TransportError } from '@elsewise/transport';
import type { SettingsManager } from './settings-manager';

/**
 * The daemon as the plugins in the plugin host see it.
 */
export class DaemonManager implements Daemon {
  readonly settings: SettingsManager;
  readonly #handlers = new Map<string, StreamHandler>();
  #change = Promise.withResolvers<void>();
  #ready = false;

  constructor(settings: SettingsManager) {
    this.settings = settings;
  }

  /**
   * Called once the plugins are enabled. A stream no plugin handles is no longer held.
   */
  ready(): void {
    this.#ready = true;
    this.#change.resolve();
  }

  /**
   * Passes `stream` to the handler for its method. Until the plugins are enabled, it holds a stream no plugin handles
   * yet.
   *
   * Throws `Code.UNIMPLEMENTED` if no plugin handles the method.
   */
  async serve(stream: ResponderStream): Promise<void> {
    // TODO: Holds forever while a plugin never finishes onEnable. Bounded once onEnable has a time limit.
    while (!this.#ready && !this.#handlers.has(stream.method)) {
      await this.#change.promise;
    }

    if (stream.signal.aborted) {
      return;
    }

    const handler = this.#handlers.get(stream.method);
    if (handler === undefined) {
      throw new TransportError(Code.UNIMPLEMENTED, `unimplemented method: ${stream.method}`);
    }
    await handler(stream);
  }

  handle(scope: Scope, id: string, handler: StreamHandler): void {
    const method = `${scope.id}/${id}`;
    if (scope.disposed || this.#handlers.has(method)) {
      return;
    }

    const streams = new Set<(error: TransportError) => void>();
    this.#handlers.set(method, (stream) => {
      const { promise: disposed, reject: dispose } = Promise.withResolvers<never>();
      streams.add(dispose);
      // TODO: End the stream through the transport once a responder can end a call from outside its handler. Until
      // then the handler is not told: its requests never end and its signal is not aborted.
      return Promise.race([handler(stream), disposed]).finally(() => streams.delete(dispose));
    });
    this.#change.resolve();
    this.#change = Promise.withResolvers();
    scope.add(() => {
      this.#handlers.delete(method);
      for (const dispose of streams) {
        dispose(new TransportError(Code.UNAVAILABLE, `no longer handled: ${method}`));
      }
    });
  }
}
