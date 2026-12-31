import { beforeEach, describe, expect, test } from 'vitest';
import { computed } from './computed';
import { effect } from './effect';
import { batch } from './graph';
import { TreeScope } from './scope';
import { VALUE_NODE, ValueNotifier } from './value';

let scope: TreeScope;
let errors: unknown[];
let logs: unknown[];

beforeEach(() => {
  errors = [];
  logs = [];
  scope = new TreeScope('@test/a', { onError: (error) => void errors.push(error) });
});

describe('effect', () => {
  test('runs at once', () => {
    const active = new ValueNotifier('a');

    effect(scope, ({ watch }) => void logs.push(watch(active)));
    logs.push('created');

    expect(logs).toEqual(['a', 'created']);
  });

  test('runs again on watched change', () => {
    const active = new ValueNotifier('a');
    effect(scope, ({ watch }) => void logs.push(watch(active)));

    active.set('b');
    active.set('c');

    expect(logs).toEqual(['a', 'b', 'c']);
  });

  test('runs every effect of value', () => {
    const active = new ValueNotifier('a');
    effect(scope, ({ watch }) => void logs.push(`first ${watch(active)}`));
    effect(scope, ({ watch }) => void logs.push(`second ${watch(active)}`));

    active.set('b');

    expect(logs).toEqual(['first a', 'second a', 'first b', 'second b']);
  });

  test('skips equal value', () => {
    const size = new ValueNotifier({ width: 10, height: 10 });
    effect(scope, ({ watch }) => void logs.push(watch(size).width));

    size.set({ width: 10, height: 10 });

    expect(logs).toEqual([10]);
  });

  test('skips peeked change', () => {
    const theme = new ValueNotifier('light');
    effect(scope, () => void logs.push(theme.peek()));

    theme.set('dark');

    expect(logs).toEqual(['light']);
  });

  test('runs once per change of value watched twice', () => {
    const active = new ValueNotifier('a');
    effect(scope, ({ watch }) => void logs.push(`${watch(active)} ${watch(active)}`));

    active.set('b');

    expect(logs).toEqual(['a a', 'b b']);
  });

  test('watches only what latest run watched', () => {
    const left = new ValueNotifier('l1');
    const right = new ValueNotifier('r1');
    const useLeft = new ValueNotifier(true);
    effect(scope, ({ watch }) => void logs.push(watch(useLeft) ? watch(left) : watch(right)));

    right.set('r2');
    useLeft.set(false);
    left.set('l2');
    right.set('r3');

    expect(logs).toEqual(['l1', 'r2', 'r3']);
    expect(left[VALUE_NODE].subs).toBeUndefined();
  });

  test('runs watchers of value set in effect after it ends', () => {
    const active = new ValueNotifier({ name: 'None' });
    const title = new ValueNotifier('');
    effect(scope, ({ watch }) => {
      title.set(watch(active).name);
      logs.push('named');
    });
    effect(scope, ({ watch }) => void logs.push(watch(title)));
    logs = [];

    active.set({ name: 'Terminal' });

    expect(logs).toEqual(['named', 'Terminal']);
  });

  test('runs watchers of value set in first run after it ends', () => {
    const title = new ValueNotifier('a');
    effect(scope, ({ watch }) => void logs.push(watch(title)));

    effect(scope, () => {
      title.set('b');
      logs.push('set');
    });

    expect(logs).toEqual(['a', 'set', 'b']);
  });

  test('throws on watch after run', () => {
    const active = new ValueNotifier('a');
    let late: (() => string) | undefined;
    effect(scope, ({ watch }) => {
      late = () => watch(active);
    });

    expect(() => late?.()).toThrow('watch was called after its run ended');
    expect(active[VALUE_NODE].subs).toBeUndefined();
  });

  test('throws on watch across async gap', async () => {
    const active = new ValueNotifier('a');
    let late: Promise<string> | undefined;
    effect(scope, ({ watch }) => {
      late = Promise.resolve().then(() => watch(active));
    });

    await expect(late).rejects.toThrow('watch was called after its run ended');
    expect(active[VALUE_NODE].subs).toBeUndefined();
  });
});

