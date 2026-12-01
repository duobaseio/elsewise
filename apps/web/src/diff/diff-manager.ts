import type { DiffSource, Diffs, Disposable, Scope } from '@elsewise/frontend-plugin';
import { useCallback, useSyncExternalStore } from 'react';
import { useApplicationManager } from '@/application-context';
import { SortedSet } from '@/collections/sorted-set';

/**
 * The sources that files can be diffed against as plugins see them.
 */
export class DiffManager implements Diffs {
  private readonly listeners = new Set<() => void>();
  private readonly added = new SortedSet<DiffSource>('Diff source', () => this.notify());

  list(): readonly DiffSource[] {
    return this.added.items;
  }

  get(id: string): DiffSource | null {
    return this.added.items.find((source) => source.id === id) ?? null;
  }

  addSources(scope: Scope, sources: readonly DiffSource[]): void {
    if (scope.disposed) {
      return;
    }

    scope.add(this.added.add(sources));
  }

  /**
   * Registers a `listener` that is called when sources are added or removed.
   *
   * Returns a disposable that unregisters the `listener`.
   */
  onChange(listener: () => void): Disposable {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch (error) {
        console.error('Diff listener failed', error);
      }
    }
  }
}

/**
 * Returns what `select` reads of the diff sources.
 */
export function useDiffManager<T>(select: (diffs: DiffManager) => T): T {
  const diffs = useApplicationManager().diffs;
  const subscribe = useCallback((listener: () => void) => diffs.onChange(listener), [diffs]);
  return useSyncExternalStore(subscribe, () => select(diffs));
}
