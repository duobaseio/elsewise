import { defer } from './graph';
import type { Disposable, Scope } from './scope';

interface Entry<T> {
  scope: Scope;
  listener: (value: T) => void | Promise<void>;
  removed: boolean;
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
    const entry: Entry<T> = { scope, listener, removed: false };
    this.#listeners = [...this.#listeners, entry];

    return scope.add(() => {
      entry.removed = true;
      this.#listeners = this.#listeners.filter((other) => other !== entry);
    });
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
      for (const { scope, listener, removed } of listeners) {
        if (removed || scope.disposed) {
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
