import { afterEach, describe, expect, test, vi } from 'vitest';
import { effect } from './effect';
import { DIRTY, MUTABLE, NONE, PENDING, RECURSED_CHECK, WATCHING } from './graph';
import { TreeScope } from './scope';
import { ValueNotifier } from './value';

afterEach(() => {
  vi.unstubAllGlobals();
});

test('flags match alien-signals', async () => {
  const system: object = await import('alien-signals/system');

  expect(Reflect.get(system, 'ReactiveFlags')).toMatchObject({
    None: NONE,
    Mutable: MUTABLE,
    Watching: WATCHING,
    RecursedCheck: RECURSED_CHECK,
    Dirty: DIRTY,
    Pending: PENDING,
  });
});

describe('flush', () => {
  test('runs queued effects after error escapes', () => {
    vi.stubGlobal('reportError', ({ cause }: Error) => {
      throw cause;
    });
    const scope = new TreeScope('@test/a');
    const count = new ValueNotifier(0);
    const logs: number[] = [];
    effect(scope, ({ watch }) => {
      if (watch(count) === 1) {
        throw new Error('failed');
      }
    });
    effect(scope, ({ watch }) => void logs.push(watch(count)));
    expect(() => count.set(1)).toThrow(new Error('failed'));

    count.set(2);

    expect(logs).toEqual([0, 2]);
  });

  test('runs effects queued for next pass after error escapes', () => {
    vi.stubGlobal('reportError', ({ cause }: Error) => {
      throw cause;
    });
    const scope = new TreeScope('@test/a');
    const count = new ValueNotifier(0);
    const other = new ValueNotifier(0);
    const logs: number[] = [];
    effect(scope, ({ watch }) => {
      if (watch(count) === 1) {
        other.set(1);
      }
    });
    effect(scope, ({ watch }) => {
      if (watch(count) === 1) {
        throw new Error('failed');
      }
    });
    effect(scope, ({ watch }) => void logs.push(watch(other)));
    expect(() => count.set(1)).toThrow(new Error('failed'));

    count.set(2);

    expect(logs).toEqual([0, 1]);
  });

  test('runs effect that did not run after error escapes', () => {
    vi.stubGlobal('reportError', ({ cause }: Error) => {
      throw cause;
    });
    const scope = new TreeScope('@test/a');
    const count = new ValueNotifier(0);
    const other = new ValueNotifier(0);
    const logs: number[] = [];
    let failed = false;
    effect(scope, ({ watch, scope }) => {
      logs.push(watch(count));
      scope.add(() => {
        if (!failed) {
          failed = true;
          throw new Error('failed');
        }
      });
    });
    effect(scope, ({ watch }) => {
      watch(count);
      watch(other);
    });
    expect(() => count.set(1)).toThrow(new Error('failed'));

    other.set(1);

    expect(logs).toEqual([0, 1]);
  });

  test('runs effects after error before first run escapes', () => {
    const scope = new TreeScope('@test/a');
    const count = new ValueNotifier(0);
    const logs: number[] = [];
    effect(scope, ({ watch }) => void logs.push(watch(count)));
    vi.stubGlobal(
      'Map',
      class {
        constructor() {
          throw new RangeError('Maximum call stack size exceeded');
        }
      },
    );
    let thrown: unknown;
    try {
      count.set(1);
    } catch (error) {
      thrown = error;
    }
    vi.unstubAllGlobals();
    expect(thrown).toEqual(new RangeError('Maximum call stack size exceeded'));

    count.set(2);

    expect(logs).toEqual([0, 2]);
  });
});
