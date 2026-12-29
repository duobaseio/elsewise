import type { Link, ReactiveNode } from 'alien-signals/system';
import { checkDirty, DIRTY, flush, NONE, PENDING, refreshDependencies, track, untrack, WATCHING } from './graph';
import type { Disposable, DisposableScope, Scope } from './scope';
import type { ValueListenable } from './value';

// TODO: Run effects in the order they were created.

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
 * It is safe to set a value that is also watched:
 *
 * ```ts
 * effect(scope, ({ watch }) => count.set(watch(count) + 1)); // Does not re-run the effect.
 * ```
 *
 * Errors thrown inside `run` are forwarded to the scope's error handler, unless they are a promise's rejection after
 * the run's scope is disposed.
 */
export function effect(scope: Scope, run: (context: EffectContext) => void | Promise<void>): Disposable {
  const effect = new Effect(scope, run);
  return () => effect.dispose();
}

export class Effect implements ReactiveNode {
  flags = WATCHING | DIRTY;
  deps?: Link;
  depsTail?: Link;
  readonly #scope: Scope;
  readonly #run: (context: EffectContext) => void | Promise<void>;
  #current: DisposableScope | undefined;

  constructor(scope: Scope, run: (context: EffectContext) => void | Promise<void>) {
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
      this.#current?.dispose();
      // An abort listener of the run's scope may have disposed the effect or its scope.
      if (this.flags === NONE || this.#scope.disposed) {
        return;
      }

      const scope = this.#scope.child();
      this.#current = scope;

      let failure: { error: unknown } | undefined;
      try {
        track(this, WATCHING, (watch) => {
          const result = this.#run({ watch, scope });
          if (result instanceof Promise) {
            result.catch((error: unknown) => {
              if (!scope.disposed) {
                this.#scope.handle(error);
              }
            });
          }
        });
      } catch (error) {
        failure = { error };
      }

      if (this.flags !== NONE) {
        this.flags = WATCHING;
      }
      refreshDependencies(this);

      if (failure !== undefined) {
        // This needs to be lass since a scope's error handler MAY set a value that this effect watches.
        // Doing this last ensures that the effect will re-run.
        this.#scope.handle(failure.error);
      }

      flush();
    } else {
      this.flags = WATCHING;
    }
  }

  abort(error: unknown): void {
    this.dispose();
    this.#scope.handle(error);
  }

  dispose(): void {
    untrack(this);
    this.#current?.dispose();
  }
}
