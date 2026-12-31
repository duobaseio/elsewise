import type { Link } from 'alien-signals/system';
import {
  checkDirty,
  DIRTY,
  flush,
  LIMIT,
  NONE,
  PENDING,
  refreshDependencies,
  track,
  untrack,
  WATCHING,
  type WatchNode,
} from './graph';
import type { Disposable, DisposableScope, Scope } from './scope';
import type { ValueListenable } from './value';

const effects = new WeakMap<Scope, Effect>();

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

export class Effect implements WatchNode {
  flags = WATCHING | DIRTY;
  deps?: Link;
  depsTail?: Link;
  readonly parent: Effect | undefined;
  readonly #scope: Scope;
  readonly #run: (context: EffectContext) => void | Promise<void>;
  #current: DisposableScope | undefined;
  readonly #remove: Disposable;

  constructor(scope: Scope, run: (context: EffectContext) => void | Promise<void>) {
    for (let current: Scope | undefined = scope; current !== undefined; current = current.parent) {
      const parent = effects.get(current);
      if (parent !== undefined) {
        this.parent = parent;
        break;
      }
    }

    this.#scope = scope;
    this.#run = run;

    this.#remove = scope.add(() => {
      untrack(this);
      this.#current?.dispose();
    });
    this.update();
  }

  update(limited = false): boolean {
    if (this.#scope.disposed) {
      return false;
    }

    if (this.flags & DIRTY || (this.flags & PENDING && this.deps !== undefined && checkDirty(this.deps, this))) {
      if (limited) {
        this.abort(new Error(`effect ran more than ${LIMIT} times in one flush`));
        return false;
      }

      this.#current?.dispose();
      // An abort listener of the run's scope may have disposed the effect or its scope.
      if (this.flags === NONE || this.#scope.disposed) {
        return false;
      }

      const scope = this.#scope.child();
      this.#current = scope;
      effects.set(scope, this);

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
        // This needs to be last since a scope's error handler MAY set a value that this effect watches.
        // Doing this last ensures that the effect will re-run.
        this.#scope.handle(failure.error);
      }

      flush();
      return true;
    }

    this.flags = WATCHING;
    return false;
  }

  abort(error: unknown): void {
    this.dispose();
    this.#scope.handle(error);
  }

  dispose(): void {
    this.#remove();
  }
}
