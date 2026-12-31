import type { Link } from 'alien-signals/system';
import type { Watch } from './effect';
import { isEqual } from './equal';
import { DIRTY, MUTABLE, RECURSED_CHECK, refresh, track, untrack, type ValueNode } from './graph';
import type { Disposable, Scope } from './scope';
import { VALUE_NODE, type ValueListenable } from './value';
import { watchUnscoped } from './watcher';

/**
 * A computed's options.
 */
export interface ComputedOptions<T> {
  /**
   * Returns whether two results are equal. Defaults to {@link isEqual}.
   */
  equals?: (a: T, b: T) => boolean;

  /**
   * Keeps the result while nothing watches the computed, until the scope is disposed.
   */
  scope?: Scope;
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
 * A lazily computed value that:
 * * runs on every call to `peek()` if it is unwatched and unscoped (or its `scope` is disposed).
 * * otherwise runs on the first read, then again after a value it watches changes.
 *
 * A computed with a `scope` is held until the scope is disposed. Do not give a short-lived computed a long-lived
 * scope, as each one is not cleared until then.
 * ```ts
 * while (true) {
 *   // Leaks one computed per iteration until `scope` is disposed.
 *   computed(({ watch }) => watch(count) * 2, { scope }).peek();
 * }
 * ```
 *
 * Do not set values inside `run`. Doing so may result in an infinite loop or stale values.
 */
export function computed<T>(run: (context: ComputedContext) => T, options?: ComputedOptions<T>): ValueListenable<T> {
  // TODO: Memoize unwatched & unscoped computeds sometime in the distant future. It is fucking complicated.
  //  alien-signals links even without any watches. This causes a leak since there is nothing that unlinks them.
  //  See https://github.com/stackblitz/alien-signals/issues/79. They consider this "intended design". I say that design
  //  is stupid.
  return new Computed(run, options);
}

class Computed<T> implements ValueListenable<T> {
  readonly [VALUE_NODE]: ComputedNode<T>;

  constructor(run: (context: ComputedContext) => T, options?: ComputedOptions<T>) {
    this[VALUE_NODE] = new ComputedNode(run, options?.equals ?? isEqual, options?.scope);
  }

  peek(): T {
    const node = this[VALUE_NODE];
    refresh(node);
    if (node.subs === undefined) {
      node.unwatch();
    }

    return node.current;
  }

  watchUnscoped(listener: () => void): Disposable {
    return watchUnscoped(this[VALUE_NODE], listener);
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
  readonly #scope: Scope | undefined;
  #current: { value: T } | { error: unknown } | undefined;

  constructor(run: (context: ComputedContext) => T, equals: (a: T, b: T) => boolean, scope: Scope | undefined) {
    this.#run = run;
    this.#equals = equals;
    this.#scope = scope;

    scope?.add(() => {
      if (this.subs === undefined) {
        this.unwatch();
      }
    });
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
    if (this.flags & RECURSED_CHECK) {
      throw new Error('computed read itself');
    }

    let result: { value: T } | { error: unknown };
    try {
      // Dirty while it runs, so that a computed that depends on it is not taken as up to date.
      result = {
        value: track(this, MUTABLE | DIRTY, (watch) => {
          try {
            return this.#run({ watch });
          } finally {
            // Stays dirty if it was unwatched during the run.
            if (this.flags & RECURSED_CHECK) {
              this.flags &= ~DIRTY;
            }
          }
        }),
      };
    } catch (error) {
      result = { error };
    }

    if (this.#current !== undefined && 'value' in this.#current && 'value' in result) {
      try {
        if (this.#equals(this.#current.value, result.value)) {
          return false;
        }
      } catch (error) {
        result = { error };
      }
    }

    this.#current = result;
    return true;
  }

  unwatch(): void {
    // Stays linked to its dependencies, which keeps its result up to date, until its scope is disposed.
    if (this.#scope !== undefined && !this.#scope.disposed) {
      return;
    }

    if (this.deps !== undefined) {
      untrack(this);
    }

    this.flags = MUTABLE | DIRTY;
  }
}
