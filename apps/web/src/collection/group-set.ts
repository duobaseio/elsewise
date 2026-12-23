import type { Disposable, ReadonlySignal } from '@elsewise/frontend-plugin';
import { type IObservableValue, observable } from 'mobx';

interface Group<T> {
  readonly id: string;
  readonly order?: number;
  readonly in?: string;
  readonly items: readonly T[];
}

/**
 * A set of grouped items, keyed by group id, in order of addition.
 *
 * Each group's items are also in order of addition. Groups with the same id are merged.
 */
export class GroupSet<T> {
  readonly #groups: IObservableValue<readonly Group<T>[]>;
  readonly #kind: string;
  #added: readonly (readonly Group<T>[])[];

  constructor(defaults: readonly Group<T>[], kind: string) {
    this.#added = [defaults];
    this.#groups = observable.box<readonly Group<T>[]>(this.#merge(this.#added.flat()), { deep: false });
    this.#kind = kind;
  }

  /**
   * The groups, one per id, in order of first addition.
   */
  get groups(): ReadonlySignal<readonly Group<T>[]> {
    return this.#groups;
  }

  /**
   * Adds `groups` until the returned disposable is disposed.
   */
  add(groups: readonly Group<T>[]): Disposable {
    const added = [...groups];
    this.#added = [...this.#added, added];
    this.#groups.set(this.#merge(this.#added.flat()));
    return () => {
      this.#added = this.#added.filter((other) => other !== added);
      this.#groups.set(this.#merge(this.#added.flat()));
    };
  }

  // Merges the groups that share an id. Their items stay in order of addition, and `order` and `in` come from the first
  // group that sets them.
  #merge(groups: readonly Group<T>[]): Group<T>[] {
    const merged = new Map<string, { order?: number; in?: string; items: T[] }>();
    for (const group of groups) {
      const existing = merged.get(group.id);
      if (existing === undefined) {
        merged.set(group.id, {
          ...(group.order === undefined ? {} : { order: group.order }),
          ...(group.in === undefined ? {} : { in: group.in }),
          items: [...group.items],
        });
        continue;
      }

      if (group.order !== undefined) {
        if (existing.order === undefined) {
          existing.order = group.order;
        } else if (existing.order !== group.order) {
          console.warn(`${this.#kind} group ${group.id} already has order ${existing.order}, ignoring ${group.order}`);
        }
      }

      if (group.in !== undefined) {
        if (existing.in === undefined) {
          existing.in = group.in;
        } else if (existing.in !== group.in) {
          console.warn(`${this.#kind} group ${group.id} is already in ${existing.in}, ignoring ${group.in}`);
        }
      }

      existing.items.push(...group.items);
    }

    return Array.from(merged, ([id, group]) => ({ id, ...group }));
  }
}
