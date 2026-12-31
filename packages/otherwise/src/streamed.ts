import { effect } from './effect';
import type { ValueNode } from './graph';
import type { Disposable, Scope } from './scope';
import { VALUE_NODE, type ValueListenable, ValueNotifier } from './value';
import { watchUnscoped } from './watcher';

/**
 * A streamed's context.
 */
export interface StreamedContext<T> {
  /**
   * The run's scope that is disposed when the streamed's scope is disposed.
   */
  scope: Scope;

  /**
   * Sets the value. Does nothing if they are equal or the scope is disposed.
   */
  set: (value: T) => void;
}

/**
 * Runs `start` immediately, which sets the value until `scope` is disposed.
 *
 * The value is `initial` until `start` sets it.
 *
 * Errors thrown inside `start` are forwarded to the scope's error handler. The run's scope is not disposed until
 * `scope` is.
 */
export function streamed<T>(
  scope: Scope,
  initial: T,
  start: (context: StreamedContext<T>) => void | Promise<void>,
): ValueListenable<T> {
  return new Streamed(scope, initial, start);
}

class Streamed<T> implements ValueListenable<T> {
  readonly [VALUE_NODE]: ValueNode;
  readonly #state: ValueNotifier<T>;

  constructor(scope: Scope, initial: T, start: (context: StreamedContext<T>) => void | Promise<void>) {
    this.#state = new ValueNotifier(initial);
    this[VALUE_NODE] = this.#state[VALUE_NODE];

    effect(scope, ({ scope }) =>
      start({
        scope,
        set: (value) => {
          if (!scope.disposed) {
            this.#state.set(value);
          }
        },
      }),
    );
  }

  peek(): T {
    return this.#state.peek();
  }

  watchUnscoped(listener: () => void): Disposable {
    return watchUnscoped(this[VALUE_NODE], listener);
  }
}