describe('scope', () => {
  test('stops effect at once when disposed', () => {
    const active = new ValueNotifier('a');
    effect(scope, ({ watch }) => void logs.push(watch(active)));

    scope.dispose();
    active.set('b');

    expect(logs).toEqual(['a']);
  });

  test('skips effect in disposed scope', () => {
    scope.dispose();

    effect(scope, () => void logs.push('ran'));

    expect(logs).toEqual([]);
  });

  test('skips effect in scope disposed by abort listener of run scope', () => {
    const active = new ValueNotifier('a');
    effect(scope, ({ watch, scope: run }) => {
      logs.push(watch(active));
      run.toAbortSignal().addEventListener('abort', () => scope.dispose());
    });

    active.set('b');

    expect(logs).toEqual(['a']);
  });
});

describe('run scope', () => {
  test('disposes run scope before next run', () => {
    const active = new ValueNotifier('a');
    const scopes: { disposed: boolean }[] = [];
    effect(scope, ({ watch, scope }) => {
      watch(active);
      scopes.push(scope);
    });

    active.set('b');

    expect(scopes.map(({ disposed }) => disposed)).toEqual([true, false]);
  });

  test('calls disposables of run scope before next run', () => {
    const active = new ValueNotifier('a');
    const slots = new Map<string, string>();
    effect(scope, ({ watch, scope }) => {
      const value = watch(active);
      slots.set('slot', value);
      logs.push(`set ${value}`);
      scope.add(() => {
        slots.delete('slot');
        logs.push(`delete ${value}`);
      });
    });

    active.set('b');

    expect(logs).toEqual(['set a', 'delete a', 'set b']);
    expect(slots.get('slot')).toBe('b');
  });

  test('disposes run scope when effect is disposed', () => {
    let run: { disposed: boolean } | undefined;
    const dispose = effect(scope, ({ scope }) => {
      run = scope;
    });

    dispose();

    expect(run?.disposed).toBe(true);
  });

  test('stops nested effect when outer effect runs again', () => {
    const a = { title: new ValueNotifier('a1') };
    const b = { title: new ValueNotifier('b1') };
    const active = new ValueNotifier(a);
    effect(scope, ({ watch, scope }) => {
      const view = watch(active);
      effect(scope, ({ watch }) => void logs.push(watch(view.title)));
    });

    active.set(b);
    a.title.set('a2');
    b.title.set('b2');

    expect(logs).toEqual(['a1', 'b1', 'b2']);
    expect(a.title[VALUE_NODE].subs).toBeUndefined();
  });

  test('skips nested effect that outer effect replaces', () => {
    const count = new ValueNotifier(0);
    effect(scope, ({ watch, scope }) => {
      effect(scope, ({ watch }) => void logs.push(`nested ${watch(count)}`));
      logs.push(`outer ${watch(count)}`);
    });
    logs = [];

    count.set(1);

    expect(logs).toEqual(['nested 1', 'outer 1']);
  });

  test('skips effect nested two levels deep', () => {
    const count = new ValueNotifier(0);
    effect(scope, ({ watch, scope }) => {
      effect(scope, ({ scope }) => {
        effect(scope, ({ watch }) => void logs.push(`nested ${watch(count)}`));
      });
      logs.push(`outer ${watch(count)}`);
    });
    logs = [];

    count.set(1);

    expect(logs).toEqual(['nested 1', 'outer 1']);
  });

  test('skips nested effect after other nested effect set value that outer effect watches', () => {
    const count = new ValueNotifier(0);
    const total = new ValueNotifier(0);
    effect(scope, ({ watch, scope }) => {
      logs.push(`outer ${watch(total)}`);
      effect(scope, ({ watch }) => total.set(watch(count)));
      effect(scope, ({ watch }) => void logs.push(`nested ${watch(count)}`));
    });
    logs = [];

    count.set(1);

    expect(logs).toEqual(['outer 1', 'nested 1']);
  });

  test('skips nested effect in child of run scope that outer effect replaces', () => {
    const count = new ValueNotifier(0);
    effect(scope, ({ watch, scope }) => {
      effect(scope.child(), ({ watch }) => void logs.push(`nested ${watch(count)}`));
      logs.push(`outer ${watch(count)}`);
    });
    logs = [];

    count.set(1);

    expect(logs).toEqual(['nested 1', 'outer 1']);
  });

  test('skips nested effect created after await that outer effect replaces', async () => {
    const count = new ValueNotifier(0);
    const other = new ValueNotifier(0);
    effect(scope, async ({ watch, scope }) => {
      const value = watch(count);
      await Promise.resolve();
      effect(scope, ({ watch }) => void logs.push(`nested ${value} ${watch(other)}`));
    });
    await Promise.resolve();
    logs = [];

    batch(() => {
      other.set(1);
      count.set(1);
    });
    await Promise.resolve();

    expect(logs).toEqual(['nested 1 1']);
  });

  test('runs effect created in run with other scope before outer effect', () => {
    const count = new ValueNotifier(0);
    let created = false;
    effect(scope, ({ watch }) => {
      if (!created) {
        created = true;
        effect(scope, ({ watch }) => void logs.push(`other ${watch(count)}`));
      }

      logs.push(`outer ${watch(count)}`);
    });
    logs = [];

    count.set(1);

    expect(logs).toEqual(['other 1', 'outer 1']);
  });

  test('runs nested effect when outer effect is unchanged', () => {
    const count = new ValueNotifier(0);
    effect(scope, ({ scope }) => {
      logs.push('outer');
      effect(scope, ({ watch }) => void logs.push(`nested ${watch(count)}`));
    });
    logs = [];

    count.set(1);

    expect(logs).toEqual(['nested 1']);
  });
});

