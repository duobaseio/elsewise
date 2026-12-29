import type { Link, ReactiveNode } from 'alien-signals/system';
import { isEqual } from './equal';
import { MUTABLE, trigger } from './graph';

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
  readonly [VALUE_NODE]: ValueNotifierNode<T>;
  readonly #equals: (a: T, b: T) => boolean;

  constructor(initial: T, options?: ValueNotifierOptions<T>) {
    this.#equals = options?.equals ?? isEqual;
    this[VALUE_NODE] = new ValueNotifierNode(initial, this.#equals);
  }

  peek(): T {
    return this[VALUE_NODE].current;
  }

  /**
   * Sets the value. Does nothing if they are equal.
   */
  set(value: T): void {
    const node = this[VALUE_NODE];
    if (this.#equals(node.current, value)) {
      return;
    }

    node.current = value;
    trigger(node);
  }
}

export interface ValueNode extends ReactiveNode {
  update(): boolean;
}

class ValueNotifierNode<T> implements ValueNode {
  flags = MUTABLE;
  subs?: Link;
  subsTail?: Link;
  current: T;
  #previous: T;
  readonly #equals: (a: T, b: T) => boolean;

  constructor(initial: T, equals: (a: T, b: T) => boolean) {
    this.current = initial;
    this.#previous = initial;
    this.#equals = equals;
  }

  update(): boolean {
    this.flags = MUTABLE;
    const changed = !this.#equals(this.#previous, this.current);
    this.#previous = this.current;
    return changed;
  }
}
