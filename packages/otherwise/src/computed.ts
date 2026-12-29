import type { Link } from 'alien-signals/system';
import type { Watch } from './effect';
import { isEqual } from './equal';
import { DIRTY, MUTABLE, refresh, track, unwatch, type ValueNode } from './graph';
import { VALUE_NODE, type ValueListenable } from './value';

// TODO: Keep an unwatched computed's result until a value it watched changes.
// TODO: Throw on a read of itself in a later run, and on a `set` while a computed is computing.

/**
 * A computed's options.
 */
export interface ComputedOptions<T> {
  /**
   * Returns whether two results are equal. Defaults to {@link isEqual}.
   */
  equals?: (a: T, b: T) => boolean;
}

/**
 * A computed's context.
 */
export interface ComputedContext {
  /**
   * Watches the given listenable, causing the computed to run again when it changes.
   */
  watch: Watch;
}

/**
 * A memoized value that runs on the first peek/watch, then whenever a value it watches changes, until `scope` is
 * disposed.
 */
export function computed<T>(run: (context: ComputedContext) => T, options?: ComputedOptions<T>): ValueListenable<T> {
  return new Computed(run, options);
}

class Computed<T> implements ValueListenable<T> {
  readonly [VALUE_NODE]: ComputedNode<T>;

  constructor(run: (context: ComputedContext) => T, options?: ComputedOptions<T>) {
    this[VALUE_NODE] = new ComputedNode(run, options?.equals ?? isEqual);
  }

  peek(): T {
    const node = this[VALUE_NODE];
    refresh(node);
    if (node.subs === undefined) {
      unwatch(node);
    }

    return node.current;
  }
}

class ComputedNode<T> implements ValueNode {
  flags = MUTABLE | DIRTY;
  deps?: Link;
  depsTail?: Link;
  subs?: Link;
  subsTail?: Link;
  readonly #run: (context: ComputedContext) => T;
  readonly #equals: (a: T, b: T) => boolean;
  #current: { value: T } | { error: unknown } | undefined;

  constructor(run: (context: ComputedContext) => T, equals: (a: T, b: T) => boolean) {
    this.#run = run;
    this.#equals = equals;
  }

  get current(): T {
    if (this.#current === undefined) {
      throw new Error('computed read itself');
    }

    if ('error' in this.#current) {
      throw this.#current.error;
    }

    return this.#current.value;
  }

  update(): boolean {
    let result: { value: T } | { error: unknown };
    try {
      result = { value: track(this, MUTABLE, (watch) => this.#run({ watch })) };
    } catch (error) {
      result = { error };
    }

    if (
      this.#current !== undefined &&
      'value' in this.#current &&
      'value' in result &&
      this.#equals(this.#current.value, result.value)
    ) {
      return false;
    }

    this.#current = result;
    return true;
  }
}
