import { beforeEach, describe, expect, test } from 'vitest';
import { computed } from './computed';
import { effect } from './effect';
import { batch } from './graph';
import { type Disposable, TreeScope } from './scope';
import { VALUE_NODE, type ValueListenable, ValueNotifier } from './value';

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
  test('runs again after run disposed last effect', () => {
    const count = new ValueNotifier(1);
    let dispose: Disposable = () => {};
    const same = computed(({ watch }) => {
      const value = watch(count);
      if (value === 2) {
        dispose();
      }

      return value;
    });
    dispose = effect(scope, ({ watch }) => void watch(same));
    count.set(2);

    count.set(3);

    expect(same.peek()).toBe(3);
  });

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

  test('throws error of equals from peek', () => {
    const error = new Error('failed');
    const count = new ValueNotifier(0);
    const doubled = computed(({ watch }) => watch(count) * 2, {
      equals: () => {
        throw error;
      },
    });
    effect(scope, ({ watch }) => void watch(doubled));

    count.set(1);

    expect(() => doubled.peek()).toThrow(error);
  });

  test('sends error of equals to scope handler of watching effect', () => {
    const error = new Error('failed');
    const count = new ValueNotifier(0);
    const doubled = computed(({ watch }) => watch(count) * 2, {
      equals: () => {
        throw error;
      },
    });
    effect(scope, ({ watch }) => void watch(doubled));

    count.set(1);

    expect(errors).toEqual([error]);
  });

  test('runs other effects after equals threw', () => {
    const count = new ValueNotifier(0);
    const other = new ValueNotifier(0);
    const doubled = computed(({ watch }) => watch(count) * 2, {
      equals: () => {
        throw new Error('failed');
      },
    });
    effect(scope, ({ watch }) => void watch(doubled));
    effect(scope, ({ watch }) => void logs.push(watch(other)));

    batch(() => {
      count.set(1);
      other.set(1);
    });
    other.set(2);

    expect(logs).toEqual([0, 1, 2]);
  });

  test('returns new result after equals threw', () => {
    const error = new Error('failed');
    const count = new ValueNotifier(0);
    const doubled = computed(({ watch }) => watch(count) * 2, {
      equals: (a, b) => {
        if (b === 2) {
          throw error;
        }
        return a === b;
      },
    });
    effect(scope, ({ watch }) => void logs.push(watch(doubled)));

    count.set(1);
    count.set(2);

    expect(errors).toEqual([error]);
    expect(logs).toEqual([0, 4]);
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

describe('set in computed', () => {
  test('runs effect for value that computed set', () => {
    const count = new ValueNotifier(1);
    const copy = new ValueNotifier(0);
    const double = computed(({ watch }) => {
      copy.set(watch(count));
      return watch(count) * 2;
    });
    effect(scope, ({ watch }) => void logs.push(watch(copy)));
    effect(scope, ({ watch }) => void watch(double));

    count.set(2);

    expect(logs).toEqual([0, 1, 2]);
    expect(errors).toEqual([]);
  });

  test('stops computeds that set dependency of each other', () => {
    const a = new ValueNotifier(0);
    const b = new ValueNotifier(0);
    const first = computed(({ watch }) => {
      if (++runs < 1000) {
        b.set(watch(a) + 1);
      }

      return 0;
    });
    const second = computed(({ watch }) => {
      if (++runs < 1000) {
        a.set(watch(b) + 1);
      }

      return 0;
    });

    effect(scope, ({ watch }) => void watch(first));
    effect(scope, ({ watch }) => void watch(second));

    expect(runs).toBeLessThan(1000);
    expect(errors).toEqual([new Error('no effect ran in more than 100 passes of one flush')]);
  });
});

describe('cycle', () => {
  test('throws when computed peeks itself', () => {
    const self: ValueListenable<number> = computed(() => self.peek() + 1);

    expect(() => self.peek()).toThrow(new Error('computed read itself'));
  });

  test('throws when computed watches itself in later run', () => {
    const active = new ValueNotifier(false);
    const self: ValueListenable<number> = computed(({ watch }) => (watch(active) ? watch(self) + 1 : 0));
    self.peek();

    active.set(true);

    expect(() => self.peek()).toThrow(new Error('computed read itself'));
  });

  test('sends error to scope handler when watched computed watches itself in later run', () => {
    const active = new ValueNotifier(false);
    const self: ValueListenable<number> = computed(({ watch }) => (watch(active) ? watch(self) + 1 : 0));
    effect(scope, ({ watch }) => void logs.push(watch(self)));

    active.set(true);

    expect(logs).toEqual([0]);
    expect(errors).toEqual([new Error('computed read itself')]);
  });

  test('throws when computeds watch each other', () => {
    const a: ValueListenable<number> = computed(({ watch }) => watch(b) + 1);
    const b: ValueListenable<number> = computed(({ watch }) => watch(a) + 1);

    expect(() => a.peek()).toThrow(new Error('computed read itself'));
  });

  test('throws when computeds watch each other in later run', () => {
    const active = new ValueNotifier(false);
    const a: ValueListenable<number> = computed(({ watch }) => (watch(active) ? watch(b) + 1 : 0));
    const b: ValueListenable<number> = computed(({ watch }) => watch(a) + 1);
    b.peek();

    active.set(true);

    expect(() => b.peek()).toThrow(new Error('computed read itself'));
    expect(() => a.peek()).toThrow(new Error('computed read itself'));
  });

  test('sends error to scope handler when watched computeds watch each other in later run', () => {
    const active = new ValueNotifier(false);
    const a: ValueListenable<number> = computed(({ watch }) => (watch(active) ? watch(c) + 1 : 0));
    const b: ValueListenable<number> = computed(({ watch }) => watch(a) + 1);
    const c: ValueListenable<number> = computed(({ watch }) => watch(b) + 1);
    effect(scope, ({ watch }) => void logs.push(watch(c)));

    active.set(true);

    expect(logs).toEqual([2]);
    expect(errors).toEqual([new Error('computed read itself')]);
  });

  test('sets value that computed watching itself also watches', () => {
    const theme = new ValueNotifier('light');
    const dark = computed(({ watch }) => watch(theme) === 'dark');
    const self: ValueListenable<boolean> = computed(({ watch }) => {
      watch(dark);
      return watch(self);
    });
    effect(scope, ({ watch }) => void watch(self));

    theme.set('sepia');

    expect(errors).toEqual([new Error('computed read itself')]);
  });

  test('sets value that computeds watching each other also watch', () => {
    const theme = new ValueNotifier('light');
    const dark = computed(({ watch }) => watch(theme) === 'dark');
    const a: ValueListenable<number> = computed(({ watch }) => {
      watch(dark);
      return watch(b) + 1;
    });
    const b: ValueListenable<number> = computed(({ watch }) => watch(a) + 1);
    effect(scope, ({ watch }) => void watch(a));

    theme.set('sepia');

    expect(errors).toEqual([new Error('computed read itself')]);
  });

  test('sets value that computeds watching each other in later run also watch', () => {
    const theme = new ValueNotifier('light');
    const dark = computed(({ watch }) => watch(theme) === 'dark');
    const active = new ValueNotifier(false);
    const a: ValueListenable<number> = computed(({ watch }) => {
      watch(dark);
      return watch(active) ? watch(b) + 1 : 0;
    });
    const b: ValueListenable<number> = computed(({ watch }) => watch(a) + 1);
    effect(scope, ({ watch }) => {
      try {
        logs.push(watch(b));
      } catch {
        logs.push('error');
      }
    });
    active.set(true);

    theme.set('sepia');
    active.set(false);

    expect(logs).toEqual([1, 'error', 1]);
  });

  // TODO: `b` should be 1. See `track`.
  test('keeps error after computeds with scope stop watching each other', () => {
    const active = new ValueNotifier(true);
    const a: ValueListenable<number> = computed(({ watch }) => (watch(active) ? watch(b) + 1 : 0), { scope });
    const b: ValueListenable<number> = computed(({ watch }) => watch(a) + 1, { scope });
    expect(() => a.peek()).toThrow(new Error('computed read itself'));

    active.set(false);

    expect(() => b.peek()).toThrow(new Error('computed read itself'));
    expect(a.peek()).toBe(0);
  });

  test('runs again after computeds stop watching each other', () => {
    const active = new ValueNotifier(false);
    const a: ValueListenable<number> = computed(({ watch }) => (watch(active) ? watch(b) + 1 : 0));
    const b: ValueListenable<number> = computed(({ watch }) => watch(a) + 1);
    effect(scope, ({ watch }) => void logs.push(watch(b)));
    active.set(true);

    active.set(false);

    expect(logs).toEqual([1, 1]);
    expect(a.peek()).toBe(0);
  });
});
