import { type Disposable, type Scope, TreeScope } from '@elsewise/otherwise';

class ApplicationScope extends TreeScope {
  override add(disposable: Disposable): Disposable {
    let disposed = false;
    return () => {
      if (disposed) {
        return;
      }

      disposed = true;
      try {
        const result: unknown = disposable();
        if (result instanceof Promise) {
          result.catch((error: unknown) => this.handle(error));
        }
      } catch (error) {
        this.handle(error);
      }
    };
  }

  protected override addChild(): void {}
}

/**
 * The application's scope, which is never disposed.
 */
export const APPLICATION_SCOPE: Scope = new ApplicationScope('@elsewise');
