import type { Disposable } from '@elsewise/frontend-plugin';

/**
 * A set of items, keyed by id and sorted by `order`, then `id`, in ascending order.
 *
 * Items without `order` are last.
 */
export class SortedSet<T extends { readonly id: string; readonly order?: number }> {
  #added: readonly (readonly T[])[] = [];
  #current: readonly T[] = [];
  readonly #kind: string;
  readonly #onChange: () => void;

  constructor(kind: string, onChange: () => void) {
    this.#kind = kind;
    this.#onChange = onChange;
  }

  get items(): readonly T[] {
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
    this.#current = items.sort(
      (a, b) =>
        (a.order ?? Number.POSITIVE_INFINITY) - (b.order ?? Number.POSITIVE_INFINITY) || a.id.localeCompare(b.id),
    );
    this.#onChange();
  }
}
