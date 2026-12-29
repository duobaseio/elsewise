import { beforeEach, describe, expect, test } from 'vitest';
import { computed } from './computed';
import { effect } from './effect';
import { batch } from './graph';
import { TreeScope } from './scope';
import { VALUE_NODE, ValueNotifier } from './value';

let scope: TreeScope;
let errors: unknown[];
let logs: unknown[];
let runs: number;

beforeEach(() => {
  errors = [];
  logs = [];
  runs = 0;
  scope = new TreeScope('@test/a', { onError: (error) => void errors.push(error) });
});

describe('computed', () => {
  test('does not run until read', () => {
    const count = new ValueNotifier(1);

    computed(({ watch }) => {
      runs++;
      return watch(count) * 2;
    });

    expect(runs).toBe(0);
  });

  test('returns result from peek', () => {
    const count = new ValueNotifier(1);
    const double = computed(({ watch }) => watch(count) * 2);

    expect(double.peek()).toBe(2);

    count.set(2);

    expect(double.peek()).toBe(4);
  });

  test('runs once for several reads while watched', () => {
    const count = new ValueNotifier(1);
    const double = computed(({ watch }) => {
      runs++;
      return watch(count) * 2;
    });
    effect(scope, ({ watch }) => void watch(double));
    effect(scope, ({ watch }) => void watch(double));

    double.peek();

    expect(runs).toBe(1);
  });

  test('runs again after watched value changes', () => {
    const count = new ValueNotifier(1);
    const double = computed(({ watch }) => watch(count) * 2);
    effect(scope, ({ watch }) => void logs.push(watch(double)));

    count.set(2);
    count.set(3);

    expect(logs).toEqual([2, 4, 6]);
  });

  test('skips run when other value changes', () => {
    const count = new ValueNotifier(1);
    const other = new ValueNotifier('a');
    const double = computed(({ watch }) => {
      runs++;
      return watch(count) * 2;
    });
    effect(scope, ({ watch }) => void logs.push(`${watch(double)} ${watch(other)}`));

    other.set('b');

    expect(logs).toEqual(['2 a', '2 b']);
    expect(runs).toBe(1);
  });

  test('does not run until read after change', () => {
    const count = new ValueNotifier(1);
    const shown = new ValueNotifier(true);
    const double = computed(({ watch }) => {
      runs++;
      return watch(count) * 2;
    });
    effect(scope, ({ watch }) => void (watch(shown) && watch(double)));

    batch(() => {
      count.set(2);
      expect(runs).toBe(1);
    });

    expect(runs).toBe(2);
  });

  test('keeps previous result for equal result', () => {
    const count = new ValueNotifier(1);
    const parity = computed(({ watch }) => ({ even: watch(count) % 2 === 0 }));
    effect(scope, ({ watch }) => void logs.push(watch(parity)));
    const first = parity.peek();

    count.set(3);

    expect(parity.peek()).toBe(first);
  });

  test('skips effect for equal result', () => {
    const count = new ValueNotifier(1);
    const parity = computed(({ watch }) => ({ even: watch(count) % 2 === 0 }));
    effect(scope, ({ watch }) => void logs.push(watch(parity).even));

    count.set(3);
    count.set(4);

    expect(logs).toEqual([false, true]);
  });

  test('compares results with equals option', () => {
    const count = new ValueNotifier(1);
    const parity = computed(({ watch }) => ({ even: watch(count) % 2 === 0 }), { equals: Object.is });
    effect(scope, ({ watch }) => void logs.push(watch(parity).even));

    count.set(3);

    expect(logs).toEqual([false, false]);
  });

  test('watches other computed', () => {
    const count = new ValueNotifier(1);
    const double = computed(({ watch }) => watch(count) * 2);
    const label = computed(({ watch }) => `double ${watch(double)}`);
    effect(scope, ({ watch }) => void logs.push(watch(label)));

    count.set(2);

    expect(logs).toEqual(['double 2', 'double 4']);
  });

  test('skips run of computed watching equal computed', () => {
    const count = new ValueNotifier(1);
    const even = computed(({ watch }) => watch(count) % 2 === 0);
    const label = computed(({ watch }) => {
      runs++;
      return watch(even) ? 'even' : 'odd';
    });
    effect(scope, ({ watch }) => void logs.push(watch(label)));

    count.set(3);

    expect(logs).toEqual(['odd']);
    expect(runs).toBe(1);
  });

  test('runs effect once for two computeds of one value', () => {
    const count = new ValueNotifier(1);
    const double = computed(({ watch }) => watch(count) * 2);
    const triple = computed(({ watch }) => watch(count) * 3);
    effect(scope, ({ watch }) => void logs.push(`${watch(double)} ${watch(triple)}`));

    count.set(2);

    expect(logs).toEqual(['2 3', '4 6']);
  });

  test('stops watching value that run no longer watches', () => {
    const detailed = new ValueNotifier(true);
    const name = new ValueNotifier('a');
    const title = computed(({ watch }) => {
      runs++;
      return watch(detailed) ? watch(name) : 'hidden';
    });
    effect(scope, ({ watch }) => void logs.push(watch(title)));

    detailed.set(false);
    name.set('b');

    expect(logs).toEqual(['a', 'hidden']);
    expect(runs).toBe(2);
    expect(name[VALUE_NODE].subs).toBeUndefined();
  });

  test('runs effect created after read of computed whose value was set back', () => {
    const count = new ValueNotifier(1);
    const double = computed(({ watch }) => watch(count) * 2);
    effect(scope, ({ watch }) => void watch(double));

    batch(() => {
      count.set(2);
      count.set(1);
      double.peek();
      effect(scope, ({ watch }) => void logs.push(watch(double)));
      count.set(3);
    });

    expect(logs).toEqual([2, 6]);
  });

  test('skips effect for value set and set back', () => {
    const count = new ValueNotifier(1);
    const double = computed(({ watch }) => {
      runs++;
      return watch(count) * 2;
    });
    effect(scope, ({ watch }) => void logs.push(watch(double)));

    batch(() => {
      count.set(2);
      count.set(1);
    });

    expect(logs).toEqual([2]);
    expect(runs).toBe(2);
  });
});