describe('async run', () => {
  test('sends rejection to scope handler', async () => {
    const error = new Error('failed');

    effect(scope, async () => {
      throw error;
    });
    await new Promise((resolve) => setTimeout(resolve));

    expect(errors).toEqual([error]);
  });

  test('sends watch after await to scope handler', async () => {
    const active = new ValueNotifier('a');

    effect(scope, async ({ watch }) => {
      await Promise.resolve();
      watch(active);
    });
    await new Promise((resolve) => setTimeout(resolve));

    expect(errors).toEqual([new Error('watch was called after its run ended')]);
  });

  test('ignores rejection of superseded run', async () => {
    const active = new ValueNotifier('a');
    effect(scope, async ({ watch }) => {
      const value = watch(active);
      await Promise.resolve();
      throw new Error(value);
    });

    active.set('b');
    await new Promise((resolve) => setTimeout(resolve));

    expect(errors).toEqual([new Error('b')]);
  });

  test('ignores rejection after effect is disposed', async () => {
    const dispose = effect(scope, async () => {
      await Promise.resolve();
      throw new Error('failed');
    });

    dispose();
    await new Promise((resolve) => setTimeout(resolve));

    expect(errors).toEqual([]);
  });

  test('aborts run signal when next run starts', () => {
    const active = new ValueNotifier('a');
    const signals: AbortSignal[] = [];
    effect(scope, ({ watch, scope }) => {
      watch(active);
      signals.push(scope.toAbortSignal());
    });

    active.set('b');

    expect(signals.map(({ aborted }) => aborted)).toEqual([true, false]);
  });
});

describe('dispose', () => {
  test('stops effect', () => {
    const active = new ValueNotifier('a');
    const dispose = effect(scope, ({ watch }) => void logs.push(watch(active)));

    dispose();
    active.set('b');

    expect(logs).toEqual(['a']);
    expect(active[VALUE_NODE].subs).toBeUndefined();
  });

  test('stops effect disposed by abort listener of run scope', () => {
    const active = new ValueNotifier('a');
    const dispose = effect(scope, ({ watch, scope }) => {
      logs.push(watch(active));
      scope.toAbortSignal().addEventListener('abort', () => dispose());
    });

    active.set('b');
    active.set('c');

    expect(logs).toEqual(['a']);
    expect(active[VALUE_NODE].subs).toBeUndefined();
  });

  test('skips link of watch after effect disposed itself', () => {
    const active = new ValueNotifier('a');
    const late = new ValueNotifier('late');
    const dispose = effect(scope, ({ watch }) => {
      if (watch(active) === 'b') {
        dispose();
        logs.push(watch(late));
      }
    });

    active.set('b');

    expect(logs).toEqual(['late']);
    expect(late[VALUE_NODE].subs).toBeUndefined();
  });
});

