import { useListen, useRefresh, useWatch } from '@elsewise/frontend-plugin';
import {
  computed,
  type Listenable,
  MapNotifier,
  Notifier,
  type ValueListenable,
  ValueNotifier,
} from '@elsewise/otherwise';
import { useEffect } from 'react';
import { describe, expect, test, vi } from 'vitest';
import { render, renderHook } from 'vitest-browser-react';

describe('useWatch', () => {
  test('returns value', async () => {
    const count = new ValueNotifier(1);

    const { result } = await renderHook(() => useWatch(count));

    expect(result.current).toBe(1);
  });

  test('renders again when value is set', async () => {
    const count = new ValueNotifier(1);
    const { result } = await renderHook(() => useWatch(count));

    count.set(2);

    await expect.poll(() => result.current).toBe(2);
  });

  test('renders again when computed changes', async () => {
    const count = new ValueNotifier(1);
    const double = computed(({ watch }) => watch(count) * 2);
    const { result } = await renderHook(() => useWatch(double));

    count.set(2);

    await expect.poll(() => result.current).toBe(4);
  });

  test('does not render again when computed is equal', async () => {
    const count = new ValueNotifier(1);
    const odd = computed(({ watch }) => [watch(count) % 2 === 1]);
    const values: boolean[][] = [];
    const { result } = await renderHook(() => {
      const value = useWatch(odd);
      values.push(value);
      return value;
    });

    count.set(3);
    count.set(4);

    await expect.poll(() => result.current).toEqual([false]);
    expect(values).toEqual([[true], [false]]);
  });

  test('renders again when map is changed', async () => {
    const statuses = new MapNotifier<string, string>();
    const { result } = await renderHook(() => useWatch(statuses).get('a.ts'));

    statuses.set('a.ts', 'modified');

    await expect.poll(() => result.current).toBe('modified');
  });

  test('renders again when map is changed before component watches it', async () => {
    const statuses = new MapNotifier<string, string>();
    function Sibling() {
      useEffect(() => statuses.set('a.ts', 'modified'), []);
      return null;
    }
    function Status() {
      return <p>{useWatch(statuses).get('a.ts') ?? 'none'}</p>;
    }

    const screen = await render(
      <>
        <Sibling />
        <Status />
      </>,
    );

    await expect.element(screen.getByText('modified')).toBeInTheDocument();
  });

  test('does not log error for computed returning new array', async () => {
    const error = vi.spyOn(console, 'error');
    const count = new ValueNotifier(1);
    const items = computed(({ watch }) => [watch(count)]);

    const { result } = await renderHook(() => useWatch(items));

    expect(result.current).toEqual([1]);
    expect(error).not.toHaveBeenCalled();
  });

  test('returns what select returns', async () => {
    const renaming = new ValueNotifier<string | null>('a');

    const { result } = await renderHook(() => useWatch(renaming, (id) => id === 'a'));

    expect(result.current).toBe(true);
  });

  test('renders again when selected value changes', async () => {
    const renaming = new ValueNotifier<string | null>(null);
    const { result } = await renderHook(() => useWatch(renaming, (id) => id === 'a'));

    renaming.set('a');

    await expect.poll(() => result.current).toBe(true);
  });

  test('does not render again when selected value is unchanged', async () => {
    const renaming = new ValueNotifier<string | null>(null);
    const values: boolean[] = [];
    const { result } = await renderHook(() => {
      const value = useWatch(renaming, (id) => id === 'a');
      values.push(value);
      return value;
    });

    renaming.set('b');
    renaming.set('c');
    renaming.set('a');

    await expect.poll(() => result.current).toBe(true);
    expect(values).toEqual([false, true]);
  });

  test('renders again when selected key of map changes', async () => {
    const statuses = new MapNotifier<string, string>();
    const { result } = await renderHook(() => useWatch(statuses, (map) => map.get('a.ts')));

    statuses.set('a.ts', 'modified');

    await expect.poll(() => result.current).toBe('modified');
  });

  test('does not render again when other key of map changes', async () => {
    const statuses = new MapNotifier<string, string>();
    const values: (string | undefined)[] = [];
    const { result } = await renderHook(() => {
      const value = useWatch(statuses, (map) => map.get('a.ts'));
      values.push(value);
      return value;
    });

    statuses.set('b.ts', 'added');
    statuses.set('a.ts', 'modified');

    await expect.poll(() => result.current).toBe('modified');
    expect(values).toEqual([undefined, 'modified']);
  });

  test('selects with latest select after render', async () => {
    const renaming = new ValueNotifier<string | null>('b');
    const { result, rerender } = await renderHook(
      (props?: { id: string }) => useWatch(renaming, (id) => id === props?.id),
      { initialProps: { id: 'a' } },
    );
    await rerender({ id: 'b' });

    expect(result.current).toBe(true);

    renaming.set('a');

    await expect.poll(() => result.current).toBe(false);
  });

  test('watches new listenable when it changes', async () => {
    const a = new ValueNotifier('a');
    const b = new ValueNotifier('b');
    const values: string[] = [];
    const { result, rerender } = await renderHook(
      (props?: { value: ValueListenable<string> }) => {
        const value = useWatch(props?.value ?? a);
        values.push(value);
        return value;
      },
      { initialProps: { value: a } },
    );

    await rerender({ value: b });
    values.length = 0;
    a.set('a2');
    b.set('b2');

    await expect.poll(() => result.current).toBe('b2');
    expect(values).toEqual(['b2']);
  });

  test('stops watching on unmount', async () => {
    const count = new ValueNotifier(1);
    let runs = 0;
    const double = computed(({ watch }) => {
      runs++;
      return watch(count) * 2;
    });
    const { unmount } = await renderHook(() => useWatch(double));
    await unmount();
    runs = 0;

    count.set(2);

    expect(runs).toBe(0);
  });
});

