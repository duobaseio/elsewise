import type { Disposable, ReadonlySignal } from '@elsewise/frontend-plugin';
import { computed, observable } from 'mobx';
import { byOrderThenId } from '@/collection/order';

/**
 * A set of items, keyed by id and sorted by `order`, then `id`, in ascending order.
 *
 * Items without `order` are last.
 */
export class SortedSet<T extends { readonly id: string; readonly order?: number }> {
  readonly items: ReadonlySignal<readonly T[]>;
  readonly #added = observable.box<readonly (readonly T[])[]>([], { deep: false });
  readonly #kind: string;

  constructor(kind: string) {
    this.#kind = kind;
    this.items = computed(
      () => {
        const ids = new Set<string>();
        const items: T[] = [];
        for (const item of this.#added.get().flat()) {
          if (!ids.has(item.id)) {
            ids.add(item.id);
            items.push(item);
          }
        }
        return items.sort(byOrderThenId);
      },
      { keepAlive: true },
    );
  }

  add(items: readonly T[]): Disposable {
    const added = [...items];
    const ids = new Set(this.items.get().map(({ id }) => id));
    for (const { id } of added) {
      if (ids.has(id)) {
        console.warn(`${this.#kind} ${id} was already added`);
      }
      ids.add(id);
    }

    this.#added.set([...this.#added.get(), added]);
    return () => {
      this.#added.set(this.#added.get().filter((other) => other !== added));
    };
  }
}
