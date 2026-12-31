import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { awaited } from './awaited';
import { computed } from './computed';
import { effect } from './effect';
import { batch } from './graph';
import { MapNotifier } from './map';
import { TreeScope } from './scope';
import { type StreamedContext, streamed } from './streamed';
import { VALUE_NODE, ValueNotifier } from './value';

let scope: TreeScope;
let logs: unknown[];

beforeEach(() => {
  logs = [];
  scope = new TreeScope('@test/a');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('watchUnscoped', () => {
  test('does not call listener at once', () => {
    const count = new ValueNotifier(0);

    count.watchUnscoped((value) => void logs.push(value));

    expect(logs).toEqual([]);
  });

  test('calls listener after value changes', () => {
    const count = new ValueNotifier(0);
    count.watchUnscoped((value) => void logs.push(value));

    count.set(1);
    count.set(2);

    expect(logs).toEqual([1, 2]);
  });

  test('does not call listener for value set earlier in batch', () => {
    const count = new ValueNotifier(0);

    batch(() => {
      count.set(1);
      count.watchUnscoped((value) => void logs.push(value));
    });

    expect(logs).toEqual([]);
  });

  test('calls listener for value set in effect', () => {
    const source = new ValueNotifier(0);
    const count = new ValueNotifier(0);
    count.watchUnscoped((value) => void logs.push(value));
    effect(scope, ({ watch }) => count.set(watch(source) * 2));

    source.set(1);

    expect(logs).toEqual([2]);
  });

  test('calls listener for each value it sets', () => {
    const count = new ValueNotifier(0);
    count.watchUnscoped(() => {
      logs.push(count.peek());
      if (count.peek() < 3) {
        count.set(count.peek() + 1);
      }
    });

    count.set(1);

    expect(logs).toEqual([1, 2, 3]);
  });

  test('does not call listener for equal value', () => {
    const count = new ValueNotifier(0);
    count.watchUnscoped((value) => void logs.push(value));

    count.set(0);

    expect(logs).toEqual([]);
  });

  test('calls listener once for batch', () => {
    const count = new ValueNotifier(0);
    count.watchUnscoped((value) => void logs.push(value));

    batch(() => {
      count.set(1);
      count.set(2);
      logs.push('batch');
    });

    expect(logs).toEqual(['batch', 2]);
  });

  test('stops calling listener after it is removed', () => {
    const count = new ValueNotifier(0);
    const stop = count.watchUnscoped((value) => void logs.push(value));
    count.set(1);

    stop();
    stop();
    count.set(2);

    expect(logs).toEqual([1]);
    expect(count[VALUE_NODE].subs).toBeUndefined();
  });

  test('does not call listener removed in batch', () => {
    const count = new ValueNotifier(0);
    const stop = count.watchUnscoped((value) => void logs.push(value));

    batch(() => {
      count.set(1);
      stop();
    });

    expect(logs).toEqual([]);
  });

  test('stops calling listener that removed itself', () => {
    const count = new ValueNotifier(0);
    const stop = count.watchUnscoped(() => {
      logs.push(count.peek());
      stop();
    });

    count.set(1);
    count.set(2);

    expect(logs).toEqual([1]);
  });

  test('skips listener removed by earlier listener', () => {
    const count = new ValueNotifier(0);
    count.watchUnscoped(() => {
      logs.push('first');
      stop();
    });
    const stop = count.watchUnscoped(() => void logs.push('second'));

    count.set(1);

    expect(logs).toEqual(['first']);
  });
});

describe('computed', () => {
  test('calls listener after computed changes', () => {
    const count = new ValueNotifier(1);
    const doubled = computed(({ watch }) => watch(count) * 2);
    doubled.watchUnscoped((value) => void logs.push(value));

    count.set(2);

    expect(logs).toEqual([4]);
  });

  test('does not call listener for equal result', () => {
    const count = new ValueNotifier(1);
    const positive = computed(({ watch }) => watch(count) > 0);
    positive.watchUnscoped((value) => void logs.push(value));

    count.set(2);

    expect(logs).toEqual([]);
  });

  test('calls listener once when inputs change together', () => {
    const first = new ValueNotifier(1);
    const second = new ValueNotifier(1);
    const sum = computed(({ watch }) => watch(first) + watch(second));
    sum.watchUnscoped((value) => void logs.push(value));

    batch(() => {
      first.set(2);
      second.set(2);
    });

    expect(logs).toEqual([4]);
  });

  test('calls listener once for diamond', () => {
    const count = new ValueNotifier(1);
    const doubled = computed(({ watch }) => watch(count) * 2);
    const tripled = computed(({ watch }) => watch(count) * 3);
    const sum = computed(({ watch }) => watch(doubled) + watch(tripled));
    sum.watchUnscoped((value) => void logs.push(value));

    count.set(2);

    expect(logs).toEqual([10]);
  });

  test('calls listener for change after computed read in batch', () => {
    const count = new ValueNotifier(0);
    const doubled = computed(({ watch }) => watch(count) * 2);
    doubled.watchUnscoped(() => void logs.push('changed'));

    batch(() => {
      count.set(1);
      doubled.peek();
      count.set(2);
    });
    count.set(3);

    expect(logs).toEqual(['changed', 'changed']);
  });

  test('keeps computed watched until removed', () => {
    let runs = 0;
    const count = new ValueNotifier(1);
    const doubled = computed(({ watch }) => {
      runs++;
      return watch(count) * 2;
    });

    const stop = doubled.watchUnscoped(() => {});
    doubled.peek();
    doubled.peek();
    expect(runs).toBe(1);

    stop();
    doubled.peek();
    doubled.peek();
    expect(runs).toBe(3);
    expect(count[VALUE_NODE].subs).toBeUndefined();
  });

  test('skips listener that computed removed', () => {
    const count = new ValueNotifier(0);
    let stop = () => {};
    const same = computed(({ watch }) => {
      const value = watch(count);
      if (value === 2) {
        stop();
      }
      return value;
    });
    stop = same.watchUnscoped((value) => void logs.push(value));

    batch(() => {
      count.set(1);
      same.peek();
      count.set(2);
    });

    expect(logs).toEqual([]);
  });
});

describe('values', () => {
  test('calls listener after map changes', () => {
    const names = new MapNotifier(new Map<string, number>());
    names.watchUnscoped((value) => void logs.push(new Map(value)));

    names.set('a', 1);
    names.delete('a');

    expect(logs).toEqual([new Map([['a', 1]]), new Map()]);
  });

  test('calls listener after awaited loads', async () => {
    const user = awaited(scope, async () => 'ada');
    user.watchUnscoped((value) => void logs.push(value));

    await user.peekPromise();

    expect(logs).toEqual([{ status: 'data', value: 'ada' }]);
  });

  test('calls listener after streamed sets value', () => {
    let context: StreamedContext<number> | undefined;
    const count = streamed(scope, 0, (current) => {
      context = current;
    });
    count.watchUnscoped((value) => void logs.push(value));

    context?.set(1);

    expect(logs).toEqual([1]);
  });
});

describe('errors', () => {
  test('reports error and calls other listeners', () => {
    const count = new ValueNotifier(0);
    const error = new Error('failed');
    count.watchUnscoped(() => {
      throw error;
    });
    count.watchUnscoped(() => void logs.push('listener'));
    effect(scope, ({ watch }) => void logs.push(`effect ${watch(count)}`));
    logs = [];

    count.set(1);

    expect(console.error).toHaveBeenCalledExactlyOnceWith('Unscoped listener failed', error);
    expect(logs).toEqual(['listener', 'effect 1']);
  });

  test('keeps listener that threw', () => {
    const count = new ValueNotifier(0);
    count.watchUnscoped(() => {
      logs.push(count.peek());
      throw new Error('failed');
    });

    count.set(1);
    count.set(2);

    expect(logs).toEqual([1, 2]);
  });

  test('reports error of computed and does not call listener', () => {
    const count = new ValueNotifier(0);
    const error = new Error('failed');
    const positive = computed(({ watch }) => {
      if (watch(count) < 0) {
        throw error;
      }
      return watch(count);
    });
    positive.watchUnscoped((value) => void logs.push(value));

    count.set(-1);
    count.set(1);

    expect(console.error).toHaveBeenCalledExactlyOnceWith('Watched value failed', error);
    expect(logs).toEqual([1]);
  });

  test('stops listener that keeps setting its value', () => {
    const count = new ValueNotifier(0);
    count.watchUnscoped(() => count.set(count.peek() + 1));

    count.set(1);
    const stopped = count.peek();
    count.set(-1);

    expect(console.error).toHaveBeenCalledWith(
      'Unscoped listener failed',
      new Error('listener was called more than 100 times in one flush'),
    );
    expect(stopped).toBe(101);
    expect(count.peek()).toBe(-1);
  });
});
