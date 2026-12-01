import type { DropdownMenuGroup } from '@elsewise/frontend-plugin';

/**
 * A group of a dropdown menu as shown, with the value that each item names.
 */
export interface DropdownGroup<T> {
  readonly id: string;
  readonly items: readonly (
    | { readonly value: T; readonly label: string }
    | { readonly submenu: string; readonly label: string; readonly groups: readonly DropdownGroup<T>[] }
  )[];
}

/**
 * Returns the shown groups of the submenu at the end of `path`, or of `menu` when it is empty, sorted.
 *
 * An item is left out when none of `values` has its `value` as id or the one that has is not `shown`, or when it is
 * already in the group. A group or submenu without items is left out.
 */
export function resolveDropdownMenu<T extends { readonly id: string; readonly label: string }>(
  menu: readonly DropdownMenuGroup[],
  values: readonly T[],
  shown: (value: T) => boolean,
  path: readonly string[] = [],
): DropdownGroup<T>[] {
  const groups: DropdownGroup<T>[] = [];
  const sorted = menu
    .filter((group) => group.in === path.at(-1))
    .sort(
      (a, b) =>
        (a.order ?? Number.POSITIVE_INFINITY) - (b.order ?? Number.POSITIVE_INFINITY) || a.id.localeCompare(b.id),
    );
  for (const group of sorted) {
    const items: (DropdownGroup<T>['items'][number] & { readonly order: number })[] = [];
    for (const item of group.items) {
      const order = item.order ?? Number.POSITIVE_INFINITY;
      if ('submenu' in item) {
        if (
          path.includes(item.submenu) ||
          items.some((other) => 'submenu' in other && other.submenu === item.submenu)
        ) {
          continue;
        }

        const inner = resolveDropdownMenu(menu, values, shown, [...path, item.submenu]);
        if (inner.length > 0) {
          items.push({ order, submenu: item.submenu, label: item.label, groups: inner });
        }
        continue;
      }

      const value = values.find((other) => other.id === item.value);
      if (value !== undefined && shown(value) && !items.some((other) => 'value' in other && other.value === value)) {
        items.push({ order, value, label: item.label ?? value.label });
      }
    }

    if (items.length > 0) {
      groups.push({
        id: group.id,
        items: items
          .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label))
          .map(({ order, ...item }) => item),
      });
    }
  }

  return groups;
}
