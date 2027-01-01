import { type Disposable, type ValueListenable, ValueNotifier } from '@elsewise/otherwise';
import { byOrderThenId } from '@/collection/order';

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
  #added: readonly (readonly Group<T>[])[];
  readonly #current: ValueNotifier<readonly Group<T>[]>;
  readonly #name: string;

  constructor(defaults: readonly Group<T>[], name: string) {
    this.#name = name;
    this.#added = [defaults];
    this.#current = new ValueNotifier<readonly Group<T>[]>(this.#merge(this.#added.flat()));
  }

  /**
   * The groups, one per id, in order of first addition.
   */
  get groups(): ValueListenable<readonly Group<T>[]> {
    return this.#current;
  }

  /**
   * Adds `groups` until the returned disposable is disposed.
   */
  add(groups: readonly Group<T>[]): Disposable {
    const added = [...groups];
    this.#added = [...this.#added, added];
    this.#current.set(this.#merge(this.#added.flat()));
    return () => {
      this.#added = this.#added.filter((other) => other !== added);
      this.#current.set(this.#merge(this.#added.flat()));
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
          console.warn(`${this.#name} group ${group.id} already has order ${existing.order}, ignoring ${group.order}`);
        }
      }

      if (group.in !== undefined) {
        if (existing.in === undefined) {
          existing.in = group.in;
        } else if (existing.in !== group.in) {
          console.warn(`${this.#name} group ${group.id} is already in ${existing.in}, ignoring ${group.in}`);
        }
      }

      existing.items.push(...group.items);
    }

    return Array.from(merged, ([id, group]) => ({ id, ...group }));
  }
}

/**
 * A set of items, keyed by id and sorted by `order`, then `id`, in ascending order.
 *
 * Items without `order` are last.
 */
export class SortedSet<T extends { readonly id: string; readonly order?: number }> {
  #added: readonly (readonly T[])[] = [];
  readonly #current = new ValueNotifier<readonly T[]>([]);
  readonly #kind: string;

  constructor(kind: string) {
    this.#kind = kind;
  }

  get items(): ValueListenable<readonly T[]> {
    return this.#current;
  }

  add(items: readonly T[]): Disposable {
    const added = [...items];
    this.#added = [...this.#added, added];
    this.#update();
    return () => {
      this.#added = this.#added.filter((other) => other !== added);
      this.#update();
    };
  }

  #update() {
    const ids = new Set<string>();
    const items: T[] = [];
    for (const item of this.#added.flat()) {
      if (ids.has(item.id)) {
        console.warn(`${this.#kind} ${item.id} was already added`);
        continue;
      }

      ids.add(item.id);
      items.push(item);
    }
    this.#current.set(items.sort(byOrderThenId));
  }
}
