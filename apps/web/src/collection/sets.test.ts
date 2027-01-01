import type { ContextMenuGroup, ContextMenuItem, ContextMenuSubmenuItem } from '@elsewise/frontend-plugin';
import { effect, TreeScope } from '@elsewise/otherwise';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { GroupSet, SortedSet } from '@/collection/sets';

interface Item {
  readonly id: string;
  readonly order?: number;
  readonly label?: string;
}

// Returns an item that runs the command with `id`.
function item(id: string): ContextMenuItem {
  return { command: id };
}

// Returns the group `id` with `items` and the `rest` of its fields.
function group(id: string, items: ContextMenuItem[], rest: Partial<ContextMenuGroup> = {}): ContextMenuGroup {
  return { id, ...rest, items };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GroupSet', () => {
  test('adds groups after defaults until disposed', () => {
    const defaults = [group('defaults', [item('default')])];
    const menus = new GroupSet(defaults, 'Context menu');
    const added = [group('a', [item('first')])];
    const dispose = menus.add(added);

    expect(menus.groups.peek()).toEqual([...defaults, ...added]);

    dispose();

    expect(menus.groups.peek()).toEqual(defaults);
  });

  test('runs effect watching groups on add and dispose', () => {
    const scope = new TreeScope('test');
    const menus = new GroupSet<ContextMenuItem | ContextMenuSubmenuItem>([], 'Context menu');
    const seen: unknown[] = [];
    effect(scope, ({ watch }) => {
      seen.push(watch(menus.groups));
    });
    const added = [group('a', [item('first')])];
    const dispose = menus.add(added);

    dispose();

    expect(seen).toEqual([[], added, []]);
    scope.dispose();
  });

  test('appends same-group items in order added', () => {
    const menus = new GroupSet<ContextMenuItem | ContextMenuSubmenuItem>([], 'Context menu');
    menus.add([group('a', [item('first')])]);
    menus.add([group('a', [item('second')])]);

    expect(menus.groups.peek()).toContainEqual(group('a', [item('first'), item('second')]));
  });

  test('removes only disposed items from group', () => {
    const menus = new GroupSet<ContextMenuItem | ContextMenuSubmenuItem>([], 'Context menu');
    const dispose = menus.add([group('a', [item('first')])]);
    menus.add([group('a', [item('second')])]);
    dispose();

    expect(menus.groups.peek()).toContainEqual(group('a', [item('second')]));
  });

  test('removes only disposed addition when added twice', () => {
    const menus = new GroupSet<ContextMenuItem | ContextMenuSubmenuItem>([], 'Context menu');
    const added = [group('a', [item('first')])];
    const dispose = menus.add(added);
    menus.add(added);
    dispose();

    expect(menus.groups.peek()).toContainEqual(group('a', [item('first')]));
  });

  test('takes first defined order and submenu', () => {
    const menus = new GroupSet<ContextMenuItem | ContextMenuSubmenuItem>([], 'Context menu');
    menus.add([group('a', [item('first')])]);
    menus.add([group('a', [item('second')], { order: 1, in: 'menu' })]);

    expect(menus.groups.peek()).toContainEqual(group('a', [item('first'), item('second')], { order: 1, in: 'menu' }));
  });

  test('keeps first order and submenu and warns on differing', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const menus = new GroupSet<ContextMenuItem | ContextMenuSubmenuItem>([], 'Context menu');
    menus.add([group('a', [], { order: 1, in: 'menu' })]);
    menus.add([group('a', [], { order: 2, in: 'other' })]);

    expect(menus.groups.peek()).toContainEqual(group('a', [], { order: 1, in: 'menu' }));
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('ignoring 2'));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('ignoring other'));
  });

  test('ignores repeated order and submenu', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const menus = new GroupSet<ContextMenuItem | ContextMenuSubmenuItem>([], 'Context menu');
    menus.add([group('a', [], { order: 1, in: 'menu' })]);
    menus.add([group('a', [], { order: 1, in: 'menu' })]);

    expect(warn).not.toHaveBeenCalled();
  });

  test('takes later order once first disposed', () => {
    const menus = new GroupSet<ContextMenuItem | ContextMenuSubmenuItem>([], 'Context menu');
    const dispose = menus.add([group('a', [], { order: 1 })]);
    menus.add([group('a', [], { order: 2 })]);
    dispose();

    expect(menus.groups.peek()).toContainEqual(group('a', [], { order: 2 }));
  });
});

describe('SortedSet', () => {
  test('adds items until disposed', () => {
    const items = new SortedSet<Item>('Item');
    const dispose = items.add([{ id: 'a' }]);

    expect(items.items.peek()).toEqual([{ id: 'a' }]);

    dispose();

    expect(items.items.peek()).toEqual([]);
  });

  test('runs effect watching items on add and dispose', () => {
    const scope = new TreeScope('test');
    const items = new SortedSet<Item>('Item');
    const seen: unknown[] = [];
    effect(scope, ({ watch }) => {
      seen.push(watch(items.items));
    });
    const dispose = items.add([{ id: 'a' }]);

    dispose();

    expect(seen).toEqual([[], [{ id: 'a' }], []]);
    scope.dispose();
  });

  test('sorts by order, then id', () => {
    const items = new SortedSet<Item>('Item');
    items.add([
      { id: 'c', order: 20 },
      { id: 'b', order: 10 },
    ]);
    items.add([{ id: 'a', order: 10 }]);

    expect(items.items.peek().map(({ id }) => id)).toEqual(['a', 'b', 'c']);
  });

  test('puts unordered last, by id', () => {
    const items = new SortedSet<Item>('Item');
    items.add([{ id: 'b' }, { id: 'a' }, { id: 'c', order: 30 }]);

    expect(items.items.peek().map(({ id }) => id)).toEqual(['c', 'a', 'b']);
  });

  test('keeps first of duplicate id, warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const items = new SortedSet<Item>('Item');
    items.add([{ id: 'a', label: 'first' }]);
    items.add([{ id: 'a', label: 'second' }]);

    expect(items.items.peek()).toEqual([{ id: 'a', label: 'first' }]);
    expect(warn).toHaveBeenCalledWith('Item a was already added');
  });

  test('restores duplicate once first is disposed', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const items = new SortedSet<Item>('Item');
    const dispose = items.add([{ id: 'a', label: 'first' }]);
    items.add([{ id: 'a', label: 'second' }]);

    dispose();

    expect(items.items.peek()).toEqual([{ id: 'a', label: 'second' }]);
  });

  test('removes only disposed addition when added twice', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const items = new SortedSet<Item>('Item');
    const added = [{ id: 'a' }];
    const dispose = items.add(added);
    items.add(added);

    dispose();

    expect(items.items.peek()).toEqual([{ id: 'a' }]);
  });
});
