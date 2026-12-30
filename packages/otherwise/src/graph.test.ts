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
});
