import type { Link } from 'alien-signals/system';
import { isEqual } from './equal';
import { MUTABLE, trigger, type ValueNode } from './graph';
import type { Disposable } from './scope';
import { watchUnscoped } from './watcher';

export const VALUE_NODE = Symbol('node');

/**
 * A value notifier's options.
 */
export interface ValueNotifierOptions<T> {
  /**
   * Returns whether two values are equal. Defaults to {@link isEqual}.
   */
  equals?: (a: T, b: T) => boolean;
}

/**
 * A value that can be read.
 */
export interface ValueListenable<T> {
  readonly [VALUE_NODE]: ValueNode;

  /**
   * Returns the current value.
   */
  peek(): T;

  /**
   * Calls `listener` after the value changes, until the returned function is called. It is not called with the
   * current value, and is called once for a batch.
   *
   * Errors thrown by `listener` are reported globally. A listener that keeps changing the value is stopped.
   *
   * ## Warning
   * The listener is not bound to a scope and therefore will never automatically be disposed. This makes it possible
   * for the listener and all values it transitively depends on to outlive a plugin.
   *
   * It is **strongly** recommended to use an `effect` instead.
   */
  watchUnscoped(listener: () => void): Disposable;
}

/**
 * A value that can be read and written.
 */
export class ValueNotifier<T> implements ValueListenable<T> {
  readonly [VALUE_NODE] = new ValueNotifierNode();
  readonly #equals: (a: T, b: T) => boolean;
  #current: T;

  constructor(initial: T, options?: ValueNotifierOptions<T>) {
    this.#equals = options?.equals ?? isEqual;
    this.#current = initial;
  }

  peek(): T {
    return this.#current;
  }

  watchUnscoped(listener: () => void): Disposable {
    return watchUnscoped(this[VALUE_NODE], listener);
  }

  /**
   * Sets the value. Does nothing if they are equal.
   */
  set(value: T): void {
    if (this.#equals(this.#current, value)) {
      return;
    }

    this.#current = value;
    trigger(this[VALUE_NODE]);
  }
}

export class ValueNotifierNode implements ValueNode {
  flags = MUTABLE;
  subs?: Link;
  subsTail?: Link;

  // Always update even if value A => B => A. MobX, Vue and Solid does too. Skipping it breaks effects that reset
  // watched values. See also: https://github.com/stackblitz/alien-signals/issues/99
  update(): boolean {
    this.flags = MUTABLE;
    return true;
  }

  unwatch(): void {}
}
