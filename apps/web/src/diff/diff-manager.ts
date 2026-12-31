import type { DiffSource, Diffs } from '@elsewise/frontend-plugin';
import type { Scope, ValueListenable } from '@elsewise/otherwise';
import { SortedSet } from '@/collection/sorted-set';

/**
 * The sources that files can be diffed against as plugins see them.
 */
export class DiffManager implements Diffs {
  readonly #added = new SortedSet<DiffSource>('Diff source');

  get sources(): ValueListenable<readonly DiffSource[]> {
    return this.#added.items;
  }

  get(id: string): DiffSource | null {
    return this.#added.items.peek().find((source) => source.id === id) ?? null;
  }

  addSources(scope: Scope, sources: readonly DiffSource[]): void {
    if (scope.disposed) {
      return;
    }

    scope.add(this.#added.add(sources));
  }
}