describe('scope', () => {
  test('runs once for several unwatched reads', () => {
    const count = new ValueNotifier(1);
    const double = computed(
      ({ watch }) => {
        runs++;
        return watch(count) * 2;
      },
      { scope },
    );

    double.peek();
    double.peek();

    expect(runs).toBe(1);
  });

  test('runs again after dependency changes', () => {
    const count = new ValueNotifier(1);
    const double = computed(
      ({ watch }) => {
        runs++;
        return watch(count) * 2;
      },
      { scope },
    );
    double.peek();

    count.set(2);

    expect(double.peek()).toBe(4);
    expect(double.peek()).toBe(4);
    expect(runs).toBe(2);
  });

  test('keeps result after last effect is disposed', () => {
    const count = new ValueNotifier(1);
    const double = computed(
      ({ watch }) => {
        runs++;
        return watch(count) * 2;
      },
      { scope },
    );
    const dispose = effect(new TreeScope('@test/b'), ({ watch }) => void watch(double));

    dispose();

    expect(double.peek()).toBe(2);
    expect(runs).toBe(1);
  });

  test('is held by dependency until scope is disposed', () => {
    const count = new ValueNotifier(1);
    const double = computed(({ watch }) => watch(count) * 2, { scope });
    double.peek();

    expect(count[VALUE_NODE].subs).toBeDefined();

    scope.dispose();

    expect(count[VALUE_NODE].subs).toBeUndefined();
  });

  test('runs again for each unwatched read after scope is disposed', () => {
    const count = new ValueNotifier(1);
    const double = computed(
      ({ watch }) => {
        runs++;
        return watch(count) * 2;
      },
      { scope },
    );
    double.peek();
    scope.dispose();

    double.peek();
    double.peek();

    expect(runs).toBe(3);
    expect(count[VALUE_NODE].subs).toBeUndefined();
  });

  test('runs again for each unwatched read when scope is already disposed', () => {
    const count = new ValueNotifier(1);
    scope.dispose();
    const double = computed(
      ({ watch }) => {
        runs++;
        return watch(count) * 2;
      },
      { scope },
    );

    double.peek();
    double.peek();

    expect(runs).toBe(2);
    expect(count[VALUE_NODE].subs).toBeUndefined();
  });

  test('stays watched by effect after scope is disposed', () => {
    const count = new ValueNotifier(1);
    const double = computed(({ watch }) => watch(count) * 2, { scope });
    const dispose = effect(new TreeScope('@test/b'), ({ watch }) => void logs.push(watch(double)));

    scope.dispose();
    count.set(2);

    expect(logs).toEqual([2, 4]);

    dispose();

    expect(count[VALUE_NODE].subs).toBeUndefined();
  });
});

