import { describe, expect, test } from 'vitest';
import { by, chain, descending, natural, text } from './compare';

interface Item {
  readonly id: string;
  readonly order?: number;
}

const ids = (items: readonly Item[]) => items.map((item) => item.id).join();

describe('natural', () => {
  test('sorts numbers by value', () => {
    expect([10, 9, -1, 2].sort(natural)).toEqual([-1, 2, 9, 10]);
  });

  test('sorts strings by code unit', () => {
    expect(['b', 'a', 'B', 'é'].sort(natural)).toEqual(['B', 'a', 'b', 'é']);
  });

  test('returns 0 for equal infinities', () => {
    expect(natural(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('text', () => {
  test('sorts strings in locale order', () => {
    expect(['b', 'a', 'B', 'é'].sort(text)).toEqual(['b', 'a', 'B', 'é'].sort((a, b) => a.localeCompare(b)));
  });
});

describe('by', () => {
  test('sorts by selected value', () => {
    const items: Item[] = [{ id: 'a', order: 2 }, { id: 'b' }, { id: 'c', order: 1 }];

    expect(ids(items.sort(by((item) => item.order ?? Number.POSITIVE_INFINITY)))).toBe('c,a,b');
  });

  test('keeps order of equal selections', () => {
    const items: Item[] = [{ id: 'b' }, { id: 'a' }, { id: 'c', order: 1 }];

    expect(ids(items.sort(by((item) => item.order ?? Number.POSITIVE_INFINITY)))).toBe('c,b,a');
  });

  test('compares selections with given comparator', () => {
    const items: Item[] = [{ id: 'b' }, { id: 'B' }, { id: 'a' }];

    expect(ids(items.sort(by((item) => item.id, text)))).toBe(ids(items.sort((a, b) => a.id.localeCompare(b.id))));
  });
});

describe('chain', () => {
  test('falls to next comparator on tie', () => {
    const items: Item[] = [
      { id: 'b', order: 1 },
      { id: 'c', order: 0 },
      { id: 'a', order: 1 },
    ];

    expect(
      ids(
        items.sort(
          chain(
            by((item) => item.order ?? 0),
            by((item) => item.id),
          ),
        ),
      ),
    ).toBe('c,a,b');
  });

  test('returns 0 when no comparator tells items apart', () => {
    expect(chain<Item>(by((item) => item.id))({ id: 'a', order: 1 }, { id: 'a', order: 2 })).toBe(0);
  });

  test('returns 0 without comparators', () => {
    expect(chain<number>()(1, 2)).toBe(0);
  });
});

describe('descending', () => {
  test('reverses comparator', () => {
    expect([1, 3, 2].sort(descending(natural))).toEqual([3, 2, 1]);
  });

  test('reverses chained comparator', () => {
    const items: Item[] = [
      { id: 'a', order: 1 },
      { id: 'c', order: 0 },
      { id: 'b', order: 1 },
    ];

    expect(
      ids(
        items.sort(
          descending(
            chain(
              by((item) => item.order ?? 0),
              by((item) => item.id),
            ),
          ),
        ),
      ),
    ).toBe('b,a,c');
  });
});
