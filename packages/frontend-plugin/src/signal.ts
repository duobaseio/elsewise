import type { ReadonlySignal, Scope } from '@elsewise/plugin';
import * as mobx from 'mobx';

// TODO: Move beside `Signal` in `@elsewise/plugin` once daemon plugins share modules with the daemon. A daemon plugin bundles its own
// copy of the contract today, and a second copy does not react to the daemon's signals.

// TODO: Add a hook that returns a signal's value in a component and renders it again when the value changes.

export interface EffectOptions {
  /**
   * The effect's debug label.
   */
  readonly name?: string;
}

/**
 * Runs `run`, and again each time a signal it read changes, until `scope` is disposed.
 *
 * A function that `run` returns is called before the next run and when `scope` is disposed, to undo what the run did.
 */
export function effect(scope: Scope, run: () => undefined | (() => void), options: EffectOptions = {}): void {
  if (scope.disposed) {
    return;
  }

  let undo: undefined | (() => void);
  const stop = mobx.autorun(
    () => {
      const previous = undo;
      undo = undefined;
      if (previous !== undefined) {
        mobx.untracked(previous);
      }
      undo = run();
    },
    {
      ...options,
      onError: (error) => console.error(`Plugin ${scope.id} failed to run ${options.name ?? 'an effect'}`, error),
    },
  );

  scope.add(() => {
    stop();
    undo?.();
  });
}

/**
 * Returns a signal of what `compute` returns, computed again after a signal it read changes.
 */
export function computed<T>(compute: () => T): ReadonlySignal<T> {
  return mobx.computed(compute);
}