describe('unwatched', () => {
  test('runs again for each read without dependencies', () => {
    const count = new ValueNotifier(1);
    const double = computed(() => count.peek() * 2);
    double.peek();

    count.set(2);

    expect(double.peek()).toBe(4);
  });

  test('runs again for each read', () => {
    const count = new ValueNotifier(1);
    const double = computed(({ watch }) => {
      runs++;
      return watch(count) * 2;
    });

    double.peek();
    double.peek();

    expect(runs).toBe(2);
  });

  test('is not held by value after read', () => {
    const count = new ValueNotifier(1);
    const double = computed(({ watch }) => watch(count) * 2);

    double.peek();

    expect(count[VALUE_NODE].subs).toBeUndefined();
  });

  test('is not held by value through other computed', () => {
    const count = new ValueNotifier(1);
    const double = computed(({ watch }) => watch(count) * 2);
    const label = computed(({ watch }) => `double ${watch(double)}`);

    expect(label.peek()).toBe('double 2');

    expect(count[VALUE_NODE].subs).toBeUndefined();
    expect(double[VALUE_NODE].subs).toBeUndefined();
  });

  test('is not held by value after last effect is disposed', () => {
    const count = new ValueNotifier(1);
    const double = computed(({ watch }) => watch(count) * 2);
    const dispose = effect(scope, ({ watch }) => void watch(double));
    const other = effect(scope, ({ watch }) => void watch(double));

    dispose();

    expect(count[VALUE_NODE].subs).toBeDefined();

    other();

    expect(count[VALUE_NODE].subs).toBeUndefined();
  });

  test('runs again when watched after last effect was disposed', () => {
    const count = new ValueNotifier(1);
    const double = computed(({ watch }) => watch(count) * 2);
    const dispose = effect(scope, ({ watch }) => void watch(double));
    dispose();
    count.set(2);

    effect(scope, ({ watch }) => void logs.push(watch(double)));
    count.set(3);

    expect(logs).toEqual([4, 6]);
  });
});

describe('errors', () => {
  test('throws error of run from peek', () => {
    const error = new Error('failed');
    const failing = computed(() => {
      throw error;
    });

    expect(() => failing.peek()).toThrow(error);
  });

  test('sends error of run to scope handler of watching effect', () => {
    const error = new Error('failed');
    const failing = computed(() => {
      throw error;
    });

    effect(scope, ({ watch }) => void watch(failing));

    expect(errors).toEqual([error]);
  });

  test('throws kept error without running again', () => {
    const error = new Error('failed');
    const failing = computed(() => {
      runs++;
      throw error;
    });
    effect(scope, ({ watch }) => void watch(failing));

    expect(() => failing.peek()).toThrow(error);
    expect(runs).toBe(1);
  });

  test('runs again after watched value of failed run changes', () => {
    const count = new ValueNotifier(0);
    const inverse = computed(({ watch }) => {
      const value = watch(count);
      if (value === 0) {
        throw new Error('zero');
      }
      return 1 / value;
    });
    effect(scope, ({ watch }) => void logs.push(watch(inverse)));

    count.set(2);

    expect(errors).toEqual([new Error('zero')]);
    expect(logs).toEqual([0.5]);
  });

  test('runs effect when result becomes error', () => {
    const count = new ValueNotifier(2);
    const inverse = computed(({ watch }) => {
      const value = watch(count);
      if (value === 0) {
        throw new Error('zero');
      }
      return 1 / value;
    });
    effect(scope, ({ watch }) => void logs.push(watch(inverse)));

    count.set(0);
    count.set(4);

    expect(logs).toEqual([0.5, 0.25]);
    expect(errors).toEqual([new Error('zero')]);
  });
});
