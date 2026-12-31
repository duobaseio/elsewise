import { type Disposable, type ValueListenable, ValueNotifier } from '@elsewise/otherwise';
import { byOrderThenId } from '@/collection/order';

/**
 * A set of items, keyed by id and sorted by `order`, then `id`, in ascending order.
 *
 * Items without `order` are last.
 */
export class SortedSet<T extends { readonly id: string; readonly order?: number }> {
  #added: readonly (readonly T[])[] = [];
  readonly #current = new ValueNotifier<readonly T[]>([]);
  readonly #kind: string;
  // TODO: Remove once every manager watches `items`.
  readonly #onChange: (() => void) | undefined;

  constructor(kind: string, onChange?: () => void) {
    this.#kind = kind;
    this.#onChange = onChange;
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
    this.#onChange?.();
  }
}
