import type { DiffSource, DiffSourceGroup, Diffs, Disposable, Scope } from '@elsewise/frontend-plugin';
import { useCallback, useSyncExternalStore } from 'react';
import { useApplicationManager } from '@/application-context';

/**
 * The sources that files can be diffed against as plugins see them.
 */
export class DiffManager implements Diffs {
  private readonly listeners = new Set<() => void>();
  private added: readonly (readonly DiffSourceGroup[])[] = [];
  private currentGroups: readonly DiffSourceGroup[] = [];
  private currentSources: readonly DiffSource[] = [];

  /**
   * The groups, one per id, sorted by order, with their sources sorted by order.
   */
  get groups(): readonly DiffSourceGroup[] {
    return this.currentGroups;
  }

  /**
   * The sources of every group, in the groups' order.
   */
  get sources(): readonly DiffSource[] {
    return this.currentSources;
  }

  add(scope: Scope, groups: readonly DiffSourceGroup[]): void {
    if (scope.disposed) {
      return;
    }

    const added = [...groups];
    this.added = [...this.added, added];
    this.currentGroups = this.merge(this.added.flat());
    this.currentSources = this.currentGroups.flatMap((group) => group.sources);
    this.notify();
    scope.add(() => {
      this.added = this.added.filter((other) => other !== added);
      this.currentGroups = this.merge(this.added.flat());
      this.currentSources = this.currentGroups.flatMap((group) => group.sources);
      this.notify();
    });
  }

  /**
   * Registers a `listener` that is called when groups are added or removed.
   *
   * Returns a disposable that unregisters the `listener`.
   */
  onChange(listener: () => void): Disposable {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  // Merges the groups that share an id, sorted. `order` comes from the first group that sets it, and a source whose id
  // came earlier is skipped.
  private merge(groups: readonly DiffSourceGroup[]): DiffSourceGroup[] {
    const merged = new Map<string, { order?: number; sources: DiffSource[] }>();
    const ids = new Set<string>();
    for (const group of groups) {
      let existing = merged.get(group.id);
      if (existing === undefined) {
        existing = { ...(group.order === undefined ? {} : { order: group.order }), sources: [] };
        merged.set(group.id, existing);
      } else if (group.order !== undefined) {
        if (existing.order === undefined) {
          existing.order = group.order;
        } else if (existing.order !== group.order) {
          console.warn(`Diff source group ${group.id} already has order ${existing.order}, ignoring ${group.order}`);
        }
      }

      for (const source of group.sources) {
        if (ids.has(source.id)) {
          console.warn(`Diff source ${source.id} was already added`);
          continue;
        }

        ids.add(source.id);
        existing.sources.push(source);
      }
    }

    return Array.from(merged, ([id, group]) => ({
      id,
      ...group,
      sources: group.sources.sort(
        (a, b) =>
          (a.order ?? Number.POSITIVE_INFINITY) - (b.order ?? Number.POSITIVE_INFINITY) ||
          a.label.localeCompare(b.label),
      ),
    })).sort(
      (a, b) =>
        (a.order ?? Number.POSITIVE_INFINITY) - (b.order ?? Number.POSITIVE_INFINITY) || a.id.localeCompare(b.id),
    );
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
