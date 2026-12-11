/**
 * Returns a negative number if `a` sorts before `b`, a positive number if after, and 0 if they sort alike.
 */
export type Comparator<T> = (a: T, b: T) => number;

/**
 * Compares numbers by value and strings by code unit.
 */
export function natural(a: string | number | bigint, b: string | number | bigint): number {
  switch (true) {
    case a < b:
      return -1;
    case a > b:
      return 1;
    default:
      return 0;
  }
}

/**
 * Compares strings in the locale's order.
 */
export function text(a: string, b: string): number {
  return a.localeCompare(b);
}

/**
 * Returns a comparator that compares items by what `select` returns, with `compare` if given and `natural` otherwise.
 */
export function by<T, S extends string | number | bigint>(select: (item: T) => S): Comparator<T>;
export function by<T, S>(select: (item: T) => S, compare: Comparator<S>): Comparator<T>;
export function by<T>(
  select: (item: T) => string | number | bigint,
  compare: Comparator<string | number | bigint> = natural,
): Comparator<T> {
  return (a, b) => compare(select(a), select(b));
}

/**
 * Returns a comparator that compares with each of `comparators` in turn until one tells the items apart.
 */
export function chain<T>(...comparators: readonly Comparator<T>[]): Comparator<T> {
  return (a, b) => {
    for (const compare of comparators) {
      const order = compare(a, b);
      if (order !== 0) {
        return order;
      }
    }
    return 0;
  };
}

/**
 * Returns a comparator that sorts in the opposite order to `compare`.
 */
export function descending<T>(compare: Comparator<T>): Comparator<T> {
  return (a, b) => compare(b, a);
}