describe('batch', () => {
  test('runs effect once for several sets', () => {
    const width = new ValueNotifier(10);
    const height = new ValueNotifier(10);
    effect(scope, ({ watch }) => void logs.push(`${watch(width)} ${watch(height)}`));

    batch(() => {
      width.set(1);
      height.set(1);
    });

    expect(logs).toEqual(['10 10', '1 1']);
  });

  test('runs effects when outermost batch ends', () => {
    const active = new ValueNotifier('a');
    effect(scope, ({ watch }) => void logs.push(watch(active)));

    batch(() => {
      batch(() => active.set('b'));
      logs.push('inner ended');
    });

    expect(logs).toEqual(['a', 'inner ended', 'b']);
  });

  test('returns new value from peek', () => {
    const active = new ValueNotifier('a');

    batch(() => {
      active.set('b');
      logs.push(active.peek());
    });

    expect(logs).toEqual(['b']);
  });

  test('runs effects when run throws', () => {
    const active = new ValueNotifier('a');
    effect(scope, ({ watch }) => void logs.push(watch(active)));
    const fail = () => {
      throw new Error('failed');
    };

    expect(() =>
      batch(() => {
        active.set('b');
        fail();
        active.set('c');
      }),
    ).toThrow('failed');
    expect(logs).toEqual(['a', 'b']);
  });

  test('runs effect once for value set and set back', () => {
    const active = new ValueNotifier('a');
    effect(scope, ({ watch }) => void logs.push(watch(active)));

    batch(() => {
      active.set('b');
      active.set('a');
    });

    expect(logs).toEqual(['a', 'a']);
  });

  test('runs effect once for value set and set back in effect', () => {
    const source = new ValueNotifier(0);
    const active = new ValueNotifier('a');
    effect(scope, ({ watch }) => void logs.push(watch(active)));
    effect(scope, ({ watch }) => {
      if (watch(source) === 1) {
        active.set('b');
        active.set('a');
      }
    });

    source.set(1);

    expect(logs).toEqual(['a', 'a']);
  });

  test('runs effect that watched value before it was set back', () => {
    const active = new ValueNotifier('a');
    effect(scope, ({ watch }) => void logs.push(`first ${watch(active)}`));

    batch(() => {
      active.set('b');
      effect(scope, ({ watch }) => void logs.push(`second ${watch(active)}`));
      active.set('a');
    });

    expect(logs).toContain('second a');
    expect(logs.at(-1)).toMatch(/ a$/);
  });

  test('runs effect for unwatched value set before it was watched', () => {
    const active = new ValueNotifier('a');
    active.set('b');
    effect(scope, ({ watch }) => void logs.push(watch(active)));

    active.set('a');

    expect(logs).toEqual(['b', 'a']);
  });

  test('returns value that effect ran with from peek', () => {
    const active = new ValueNotifier({ name: 'a' });
    effect(scope, ({ watch }) => void logs.push(watch(active)));

    batch(() => {
      active.set({ name: 'b' });
      active.set({ name: 'a' });
    });

    expect(logs.at(-1)).toBe(active.peek());
  });

  test('runs effects at once after batch', () => {
    const active = new ValueNotifier('a');
    effect(scope, ({ watch }) => void logs.push(watch(active)));

    batch(() => active.set('b'));
    active.set('c');

    expect(logs).toEqual(['a', 'b', 'c']);
  });
});

