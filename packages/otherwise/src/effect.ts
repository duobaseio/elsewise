import type { Link, ReactiveNode } from 'alien-signals/system';
import { checkDirty, DIRTY, flush, PENDING, track, untrack, WATCHING } from './graph';
import type { Disposable, DisposableScope, Scope } from './scope';
import type { ValueListenable } from './value';

// TODO: Stop an effect that runs more than 100 times in one flush. Two effects that set each other's values loop.
// TODO: Run effects in the order they were created.
// TODO: Handle an async `run`, which type-checks today. Send its rejection to the scope, where it is unhandled now,
//  and ignore that of a run that was superseded.
// TODO: Run once for several sets inside a `batch`.
// TODO: Skip a value that is set and set back before the effect runs.
// TODO: Let `watch` take a computed.
// TODO: Remove the links at once when the scope is disposed. `TreeScope.dispose` calls `dispose` a tick later.
// TODO: Remove the link that `watch` adds after the effect disposed itself in the same run.

/**
 * Watches the given listenable for changes.
 */
export type Watch = <T>(listenable: ValueListenable<T>) => T;

/**
 * An effect's context.
 */
export interface EffectContext {
  /**
   * The run's scope that is disposed after each run and when the effect is disposed.
   */
  scope: Scope;

  /**
   * Watches the given listenable, causing the effect to re-run when it changes.
   *
   * Throws an error if called across an async gap or outside an effect.
   */
  watch: Watch;
}

/**
 * Runs `run` immediately, then whenever a value it watches changes, until `scope` is disposed.
 *
 * Errors thrown inside `run` are forward to the scope's error handler.
 */
export function effect(scope: Scope, run: (context: EffectContext) => void): Disposable {
  const effect = new Effect(scope, run);
  return () => effect.dispose();
}

export class Effect implements ReactiveNode {
  flags = WATCHING | DIRTY;
  deps?: Link;
  depsTail?: Link;
  readonly #scope: Scope;
  readonly #run: (context: EffectContext) => void;
  #current: DisposableScope | undefined;

  constructor(scope: Scope, run: (context: EffectContext) => void) {
    this.#scope = scope;
    this.#run = run;

    scope.add(() => this.dispose());
    this.update();
  }

  update(): void {
    if (this.#scope.disposed) {
      return;
    }

    if (this.flags & DIRTY || (this.flags & PENDING && this.deps !== undefined && checkDirty(this.deps, this))) {
      void this.#current?.dispose();
      const scope = this.#scope.child();
      this.#current = scope;

      try {
        track(this, (watch) => this.#run({ watch, scope }));
      } catch (error) {
        this.#scope.handle(error);
      }
      flush();
    } else {
      this.flags = WATCHING;
    }
  }

  dispose(): void {
    untrack(this);
    void this.#current?.dispose();
  }
}
