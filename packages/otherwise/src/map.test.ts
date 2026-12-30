import { beforeEach, describe, expect, test, vi } from 'vitest';
import { computed } from './computed';
import { effect } from './effect';
import { isEqual } from './equal';
import { batch } from './graph';
import { KeyedMap, MapNotifier } from './map';
import { TreeScope } from './scope';

let scope: TreeScope;
let logs: unknown[];

beforeEach(() => {
  logs = [];
  scope = new TreeScope('@test/a');
});

describe('MapNotifier', () => {
  describe('peek', () => {
    test('returns empty map by default', () => {
      expect(new MapNotifier<string, number>().peek()).toEqual(new Map());
    });

    test('returns given map', () => {
      const map = new Map([['a', 1]]);

      expect(new MapNotifier(map).peek()).toBe(map);
    });

    test('returns same map after set', () => {
      const counts = new MapNotifier<string, number>();
      const map = counts.peek();

      counts.set('a', 1);

      expect(counts.peek()).toBe(map);
    });
  });

  describe('monotonic', () => {
    test('is 0 by default', () => {
      expect(new MapNotifier<string, number>().monotonic).toBe(0);
    });

    test('increases on set', () => {
      const map = new MapNotifier<string, number>();

      map.set('a', 1);
      map.set('a', 2);

      expect(map.monotonic).toBe(2);
    });

    test('stays on equal value', () => {
      const map = new MapNotifier(new Map([['a', 1]]));

      map.set('a', 1);

      expect(map.monotonic).toBe(0);
    });

    test('increases on delete', () => {
      const map = new MapNotifier(new Map([['a', 1]]));

      map.delete('a');
      map.delete('a');

      expect(map.monotonic).toBe(1);
    });

    test('increases on clear', () => {
      const map = new MapNotifier(new Map([['a', 1]]));

      map.clear();
      map.clear();

      expect(map.monotonic).toBe(1);
    });
  });

  describe('set', () => {
    test('adds entry', () => {
      const counts = new MapNotifier<string, number>();

      counts.set('a', 1);

      expect(counts.peek()).toEqual(new Map([['a', 1]]));
    });

    test('replaces value', () => {
      const counts = new MapNotifier(new Map([['a', 1]]));

      counts.set('a', 2);

      expect(counts.peek()).toEqual(new Map([['a', 2]]));
    });

    test('keeps order when value is replaced', () => {
      const counts = new MapNotifier(
        new Map([
          ['a', 1],
          ['b', 2],
        ]),
      );

      counts.set('a', 3);

      expect([...counts.peek()]).toEqual([
        ['a', 3],
        ['b', 2],
      ]);
    });

    test('keeps previous object on equal value', () => {
      const initial = { width: 10 };
      const sizes = new MapNotifier(new Map([['a', initial]]));

      sizes.set('a', { width: 10 });

      expect(sizes.peek().get('a')).toBe(initial);
    });

    test('adds key with undefined value', () => {
      const counts = new MapNotifier<string, number | undefined>();

      counts.set('a', undefined);

      expect(counts.peek().has('a')).toBe(true);
    });

    test('compares with equals', () => {
      const equals = vi.fn((a: { id: number }, b: { id: number }) => a.id === b.id);
      const initial = { id: 1, name: 'a' };
      const users = new MapNotifier(new Map([['a', initial]]), { equals });

      users.set('a', { id: 1, name: 'b' });

      expect(equals).toHaveBeenCalledWith(initial, { id: 1, name: 'b' });
      expect(users.peek().get('a')).toBe(initial);
    });

    test('does not compare value of new key', () => {
      const equals = vi.fn(() => true);
      const counts = new MapNotifier(new Map<string, number>(), { equals });

      counts.set('a', 1);

      expect(equals).not.toHaveBeenCalled();
      expect(counts.peek()).toEqual(new Map([['a', 1]]));
    });
  });

  describe('keys', () => {
    test('finds key as given map does', () => {
      const sessions = new MapNotifier(
        new KeyedMap<{ daemon: string; session: string }, number>(({ daemon, session }) => [daemon, session]),
      );
      effect(scope, ({ watch }) => void logs.push(watch(sessions).get({ daemon: 'local', session: 'tokyo' })));

      sessions.set({ daemon: 'local', session: 'tokyo' }, 1);
      sessions.set({ daemon: 'local', session: 'tokyo' }, 1);
      sessions.set({ daemon: 'local', session: 'tokyo' }, 2);
      sessions.delete({ daemon: 'local', session: 'tokyo' });

      expect(logs).toEqual([undefined, 1, 2, undefined]);
      expect(sessions.peek().size).toBe(0);
    });
  });

  describe('delete', () => {
    test('removes entry', () => {
      const counts = new MapNotifier(
        new Map([
          ['a', 1],
          ['b', 2],
        ]),
      );

      counts.delete('a');

      expect(counts.peek()).toEqual(new Map([['b', 2]]));
    });
  });

  describe('clear', () => {
    test('removes all entries', () => {
      const counts = new MapNotifier(
        new Map([
          ['a', 1],
          ['b', 2],
        ]),
      );

      counts.clear();

      expect(counts.peek()).toEqual(new Map());
    });
  });

  describe('effect', () => {
    test('runs effect when entry is added', () => {
      const counts = new MapNotifier<string, number>();
      effect(scope, ({ watch }) => void logs.push([...watch(counts)]));

      counts.set('a', 1);

      expect(logs).toEqual([[], [['a', 1]]]);
    });

    test('runs effect when value is replaced', () => {
      const counts = new MapNotifier(new Map([['a', 1]]));
      effect(scope, ({ watch }) => void logs.push(watch(counts).get('a')));

      counts.set('a', 2);

      expect(logs).toEqual([1, 2]);
    });

    test('skips effect on equal value', () => {
      const counts = new MapNotifier(new Map([['a', 1]]));
      effect(scope, ({ watch }) => void logs.push(watch(counts).get('a')));

      counts.set('a', 1);

      expect(logs).toEqual([1]);
    });

    test('runs effect when key with undefined value is added', () => {
      const counts = new MapNotifier<string, number | undefined>();
      effect(scope, ({ watch }) => void logs.push(watch(counts).has('a')));

      counts.set('a', undefined);

      expect(logs).toEqual([false, true]);
    });

    test('runs effect when entry is deleted', () => {
      const counts = new MapNotifier(new Map([['a', 1]]));
      effect(scope, ({ watch }) => void logs.push(watch(counts).get('a')));

      counts.delete('a');

      expect(logs).toEqual([1, undefined]);
    });

    test('skips effect when missing key is deleted', () => {
      const counts = new MapNotifier(new Map([['a', 1]]));
      effect(scope, ({ watch }) => void logs.push(watch(counts).get('a')));

      counts.delete('b');

      expect(logs).toEqual([1]);
    });

    test('runs effect once when map is cleared', () => {
      const counts = new MapNotifier(
        new Map([
          ['a', 1],
          ['b', 2],
        ]),
      );
      effect(scope, ({ watch }) => void logs.push(watch(counts).size));

      counts.clear();

      expect(logs).toEqual([2, 0]);
    });

    test('skips effect when empty map is cleared', () => {
      const counts = new MapNotifier<string, number>();
      effect(scope, ({ watch }) => void logs.push(watch(counts).size));

      counts.clear();

      expect(logs).toEqual([0]);
    });

    test('runs effect once for several sets in batch', () => {
      const counts = new MapNotifier<string, number>();
      effect(scope, ({ watch }) => void logs.push(watch(counts).size));

      batch(() => {
        counts.set('a', 1);
        counts.set('b', 2);
      });

      expect(logs).toEqual([0, 2]);
    });
  });

  describe('computed', () => {
    test('skips effect that watches computed of other key', () => {
      const statuses = new MapNotifier<string, string>();
      const status = computed(({ watch }) => watch(statuses).get('a.ts'));
      effect(scope, ({ watch }) => void logs.push(watch(status)));

      statuses.set('b.ts', 'modified');

      expect(logs).toEqual([undefined]);
    });

    test('runs effect that watches computed of key', () => {
      const statuses = new MapNotifier<string, string>();
      const status = computed(({ watch }) => watch(statuses).get('a.ts'));
      effect(scope, ({ watch }) => void logs.push(watch(status)));

      statuses.set('a.ts', 'modified');
      statuses.set('a.ts', 'modified');
      statuses.delete('a.ts');

      expect(logs).toEqual([undefined, 'modified', undefined]);
    });
  });
});