describe('set in effect', () => {
  test('runs effect again after it set watched value back', () => {
    const requested = new ValueNotifier(false);
    effect(scope, ({ watch }) => {
      if (watch(requested)) {
        requested.set(false);
        logs.push('run');
      }
    });

    requested.set(true);
    requested.set(true);
    requested.set(true);

    expect(logs).toEqual(['run', 'run', 'run']);
    expect(requested.peek()).toBe(false);
  });

  test('runs effect again after it clamped watched value', () => {
    const count = new ValueNotifier(0);
    effect(scope, ({ watch }) => {
      if (watch(count) > 10) {
        count.set(10);
      }
    });

    count.set(11);
    count.set(11);

    expect(count.peek()).toBe(10);
  });

  test('does not run effect that set watched value when other effect watches value', () => {
    const count = new ValueNotifier(0);
    effect(scope, ({ watch }) => {
      logs.push('run');
      count.set(watch(count) + 1);
    });

    effect(scope, ({ watch }) => void watch(count));

    expect(logs).toEqual(['run']);
    expect(count.peek()).toBe(1);
    expect(errors).toEqual([]);
  });

  test('does not run effect that set watched value when created after other effect', () => {
    const count = new ValueNotifier(0);
    effect(scope, ({ watch }) => void logs.push(watch(count)));

    effect(scope, ({ watch }) => count.set(watch(count) + 1));

    expect(logs).toEqual([0, 1]);
    expect(errors).toEqual([]);
  });

  test('runs effect that set watched value once for other change', () => {
    const count = new ValueNotifier(0);
    const other = new ValueNotifier('a');
    effect(scope, ({ watch }) => {
      watch(other);
      count.set(watch(count) + 1);
    });
    effect(scope, ({ watch }) => void logs.push(watch(count)));

    other.set('b');

    expect(logs).toEqual([1, 2]);
    expect(errors).toEqual([]);
  });

  test('runs effect that set value of watched computed once for other change', () => {
    const count = new ValueNotifier(0);
    const double = computed(({ watch }) => watch(count) * 2);
    effect(scope, ({ watch }) => void logs.push(watch(double)));
    effect(scope, ({ watch }) => {
      watch(double);
      count.set(count.peek() + 1);
    });

    count.set(5);

    expect(logs).toEqual([0, 2, 10, 12]);
    expect(errors).toEqual([]);
  });

  test('runs effect again after it set value and then watched computed of value', () => {
    const count = new ValueNotifier(1);
    const double = computed(({ watch }) => watch(count) * 2);
    effect(scope, ({ watch }) => {
      const value = watch(count);
      if (value % 2 === 0) {
        count.set(value + 1);
      }
      logs.push(watch(double));
    });

    count.set(10);
    count.set(20);

    expect(logs).toEqual([2, 22, 42]);
  });

  test('runs effect again after it set two values of watched computed', () => {
    const x = new ValueNotifier(0);
    const y = new ValueNotifier(0);
    const sum = computed(({ watch }) => watch(x) + watch(y));
    effect(scope, ({ watch }) => {
      const value = watch(sum);
      logs.push(value);
      if (value > 10) {
        x.set(1);
        y.set(1);
      }
    });

    x.set(20);
    x.set(5);

    expect(logs).toEqual([0, 20, 6]);
  });

  test('runs effect again after it set value of watched computed back', () => {
    const requested = new ValueNotifier(false);
    const pending = computed(({ watch }) => watch(requested));
    effect(scope, ({ watch }) => {
      if (watch(pending)) {
        requested.set(false);
        logs.push('run');
      }
    });

    requested.set(true);
    requested.set(true);
    requested.set(true);

    expect(logs).toEqual(['run', 'run', 'run']);
    expect(requested.peek()).toBe(false);
  });

  test('skips effect for equal computed after other watched values were set', () => {
    const a = new ValueNotifier(0);
    const b = new ValueNotifier(0);
    const count = new ValueNotifier(0);
    const even = computed(({ watch }) => watch(count) % 2 === 0);
    effect(scope, ({ watch }) => {
      watch(a);
      watch(b);
      watch(even);
      logs.push('run');
    });
    batch(() => {
      a.set(1);
      b.set(1);
    });

    count.set(2);

    expect(logs).toEqual(['run', 'run']);
  });

  test('counts run of effect that set watched value once', () => {
    const count = new ValueNotifier(0);
    const own = new ValueNotifier(0);
    const other = new ValueNotifier(0);
    effect(scope, ({ watch }) => {
      const value = watch(count);
      own.set(watch(own) + 1);
      other.set(value);
    });

    effect(scope, ({ watch }) => {
      const value = watch(other);
      if (value < 70) {
        count.set(value + 1);
      }
    });

    expect(count.peek()).toBe(70);
    expect(errors).toEqual([]);
  });

  test('runs effect again for value set by error handler', () => {
    const attempt = new ValueNotifier(0);
    const retrying = new TreeScope('@test/b', { onError: () => attempt.set(attempt.peek() + 1) });
    const started = new ValueNotifier(false);
    effect(retrying, ({ watch }) => {
      if (!watch(started)) {
        return;
      }

      logs.push(watch(attempt));
      if (attempt.peek() < 3) {
        throw new Error('failed');
      }
    });

    started.set(true);

    expect(logs).toEqual([0, 1, 2, 3]);
  });
});

