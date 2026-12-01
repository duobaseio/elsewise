import { describe, expect, test } from 'vitest';
import { resolveDropdownMenu } from '@/components/dropdown-menu';

interface Source {
  readonly id: string;
  readonly label: string;
}

const A: Source = { id: 'a', label: 'Alpha' };
const B: Source = { id: 'b', label: 'Beta' };

describe('resolveDropdownMenu', () => {
  test('resolves items to values, labelled by value', () => {
    const groups = resolveDropdownMenu([{ id: 'test', items: [{ value: 'a' }] }], [A], () => true);

    expect(groups).toEqual([{ id: 'test', items: [{ value: A, label: 'Alpha' }] }]);
  });

  test('prefers item label', () => {
    const groups = resolveDropdownMenu([{ id: 'test', items: [{ label: 'First', value: 'a' }] }], [A], () => true);

    expect(groups[0].items.map(({ label }) => label)).toEqual(['First']);
  });

  test('sorts groups by order, then id', () => {
    const groups = resolveDropdownMenu(
      [
        { id: 'c', order: 20, items: [{ value: 'a' }] },
        { id: 'none', items: [{ value: 'a' }] },
        { id: 'b', order: 10, items: [{ value: 'a' }] },
        { id: 'a', order: 10, items: [{ value: 'a' }] },
      ],
      [A],
      () => true,
    );

    expect(groups.map(({ id }) => id)).toEqual(['a', 'b', 'c', 'none']);
  });

  test('sorts items by order, then label', () => {
    const groups = resolveDropdownMenu(
      [
        {
          id: 'test',
          items: [{ value: 'b' }, { order: 10, label: 'Zeta', value: 'c' }, { order: 10, value: 'a' }],
        },
      ],
      [A, B, { id: 'c', label: 'Gamma' }],
      () => true,
    );

    expect(groups[0].items.map(({ label }) => label)).toEqual(['Alpha', 'Zeta', 'Beta']);
  });

  test('skips item without value', () => {
    expect(resolveDropdownMenu([{ id: 'test', items: [{ value: 'missing' }] }], [A], () => true)).toEqual([]);
  });

  test('skips item whose value is not shown', () => {
    const groups = resolveDropdownMenu(
      [{ id: 'test', items: [{ value: 'a' }, { value: 'b' }] }],
      [A, B],
      (value) => value !== A,
    );

    expect(groups[0].items.map(({ label }) => label)).toEqual(['Beta']);
  });

  test('skips value already in group', () => {
    const groups = resolveDropdownMenu([{ id: 'test', items: [{ value: 'a' }, { value: 'a' }] }], [A], () => true);

    expect(groups[0].items).toHaveLength(1);
  });

  test('nests groups in their submenu', () => {
    const groups = resolveDropdownMenu(
      [
        { id: 'outer', items: [{ label: 'More', submenu: 'more' }] },
        { id: 'inner', in: 'more', items: [{ value: 'a' }] },
      ],
      [A],
      () => true,
    );

    expect(groups).toEqual([
      {
        id: 'outer',
        items: [
          {
            submenu: 'more',
            label: 'More',
            groups: [{ id: 'inner', items: [{ value: A, label: 'Alpha' }] }],
          },
        ],
      },
    ]);
  });

  test('skips submenu without items or inside itself', () => {
    const groups = resolveDropdownMenu(
      [
        {
          id: 'outer',
          items: [
            { label: 'Empty', submenu: 'empty' },
            { label: 'Itself', submenu: 'itself' },
          ],
        },
        { id: 'inner', in: 'itself', items: [{ label: 'Itself', submenu: 'itself' }] },
      ],
      [A],
      () => true,
    );

    expect(groups).toEqual([]);
  });
});
