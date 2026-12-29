import { defer } from './graph';
import type { Disposable, Scope } from './scope';

interface Entry<T> {
  scope: Scope;
  own: Scope;
  listener: (value: T) => void | Promise<void>;
}

/**
 * An event that can be listened to.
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
}

/**
 * An event that can be listened to and notified.
 */
export class Notifier<T> implements Listenable<T> {
  #listeners: Entry<T>[] = [];

  listen(scope: Scope, listener: (value: T) => void | Promise<void>): Disposable {
    // A scope of its own, so that removing the listener leaves nothing behind in `scope`.
    const own = scope.child();
    const entry: Entry<T> = { scope, own, listener };
    this.#listeners = [...this.#listeners, entry];

    own.add(() => {
      this.#listeners = this.#listeners.filter((other) => other !== entry);
    });
    return () => own.dispose();
  }

  /**
   * Calls the listeners with `value` after any queued effects, once the outermost batch or the containing effect has
   * ended.
   */
  notify(value: T): void {
    const listeners = this.#listeners;
    if (listeners.length === 0) {
      return;
    }

    defer(() => {
      for (const { scope, own, listener } of listeners) {
        if (own.disposed) {
          continue;
        }

        let result: void | Promise<void>;
        try {
          result = listener(value);
        } catch (error) {
          scope.handle(error);
          continue;
        }

        if (result instanceof Promise) {
          result.catch((error: unknown) => {
            if (!scope.disposed) {
              scope.handle(error);
            }
          });
        }
      }
    });
  }
}