describe('useListen', () => {
  test('calls listener on notify', async () => {
    const opened = new Notifier<string>();
    const calls: string[] = [];
    await renderHook(() => useListen(opened, (value) => void calls.push(value)));

    opened.notify('a');
    opened.notify('b');

    expect(calls).toEqual(['a', 'b']);
  });

  test('calls latest listener after render', async () => {
    const opened = new Notifier<string>();
    const calls: string[] = [];
    const { rerender } = await renderHook(
      (props?: { prefix: string }) => useListen(opened, (value) => void calls.push(`${props?.prefix}${value}`)),
      { initialProps: { prefix: '1' } },
    );
    await rerender({ prefix: '2' });

    opened.notify('a');

    expect(calls).toEqual(['2a']);
  });

  test('listens to new event when it changes', async () => {
    const opened = new Notifier<string>();
    const closed = new Notifier<string>();
    const calls: string[] = [];
    const { rerender } = await renderHook(
      (props?: { event: Listenable<string> }) => useListen(props?.event ?? opened, (value) => void calls.push(value)),
      { initialProps: { event: opened } },
    );
    await rerender({ event: closed });

    opened.notify('a');
    closed.notify('b');

    expect(calls).toEqual(['b']);
  });

  test('stops listening on unmount', async () => {
    const opened = new Notifier<string>();
    const calls: string[] = [];
    const { unmount } = await renderHook(() => useListen(opened, (value) => void calls.push(value)));
    await unmount();

    opened.notify('a');

    expect(calls).toEqual([]);
  });
});

describe('useRefresh', () => {
  test('returns what read returns', async () => {
    const changed = new Notifier<void>();

    const { result } = await renderHook(() => useRefresh(changed, () => 'a'));

    expect(result.current).toBe('a');
  });

  test('renders again when read value differs after notify', async () => {
    const changed = new Notifier<void>();
    let name = 'a';
    const { result } = await renderHook(() => useRefresh(changed, () => name));

    name = 'b';
    changed.notify();

    await expect.poll(() => result.current).toBe('b');
  });

  test('does not render again when read value is unchanged', async () => {
    const changed = new Notifier<void>();
    let renders = 0;
    await renderHook(() => {
      renders++;
      return useRefresh(changed, () => 'a');
    });
    renders = 0;

    changed.notify();
    await Promise.resolve();

    expect(renders).toBe(0);
  });

  test('stops listening on unmount', async () => {
    const changed = new Notifier<void>();
    let reads = 0;
    const { unmount } = await renderHook(() =>
      useRefresh(changed, () => {
        reads++;
        return 'a';
      }),
    );
    await unmount();
    reads = 0;

    changed.notify();

    expect(reads).toBe(0);
  });
});
