import type { Link, ReactiveNode } from 'alien-signals/system';
import { isEqual } from './equal';
import { MUTABLE, trigger } from './graph';

// TODO: Compare with the value that the watchers last saw in `ValueNode.update`, which always returns `true`. A value
//  that is set and set back is not a change.
// TODO: Add `computed`, a value that is computed from those it watches on its first read after one of them changed.
// TODO: Throw on `set` while a computed is computing.
// TODO: Add `MapNotifier`, a map that is set one entry at a time and watched as a whole.
// TODO: Add `awaited`, a value that holds the state of a promise.
// TODO: Add `streamed`, a value that is set by a function that runs only while the value is watched.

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
}

/**
 * A value that can be read and written.
 */
export class ValueNotifier<T> implements ValueListenable<T> {
  readonly [VALUE_NODE] = new ValueNode();
  readonly #equals: (a: T, b: T) => boolean;
  #value: T;

  constructor(initial: T, options?: ValueNotifierOptions<T>) {
    this.#equals = options?.equals ?? isEqual;
    this.#value = initial;
  }

  peek(): T {
    return this.#value;
  }

  /**
   * Sets the value. Does nothing if they are equal.
   */
  set(value: T): void {
    if (this.#equals(this.#value, value)) {
      return;
    }

    this.#value = value;
    trigger(this[VALUE_NODE]);
  }
}

export class ValueNode implements ReactiveNode {
  flags = MUTABLE;
  subs?: Link;
  subsTail?: Link;

  update(): boolean {
    this.flags = MUTABLE;
    return true;
  }
}
