import type { Link } from 'alien-signals/system';
import {
  DIRTY,
  LIMIT,
  linkValue,
  NONE,
  refreshDependencies,
  untrack,
  type ValueNode,
  WATCHING,
  type WatchNode,
} from './graph';
import { type Disposable, report } from './scope';

/**
 * Calls `listener` after `value` changes, until the returned function is called.
 */
export function watchUnscoped(value: ValueNode, listener: () => void): Disposable {
  const watcher = new Watcher(value, listener);
  return () => watcher.dispose();
}

class Watcher implements WatchNode {
  flags = WATCHING;
  deps?: Link;
  depsTail?: Link;
  readonly #listener: () => void;

  constructor(value: ValueNode, listener: () => void) {
    this.#listener = listener;
    linkValue(value, this);
  }

  update(limited = false): boolean {
    refreshDependencies(this);
    // A computed that runs again in the refresh may have disposed this.
    if (this.flags === NONE) {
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

    try {
      this.#listener();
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
    untrack(this);
  }
}
