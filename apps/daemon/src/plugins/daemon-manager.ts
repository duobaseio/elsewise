import type { MessageInitShape } from '@bufbuild/protobuf';
import type { CallHandler, Daemon, Scope, StreamHandler } from '@elsewise/daemon-plugin';
import { Code, type HandlerContext, TransportError } from '@elsewise/transport';
import type {
  CallRequest,
  CallResponseSchema,
  StreamRequest,
  StreamResponseSchema,
} from '../gen/elsewise/daemon/plugin/v1/plugin_service_pb';
import { AgentManager } from './agent-manager';
import type { SettingsManager } from './settings-manager';
import { TerminalManager } from './terminal-manager';

interface ScopedHandler<T> {
  handler: T;
  scope: Scope;
  disposal: AbortSignal;
}

/**
 * The daemon as the plugins in the plugin host see it.
 */
export class DaemonManager implements Daemon {
  readonly settings: SettingsManager;
  readonly agents = new AgentManager();
  readonly terminals = new TerminalManager();
  readonly #callHandlers = new Map<string, ScopedHandler<CallHandler>>();
  readonly #streamHandlers = new Map<string, ScopedHandler<StreamHandler>>();
  #change = Promise.withResolvers<void>();
  #ready = false;

  constructor(settings: SettingsManager) {
    this.settings = settings;
  }

  /**
   * Clears all unhandled calls and streams when called after all plugins are enabled.
   */
  ready(): void {
    this.#ready = true;
    this.#change.resolve();
  }

  handleCall(scope: Scope, method: string, handler: CallHandler): void {
    this.#handle(this.#callHandlers, scope, method, handler);
  }

  handleStream(scope: Scope, method: string, handler: StreamHandler): void {
    this.#handle(this.#streamHandlers, scope, method, handler);
  }

  #handle<T>(handlers: Map<string, ScopedHandler<T>>, scope: Scope, method: string, handler: T): void {
    const key = `${scope.id} ${method}`;
    if (scope.disposed) {
      console.error(`Plugin ${scope.id} cannot handle ${method}: its scope is disposed`);
      return;
    }

    if (handlers.get(key)?.scope.disposed === false) {
      console.error(`Plugin ${scope.id} already handles ${method}`);
      return;
    }

    const disposal = new AbortController();
    const scoped = { handler, scope, disposal: disposal.signal };
    handlers.set(key, scoped);
    this.#change.resolve();
    this.#change = Promise.withResolvers();
    scope.add(() => {
      if (handlers.get(key) === scoped) {
        handlers.delete(key);
      }
      disposal.abort(new TransportError(Code.UNAVAILABLE, `${scope.id} no longer handles ${method}`));
    });
  }

  async call(
    { pluginId, method, payload }: CallRequest,
    { signal }: HandlerContext,
  ): Promise<MessageInitShape<typeof CallResponseSchema>> {
    const { handler, disposal } = await this.#handler(this.#callHandlers, pluginId, method, signal);
    const response = (async () => handler(payload, AbortSignal.any([signal, disposal])))();
    return { payload: await this.#untilAborted(response, disposal) };
  }

  async *stream(
    requests: AsyncIterable<StreamRequest>,
    { signal }: HandlerContext,
  ): AsyncGenerator<MessageInitShape<typeof StreamResponseSchema>> {
    const iterator = requests[Symbol.asyncIterator]();
    const first = await iterator.next();
    if (first.done || first.value.kind.case !== 'open') {
      throw new TransportError(Code.INVALID_ARGUMENT, 'the first request must open the stream');
    }

    const { pluginId, method } = first.value.kind.value;
    const { handler, disposal } = await this.#handler(this.#streamHandlers, pluginId, method, signal);
    const violation = new AbortController();
    const ended = AbortSignal.any([disposal, violation.signal]);
    const payloads = (async function* () {
      while (true) {
        const next = await iterator.next();
        if (next.done) {
          return;
        }

        if (next.value.kind.case !== 'payload') {
          violation.abort(new TransportError(Code.INVALID_ARGUMENT, 'only the first request opens the stream'));
          return;
        }

        yield next.value.kind.value;
      }
    })();

    const responses = handler(payloads, AbortSignal.any([signal, ended]))[Symbol.asyncIterator]();
    try {
      while (true) {
        const next = await this.#untilAborted(responses.next(), ended);
        if (next.done) {
          return;
        }
        yield { payload: next.value };
      }
    } finally {
      void responses.return?.().catch(() => {});
    }
  }

  async #handler<T>(handlers: Map<string, ScopedHandler<T>>, pluginId: string, method: string, signal: AbortSignal) {
    const key = `${pluginId} ${method}`;
    // TODO: Waits forever if a plugin never finishes onEnable. Bounded once onEnable has a time limit.
    while (!this.#ready && !handlers.has(key)) {
      await this.#change.promise;
    }

    if (signal.aborted) {
      throw new TransportError(Code.CANCELLED, 'cancelled by the requester');
    }

    const handler = handlers.get(key);
    if (handler === undefined) {
      throw new TransportError(Code.UNIMPLEMENTED, `${pluginId} does not handle ${method}`);
    }
    return handler;
  }

  #untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
    return new Promise((resolve, reject) => {
      const abort = () => reject(signal.reason);
      if (signal.aborted) {
        abort();
        return;
      }

      signal.addEventListener('abort', abort, { once: true });
      void promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
    });
  }
}
