import type { DiffSource, Diffs, Scope, Signal } from '@elsewise/frontend-plugin';
import { useApplicationManager } from '@/application-context';
import { SortedSet } from '@/collection/sorted-set';
import { useSignal } from '@/signals';

/**
 * The sources that files can be diffed against as plugins see them.
 */
export class DiffManager implements Diffs {
  readonly #added = new SortedSet<DiffSource>('Diff source');

  get sources(): Signal<readonly DiffSource[]> {
    return this.#added.items;
  }

  addSources(scope: Scope, sources: readonly DiffSource[]): void {
    if (scope.disposed) {
      return;
    }

    scope.add(this.#added.add(sources));
  }
}

export function useDiffs<T>(select: (diffs: DiffManager) => Signal<T>): T {
  return useSignal(select(useApplicationManager().diffs));
}
