import { LIMIT } from './graph';
import { type Disposable, report, type Scope } from './scope';

let depth = 0;
let aborted = false;

interface Entry<T> {
  scope: Scope | undefined;
  listener: (value: T) => void | Promise<void>;
  removed: boolean;
}

/**
 * An event that can be listened to.
 *
 * Listeners are called immediately, even in a batch.
 */
export interface Listenable<T> {
  /**
   * Calls `listener` on each notify, in the order the listeners were added, until `scope` is disposed.
   *
   * Errors thrown by `listener`, and its promise's rejection, are forwarded to the scope's error handler.
   *
   * Listeners that return a promise are not awaited.
   */
  listen(scope: Scope, listener: (value: T) => void | Promise<void>): Disposable;

  /**
   * Calls `listener` on each notify, in the order the listeners were added, until the returned function is called.
   *
   * Errors thrown by `listener`, and its promise's rejection until then, are reported globally.
   *
   * ## Warning
   * The listener is not bound to a scope and therefore will never automatically be disposed. This makes it possible
   * for the listener and everything it holds to outlive a plugin.
   *
   * It is **strongly** recommended to use {@link listen} instead.
   */
  listenUnscoped(listener: (value: T) => void | Promise<void>): Disposable;
}

/**
 * An event that can be listened to and notified.
 *
 * Listeners are called immediately, even in a batch.
 */
export class Notifier<T> implements Listenable<T> {
  #listeners: Entry<T>[] = [];

  listen(scope: Scope, listener: (value: T) => void | Promise<void>): Disposable {
    const entry: Entry<T> = { scope, listener, removed: false };
    this.#listeners = [...this.#listeners, entry];

    return scope.add(() => {
      entry.removed = true;
      this.#listeners = this.#listeners.filter((other) => other !== entry);
    });
  }

  listenUnscoped(listener: (value: T) => void | Promise<void>): Disposable {
    const entry: Entry<T> = { scope: undefined, listener, removed: false };
    this.#listeners = [...this.#listeners, entry];

    return () => {
      entry.removed = true;
      this.#listeners = this.#listeners.filter((other) => other !== entry);
    };
  }

  /**
   * Calls the listeners with `value`.
   *
   * Listeners are called immediately, even in a batch.
   */
  notify(value: T): void {
    // TODO: Explore syncing listenerables/notifiers with the engine.
    if (depth === LIMIT) {
      aborted = true;
      throw new Error(`notify nested more than ${LIMIT} deep`);
    }

    depth++;
    try {
      for (const entry of this.#listeners) {
        const { scope, listener } = entry;
        // Listeners that each notify again would otherwise retry at every level.
        if (aborted) {
          break;
        }

        if (entry.removed || scope?.disposed) {
          continue;
        }

        let result: void | Promise<void>;
        try {
          result = listener(value);
        } catch (error) {
          this.#handle(scope, error);
          continue;
        }

        if (result instanceof Promise) {
          result.catch((error: unknown) => {
            if (scope === undefined ? !entry.removed : !scope.disposed) {
              this.#handle(scope, error);
            }
          });
        }
      }
    } finally {
      depth--;
      if (depth === 0) {
        aborted = false;
      }
    }
  }

  #handle(scope: Scope | undefined, error: unknown) {
    if (scope === undefined) {
      report('Unscoped listener failed', error);
    } else {
      scope.handle(error);
    }
  }
}