describe('errors', () => {
  test('sends thrown error to scope handler', () => {
    const error = new Error('failed');

    effect(scope, () => {
      throw error;
    });

    expect(errors).toEqual([error]);
  });

  test('continues past throwing effect', () => {
    const active = new ValueNotifier('a');
    effect(scope, ({ watch }) => void logs.push(`first ${watch(active)}`));
    effect(scope, ({ watch }) => {
      throw new Error(watch(active));
    });
    effect(scope, ({ watch }) => void logs.push(`third ${watch(active)}`));

    active.set('b');

    expect(logs).toEqual(['first a', 'third a', 'first b', 'third b']);
    expect(errors).toEqual([new Error('a'), new Error('b')]);
  });

  test('keeps throwing effect active', () => {
    const active = new ValueNotifier('a');
    effect(scope, ({ watch }) => {
      throw new Error(watch(active));
    });

    active.set('b');
    active.set('c');

    expect(errors).toEqual([new Error('a'), new Error('b'), new Error('c')]);
  });

  test('stops effect that runs more than 100 times in flush', () => {
    const a = new ValueNotifier(0);
    const b = new ValueNotifier(0);
    effect(scope, ({ watch }) => b.set(watch(a) + 1));
    effect(scope, ({ watch }) => a.set(watch(b) + 1));

    expect(errors).toEqual([new Error('effect ran more than 100 times in one flush')]);
  });

  test('keeps other effect in loop active', () => {
    const a = new ValueNotifier(0);
    const b = new ValueNotifier(0);
    effect(scope, ({ watch }) => b.set(watch(a) + 1));
    effect(scope, ({ watch }) => a.set(watch(b) + 1));

    b.set(-1);

    expect(a.peek()).toBe(0);
    expect(a[VALUE_NODE].subs).toBeUndefined();
    expect(errors).toHaveLength(1);
  });

  test('keeps effect queued more than 100 times that did not run', () => {
    const count = new ValueNotifier(0);
    const large = computed(({ watch }) => watch(count) > 1000);
    effect(scope, ({ watch }) => void logs.push(watch(large)));
    const steps = Array.from({ length: 152 }, () => new ValueNotifier(0));
    for (let index = 0; index < 151; index++) {
      effect(scope, ({ watch }) => {
        const step = watch(steps[index]);
        if (step > 0) {
          count.set(index + 1);
          steps[index + 1].set(step);
        }
      });
    }

    steps[0].set(1);
    count.set(2000);

    expect(logs).toEqual([false, true]);
    expect(errors).toEqual([]);
  });

  test('keeps effect that ran 100 times and is queued again without change', () => {
    const count = new ValueNotifier(0);
    const copy = new ValueNotifier(0);
    const other = new ValueNotifier(0);
    const large = computed(({ watch }) => watch(other) > 1000);
    effect(scope, ({ watch }) => void logs.push(`${watch(count)} ${watch(large)}`));
    effect(scope, ({ watch }) => copy.set(watch(count)));
    effect(scope, ({ watch }) => {
      const value = watch(copy);
      if (value === 0) {
        return;
      }

      if (value < 100) {
        count.set(value + 1);
      } else {
        other.set(1);
      }
    });
    logs = [];

    count.set(1);
    count.set(500);

    expect(logs).toHaveLength(101);
    expect(errors).toEqual([]);
  });

  test('counts runs per flush', () => {
    const active = new ValueNotifier(0);
    effect(scope, ({ watch }) => void logs.push(`${watch(active)}`));

    for (let value = 1; value <= 150; value++) {
      active.set(value);
    }

    expect(logs).toHaveLength(151);
    expect(errors).toEqual([]);
  });
});
