/**
 * A function that releases a resource when called.
 */
export type Disposable = () => void;

/**
 * An error middleware for a scope and its children. `next` passes an error on to the parent scope's.
 */
export type ErrorHandler = (error: unknown, scope: Scope, next: (error: unknown) => void) => void;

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
   * The scope that this scope is a child of.
   */
  readonly parent: Scope | undefined;

  /**
   * Whether the scope is disposed.
   */
  readonly disposed: boolean;

  /**
   * Adds a disposable that is called when the scope is disposed, in reverse order of adding.
   *
   * It is immediately called if this scope is already disposed.
   *
   * Returns a function that removes the disposable from the scope and calls it.
   */
  add(disposable: Disposable): Disposable;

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
   * Idempotently disposes the scope. Every disposable has been called once this returns.
   */
  dispose(): void;
}

/**
 * The reference implementation of {@link DisposableScope}.
 */
export class TreeScope implements DisposableScope {
  readonly id: string;
  readonly label: string | undefined;
  #parent: TreeScope | undefined;
  #children: (Disposable | TreeScope)[] = [];
  #disposed = false;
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

  get parent(): TreeScope | undefined {
    return this.#parent;
  }

  add(disposable: Disposable): Disposable {
    if (this.disposed) {
      this.#release(disposable);
      return () => {};
    }

    this.#children.push(disposable);
    return () => {
      const index = this.#children.indexOf(disposable);
      if (index !== -1) {
        this.#children.splice(index, 1);
        this.#release(disposable);
      }
    };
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

    report(scope.label === undefined ? `Scope ${scope.id} failed` : `Scope ${scope.id} (${scope.label}) failed`, error);
  }

  child(options?: ScopeOptions): TreeScope {
    const child = new TreeScope(this.id, options);
    child.#parent = this;
    if (!this.disposed) {
      this.addChild(child);
    }
    return child;
  }

  protected addChild(child: TreeScope): void {
    this.#children.push(child);
  }

  toAbortSignal(): AbortSignal {
    this.#abort ??= new AbortController();
    if (this.disposed) {
      this.#abort.abort();
    }
    return this.#abort.signal;
  }

  dispose(): void {
    if (this.#disposed) {
      return;
    }

    this.#disposed = true;
    this.#abortSignals();
    if (this.#parent !== undefined) {
      this.#parent.#children = this.#parent.#children.filter((entry) => entry !== this);
    }

    const children = this.#children;
    this.#children = [];
    for (const entry of children.toReversed()) {
      if (entry instanceof TreeScope) {
        entry.dispose();
      } else {
        this.#release(entry);
      }
    }
  }

  #abortSignals() {
    this.#abort?.abort();
    for (const entry of this.#children) {
      if (entry instanceof TreeScope) {
        entry.#abortSignals();
      }
    }
  }

  #release(disposable: Disposable) {
    try {
      // An async function is assignable to a disposable. Its rejection would otherwise be unhandled.
      const result: unknown = disposable();
      if (result instanceof Promise) {
        result.catch((error: unknown) => this.handle(error));
      }
    } catch (error) {
      this.handle(error);
    }
  }

  get disposed(): boolean {
    return this.#disposed || (this.#parent?.disposed ?? false);
  }
}

/**
 * Reports an error through `reportError`, or the console where that is missing.
 */
export function report(message: string, error: unknown): void {
  const reportError: unknown = Reflect.get(globalThis, 'reportError');
  if (typeof reportError === 'function') {
    reportError(new Error(message, { cause: error }));
  } else {
    console.error(message, error);
  }
}
