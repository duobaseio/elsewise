import type { Link } from 'alien-signals/system';
import { isEqual } from './equal';
import { MUTABLE, trigger, type ValueNode } from './graph';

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

class ValueNotifierNode implements ValueNode {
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
