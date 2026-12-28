/**
 * A function that releases a resource when called. Returned promises are always awaited.
 */
export type Disposable = () => void | Promise<void>;

/**
 * An error middleware for a scope and its children. `next` passes an error on to the parent scope's.
 */
export type ErrorHandler = (error: unknown, scope: Scope, next: (error: unknown) => void) => void;

const DISPOSE_TIMEOUT = 15_000;

/**
 * A scope's options.
 */
export interface ScopeOptions {
  /**
   * The scope's human-readable label that is used for debugging.
   */
  label?: string;

  /**
   * Called when something in the scope fails.
   *
   * Defaults to its parent's.
   */
  onError?: ErrorHandler;
}

/**
 * A lifetime that disposables are bound to.
 */
export interface Scope {
  /**
   * The scope's id. It is propagated to, and shared by all
   */
  readonly id: string;

  /**
   * The scope's label. A child scope does not inherit it.
   */
  readonly label: string | undefined;

  /**
   * Whether the scope is disposed.
   */
  readonly disposed: boolean;

  /**
   * Adds a disposable that is disposed with the scope, in reverse order of adding.
   *
   * It is immediately disposed if this scope is already disposed.
   */
  add(disposable: Disposable): void;

  /**
   * Calls the scope's error handler with `error`.
   */
  handle(error: unknown): void;

  /**
   * Returns a new scope that is disposed with this scope each time the function is called.
   */
  child(options?: ScopeOptions): DisposableScope;

  /**
   * Returns a signal that is aborted when the scope is disposed.
   */
  toAbortSignal(): AbortSignal;
}

/**
 * A scope that can be manually disposed.
 */
export interface DisposableScope extends Scope {
  /**
   * Idempotently disposes the scope.
   */
  dispose(): Promise<void>;
}

/**
 * The reference implementation of {@link DisposableScope}.
 */
export class TreeScope implements DisposableScope {
  readonly id: string;
  readonly label: string | undefined;
  #parent: TreeScope | undefined;
  #children: (Disposable | TreeScope)[] = [];
  #pending: Promise<void> | undefined;
  #abort: AbortController | undefined;
  #onError: ErrorHandler | undefined;

  /**
   * Creates a {@link TreeScope} with the given id.
   *
   * @param id this scope's ID which is propagated to all children scopes.
   * @param options the options.
   */
  constructor(id: string, options?: ScopeOptions) {
    this.id = id;
    this.label = options?.label;
    this.#onError = options?.onError;
  }

  add(disposable: Disposable): void {
    if (this.disposed) {
      void this.#release(disposable);
    } else {
      this.#children.push(disposable);
    }
  }

  handle(error: unknown): void {
    this.#handle(error, this);
  }

  #handle(error: unknown, scope: Scope) {
    if (this.#onError === undefined) {
      this.#next(error, scope);
      return;
    }

    try {
      this.#onError(error, scope, (passed) => this.#next(passed, scope));
    } catch (thrown) {
      this.#next(thrown, scope);
    }
  }

  #next(error: unknown, scope: Scope) {
    if (this.#parent !== undefined) {
      this.#parent.#handle(error, scope);
      return;
    }

    // Node has no `reportError`.
    const message =
      scope.label === undefined ? `Scope ${scope.id} failed` : `Scope ${scope.id} (${scope.label}) failed`;
    const reportError: unknown = Reflect.get(globalThis, 'reportError');
    if (typeof reportError === 'function') {
      reportError(new Error(message, { cause: error }));
    } else {
      console.error(message, error);
    }
  }

  child(options?: ScopeOptions): TreeScope {
    const child = new TreeScope(this.id, options);
    child.#parent = this;
    if (this.disposed) {
      child.#pending = Promise.resolve();
    } else {
      this.#children.push(child);
    }
    return child;
  }

  toAbortSignal(): AbortSignal {
    this.#abort ??= new AbortController();
    if (this.disposed) {
      this.#abort.abort();
    }
    return this.#abort.signal;
  }

  dispose(): Promise<void> {
    if (this.#pending === undefined) {
      this.#pending = Promise.resolve().then(async () => {
        if (this.#parent !== undefined) {
          this.#parent.#children = this.#parent.#children.filter((entry) => entry !== this);
        }

        for (const entry of this.#children.toReversed()) {
          await this.#release(entry);
        }
        this.#children = [];
      });
      this.#abortSignals();
    }
    return this.#pending;
  }

  #abortSignals() {
    this.#abort?.abort();
    for (const entry of this.#children) {
      if (entry instanceof TreeScope) {
        entry.#abortSignals();
      }
    }
  }

  async #release(entry: Disposable | TreeScope) {
    if (entry instanceof TreeScope) {
      await entry.dispose();
      return;
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        entry(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error(`Took longer than ${DISPOSE_TIMEOUT}ms`)), DISPOSE_TIMEOUT);
        }),
      ]);
    } catch (error) {
      this.handle(error);
    } finally {
      clearTimeout(timer);
    }
  }

  get disposed(): boolean {
    return this.#pending !== undefined || (this.#parent?.disposed ?? false);
  }
}
