import { effect, type Watch } from './effect';
import { isEqual } from './equal';
import type { ValueNode } from './graph';
import type { Disposable, Scope } from './scope';
import { VALUE_NODE, type ValueListenable, ValueNotifier } from './value';
import { watchUnscoped } from './watcher';

/**
 * Represents an asynchronous value's current state.
 *
 * `loading` and `error` hold the previous value.
 */
export type AsyncValue<T> =
  { status: 'loading'; value?: T } | { status: 'data'; value: T } | { status: 'error'; error: unknown; value?: T };

/**
 * An awaited's context.
 */
export interface AwaitedContext {
  /**
   * The run's scope that is disposed after each run and when the awaited's scope is disposed.
   */
  scope: Scope;

  /**
   * Watches the given listenable, causing `load` to run again when it changes.
   *
   * Throws an error if called across an async gap.
   */
  watch: Watch;
}

/**
 * An asynchronous value.
 */
export interface PromiseListenable<T> extends ValueListenable<AsyncValue<T>> {
  /**
   * Returns a promise without subscribing to the value.
   *
   * The same promise is returned until the value is loaded again or set.
   */
  peekPromise(): Promise<T>;
}

/**
 * An asynchronous value that can be set and loaded again.
 */
export interface PromiseNotifier<T> extends PromiseListenable<T> {
  /**
   * Sets the value. The result of a load that is still running is ignored.
   *
   * The value is replaced when it is loaded again, including by a load that the same batch already queued:
   *
   * ```ts
   * user.retry();
   * user.set('Grace');
   * user.peek(); // { status: 'data', value: 'Grace' }
   * ```
   *
   * ```ts
   * batch(() => {
   *   user.retry();
   *   user.set('Grace');
   * });
   * user.peek(); // { status: 'loading', value: 'Grace' }
   * ```
   */
  set(value: T): void;

  /**
   * Reload the value.
   */
  retry(): void;
}

/**
 * Runs `load` immediately, then whenever a value it watches changes, until `scope` is disposed.
 *
 * Errors thrown inside `load` become a value.
 */
export function awaited<T>(scope: Scope, load: (context: AwaitedContext) => Promise<T>): PromiseNotifier<T> {
  return new Awaited(scope, load);
}

class Awaited<T> implements PromiseNotifier<T> {
  readonly [VALUE_NODE]: ValueNode;
  readonly #state = new ValueNotifier<AsyncValue<T>>({ status: 'loading' });
  readonly #attempt = new ValueNotifier(0);
  readonly #scope: Scope;
  #completer = Promise.withResolvers<T>();
  #monotonic = 0;

  constructor(scope: Scope, load: (context: AwaitedContext) => Promise<T>) {
    this.#scope = scope;
    this[VALUE_NODE] = this.#state[VALUE_NODE];
    this.#completer.promise.catch(() => {});
    scope.add(() => {
      if (this.#state.peek().status === 'loading') {
        this.#fail(new Error('awaited was disposed'));
      }
    });

    effect(scope, ({ watch, scope }) => {
      watch(this.#attempt);

      const previous = this.#state.peek();
      if (previous.status !== 'loading') {
        this.#completer = Promise.withResolvers();
        this.#completer.promise.catch(() => {});
      }

      this.#state.set('value' in previous ? { status: 'loading', value: previous.value } : { status: 'loading' });

      const run = this.#monotonic;
      let result: Promise<T>;
      try {
        result = load({ watch, scope });
      } catch (error) {
        if (!scope.disposed && run === this.#monotonic) {
          this.#fail(error);
        }

        return;
      }

      result.then(
        (value) => {
          if (scope.disposed || run !== this.#monotonic) {
            return;
          }

          const previous = this.#state.peek();
          let equal: boolean;
          try {
            equal = 'value' in previous && isEqual(previous.value, value);
          } catch (error) {
            this.#fail(error);
            return;
          }

          const next = equal ? (previous.value as T) : value;
          this.#completer.resolve(next);
          this.#state.set({ status: 'data', value: next });
        },
        (error: unknown) => {
          if (!scope.disposed && run === this.#monotonic) {
            this.#fail(error);
          }
        },
      );
    });
  }

  #fail(error: unknown) {
    const previous = this.#state.peek();
    this.#completer.reject(error);
    this.#state.set(
      'value' in previous ? { status: 'error', error, value: previous.value } : { status: 'error', error },
    );
  }

  peek(): AsyncValue<T> {
    return this.#state.peek();
  }

  peekPromise(): Promise<T> {
    return this.#completer.promise;
  }

  watchUnscoped(listener: (value: AsyncValue<T>) => void): Disposable {
    return watchUnscoped(this, listener);
  }

  set(value: T): void {
    if (this.#scope.disposed) {
      return;
    }

    const previous = this.#state.peek();
    const equal = 'value' in previous && isEqual(previous.value, value);
    if (previous.status === 'data' && equal) {
      return;
    }

    const next = equal ? (previous.value as T) : value;
    this.#monotonic++;
    if (previous.status !== 'loading') {
      this.#completer = Promise.withResolvers();
    }

    this.#completer.resolve(next);
    this.#state.set({ status: 'data', value: next });
  }

  retry(): void {
    this.#attempt.set(this.#attempt.peek() + 1);
  }
}
