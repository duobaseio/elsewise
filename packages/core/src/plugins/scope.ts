import type { CustomScope, Disposable, Scope } from '@elsewise/plugin';

const DISPOSE_TIMEOUT = 15_000;

/**
 * The application's scope, which is never disposed.
 */
export const APPLICATION_SCOPE: Scope = {
  id: '@elsewise',
  disposed: false,
  add() {},
  child: () => new PluginScope('@elsewise'),
};

/**
 * A scope that a host creates for a plugin and disposes when the plugin is disabled.
 */
export class PluginScope implements CustomScope {
  readonly id: string;
  private parent: PluginScope | undefined;
  private children: (Disposable | PluginScope)[] = [];
  private pending: Promise<void> | undefined;

  constructor(id: string) {
    this.id = id;
  }

  get disposed(): boolean {
    return this.pending !== undefined || (this.parent?.disposed ?? false);
  }

  add(disposable: Disposable): void {
    if (this.disposed) {
      void this.release(disposable);
    } else {
      this.children.push(disposable);
    }
  }

  child(): CustomScope {
    const child = new PluginScope(this.id);
    if (this.disposed) {
      child.pending = Promise.resolve();
    } else {
      child.parent = this;
      this.children.push(child);
    }
    return child;
  }

  dispose(): Promise<void> {
    this.pending ??= Promise.resolve().then(async () => {
      if (this.parent !== undefined) {
        this.parent.children = this.parent.children.filter((entry) => entry !== this);
      }

      for (const entry of this.children.toReversed()) {
        await this.release(entry);
      }
      this.children = [];
    });
    return this.pending;
  }

  private async release(entry: Disposable | PluginScope) {
    if (entry instanceof PluginScope) {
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
      console.error(`Scope ${this.id} failed to dispose`, error);
    } finally {
      clearTimeout(timer);
    }
  }
}
