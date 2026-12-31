import type { Link } from 'alien-signals/system';
import { DIRTY, LIMIT, linkValue, refreshDependencies, untrack, WATCHING, type WatchNode } from './graph';
import { type Disposable, report } from './scope';
import { VALUE_NODE, type ValueListenable } from './value';

/**
 * Calls `listener` with `value`'s value after it changes, until the returned function is called.
 */
export function watchUnscoped<T>(value: ValueListenable<T>, listener: (value: T) => void): Disposable {
  const watcher = new Watcher(value, listener);
  return () => watcher.dispose();
}

class Watcher<T> implements WatchNode {
  flags = WATCHING;
  deps?: Link;
  depsTail?: Link;
  #value: ValueListenable<T> | undefined;
  readonly #listener: (value: T) => void;

  constructor(value: ValueListenable<T>, listener: (value: T) => void) {
    this.#value = value;
    this.#listener = listener;
    linkValue(value[VALUE_NODE], this);
  }

  update(limited = false): boolean {
    refreshDependencies(this);
    // A computed that runs again in the refresh may have disposed this.
    const source = this.#value;
    if (source === undefined) {
      return false;
    }

    const changed = (this.flags & DIRTY) !== 0;
    this.flags = WATCHING;
    if (!changed) {
      return false;
    }

    if (limited) {
      this.abort(new Error(`listener was called more than ${LIMIT} times in one flush`));
      return false;
    }

    let value: T;
    try {
      value = source.peek();
    } catch (error) {
      report('Watched value failed', error);
      return false;
    }

    try {
      this.#listener(value);
    } catch (error) {
      report('Unscoped listener failed', error);
    }
    return true;
  }

  abort(error: unknown): void {
    this.dispose();
    report('Unscoped listener failed', error);
  }

  dispose(): void {
    this.#value = undefined;
    untrack(this);
  }
}