describe('KeyedMap', () => {
  // A map keyed by daemon and session, ignoring the rest of the id.
  function sessions() {
    return new KeyedMap<{ daemon: string; session: string; name?: string }, number>((id) => [id.daemon, id.session]);
  }

  describe('constructor', () => {
    test('starts with entries', () => {
      const map = new KeyedMap<{ daemon: string; session: string }, number>(
        (id) => [id.daemon, id.session],
        [[{ daemon: 'local', session: 'tokyo' }, 1]],
      );

      expect(map.get({ daemon: 'local', session: 'tokyo' })).toBe(1);
    });
  });

  describe('get', () => {
    test('finds equal key', () => {
      const map = sessions().set({ daemon: 'local', session: 'tokyo' }, 1);

      expect(map.get({ daemon: 'local', session: 'tokyo', name: 'Build' })).toBe(1);
      expect(map.get({ daemon: 'remote', session: 'tokyo' })).toBeUndefined();
    });
  });

  describe('set', () => {
    test('keeps latest key', () => {
      const latest = { daemon: 'local', session: 'tokyo', name: 'Build' };
      const map = sessions().set({ daemon: 'local', session: 'tokyo' }, 1);

      map.set(latest, 2);

      expect([...map.keys()][0]).toBe(latest);
    });

    test('keeps order when value is replaced', () => {
      const map = sessions()
        .set({ daemon: 'local', session: 'tokyo' }, 1)
        .set({ daemon: 'local', session: 'osaka' }, 2);

      map.set({ daemon: 'local', session: 'tokyo' }, 3);

      expect([...map.values()]).toEqual([3, 2]);
    });

    test('tells apart keys that join to same text', () => {
      const map = new KeyedMap<string[], number>((parts) => parts);

      map.set(['a', 'b'], 1).set(['a,b'], 2);

      expect(map.size).toBe(2);
    });
  });

  describe('delete', () => {
    test('removes equal key', () => {
      const map = sessions().set({ daemon: 'local', session: 'tokyo' }, 1);

      expect(map.delete({ daemon: 'local', session: 'tokyo' })).toBe(true);
      expect(map.has({ daemon: 'local', session: 'tokyo' })).toBe(false);
    });

    test('returns false for missing key', () => {
      const map = sessions().set({ daemon: 'local', session: 'tokyo' }, 1);

      expect(map.delete({ daemon: 'remote', session: 'tokyo' })).toBe(false);
      expect(map.size).toBe(1);
    });
  });

  describe('clear', () => {
    test('removes all entries', () => {
      const map = sessions()
        .set({ daemon: 'local', session: 'tokyo' }, 1)
        .set({ daemon: 'local', session: 'osaka' }, 2);

      map.clear();

      expect(map.size).toBe(0);
    });
  });

  describe('forEach', () => {
    test('calls callback with each value and key', () => {
      const key = { daemon: 'local', session: 'tokyo' };
      const map = sessions().set(key, 1);
      const seen: unknown[] = [];

      map.forEach((value, key, map) => void seen.push([value, key, map]));

      expect(seen).toEqual([[1, key, map]]);
    });
  });

  describe('equals', () => {
    test('is equal to map with equal entries', () => {
      const a = sessions().set({ daemon: 'local', session: 'tokyo' }, 1);
      const b = sessions().set({ daemon: 'local', session: 'tokyo', name: 'Build' }, 1);

      expect(isEqual(a, b)).toBe(true);
    });

    test('compares values with isEqual', () => {
      const keyOf = (id: string) => [id];

      expect(isEqual(new KeyedMap(keyOf, [['a', { width: 1 }]]), new KeyedMap(keyOf, [['a', { width: 1 }]]))).toBe(
        true,
      );
      expect(isEqual(new KeyedMap(keyOf, [['a', { width: 1 }]]), new KeyedMap(keyOf, [['a', { width: 2 }]]))).toBe(
        false,
      );
    });

    test('differs from map with other key', () => {
      const a = sessions().set({ daemon: 'local', session: 'tokyo' }, 1);
      const b = sessions().set({ daemon: 'local', session: 'osaka' }, 1);

      expect(isEqual(a, b)).toBe(false);
    });

    test('differs from map with more entries', () => {
      const a = sessions().set({ daemon: 'local', session: 'tokyo' }, 1);
      const b = sessions().set({ daemon: 'local', session: 'tokyo' }, 1).set({ daemon: 'local', session: 'osaka' }, 2);

      expect(isEqual(a, b)).toBe(false);
      expect(isEqual(b, a)).toBe(false);
    });

    test('differs from map with undefined value for other key', () => {
      const keyOf = (id: string) => [id];

      expect(isEqual(new KeyedMap(keyOf, [['a', undefined]]), new KeyedMap(keyOf, [['b', undefined]]))).toBe(false);
    });
  });

  describe('entries', () => {
    test('returns keys as set', () => {
      const key = { daemon: 'local', session: 'tokyo' };
      const map = sessions().set(key, 1);

      expect([...map]).toEqual([[key, 1]]);
      expect([...map.keys()]).toEqual([key]);
      expect([...map.values()]).toEqual([1]);
      expect(map.size).toBe(1);
    });
  });
});
