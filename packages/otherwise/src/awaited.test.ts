import { beforeEach, describe, expect, test } from 'vitest';
import { awaited } from './awaited';
import { effect } from './effect';
import { TreeScope } from './scope';
import { ValueNotifier } from './value';

let scope: TreeScope;
let errors: unknown[];
let logs: unknown[];

beforeEach(() => {
  errors = [];
  logs = [];
  scope = new TreeScope('@test/a', { onError: (error) => void errors.push(error) });
});

describe('load', () => {
  test('runs again when watched value changes', async () => {
    const selected = new ValueNotifier('ada');
    const user = awaited(scope, async ({ watch }) => watch(selected));
    await user.peekPromise();

    selected.set('grace');

    expect(await user.peekPromise()).toBe('grace');
    expect(user.peek()).toEqual({ status: 'data', value: 'grace' });
  });

  test('ignores result of replaced run', async () => {
    const selected = new ValueNotifier('ada');
    const pending = new Map<string, PromiseWithResolvers<string>>();
    const user = awaited(scope, ({ watch }) => {
      const loading = Promise.withResolvers<string>();
      pending.set(watch(selected), loading);
      return loading.promise;
    });

    selected.set('grace');
    pending.get('grace')?.resolve('grace');
    await user.peekPromise();
    pending.get('ada')?.resolve('ada');
    await Promise.resolve();

    expect(user.peek()).toEqual({ status: 'data', value: 'grace' });
  });

  test('ignores rejection of replaced run', async () => {
    const selected = new ValueNotifier('ada');
    const pending = new Map<string, PromiseWithResolvers<string>>();
    const user = awaited(scope, ({ watch }) => {
      const loading = Promise.withResolvers<string>();
      pending.set(watch(selected), loading);
      return loading.promise;
    });

    selected.set('grace');
    pending.get('ada')?.reject(new Error('aborted'));
    await Promise.resolve();

    expect(user.peek()).toEqual({ status: 'loading' });
  });

  test('aborts signal of replaced run', () => {
    const selected = new ValueNotifier('ada');
    const signals: AbortSignal[] = [];
    awaited(scope, ({ watch, scope }) => {
      watch(selected);
      signals.push(scope.toAbortSignal());
      return new Promise<string>(() => {});
    });

    selected.set('grace');

    expect(signals.map(({ aborted }) => aborted)).toEqual([true, false]);
  });

  test('does not send rejection to scope handler', async () => {
    const user = awaited(scope, async () => {
      throw new Error('failed');
    });

    await expect(user.peekPromise()).rejects.toThrow();

    expect(errors).toEqual([]);
  });
});

describe('peek', () => {
  test('is loading until load resolves', () => {
    const user = awaited(scope, () => new Promise<string>(() => {}));

    expect(user.peek()).toEqual({ status: 'loading' });
  });

  test('is data once load resolves', async () => {
    const user = awaited(scope, async () => 'ada');

    await user.peekPromise();

    expect(user.peek()).toEqual({ status: 'data', value: 'ada' });
  });

  test('is error once load rejects', async () => {
    const error = new Error('failed');
    const user = awaited(scope, async () => {
      throw error;
    });

    await expect(user.peekPromise()).rejects.toBe(error);

    expect(user.peek()).toEqual({ status: 'error', error });
  });

  test('is error when load throws', () => {
    const error = new Error('failed');
    const user = awaited<string>(scope, () => {
      throw error;
    });

    expect(user.peek()).toEqual({ status: 'error', error });
  });

  test('is error when load watches after await', async () => {
    const selected = new ValueNotifier(1);
    const user = awaited(scope, async ({ watch }) => {
      await Promise.resolve();
      return watch(selected);
    });

    await expect(user.peekPromise()).rejects.toEqual(new Error('watch was called after its run ended'));

    expect(user.peek().status).toBe('error');
  });

  test('keeps last value while loading', async () => {
    const selected = new ValueNotifier('ada');
    const user = awaited(scope, async ({ watch }) => watch(selected));
    await user.peekPromise();

    selected.set('grace');

    expect(user.peek()).toEqual({ status: 'loading', value: 'ada' });
  });

  test('keeps last value on error', async () => {
    const error = new Error('failed');
    const selected = new ValueNotifier('ada');
    const user = awaited(scope, async ({ watch }) => {
      const name = watch(selected);
      if (name === 'grace') {
        throw error;
      }
      return name;
    });
    await user.peekPromise();

    selected.set('grace');
    await expect(user.peekPromise()).rejects.toBe(error);

    expect(user.peek()).toEqual({ status: 'error', error, value: 'ada' });
  });

  test('keeps undefined as last value', async () => {
    const selected = new ValueNotifier(1);
    const user = awaited(scope, async ({ watch }) => void watch(selected));
    await user.peekPromise();

    selected.set(2);

    expect('value' in user.peek()).toBe(true);
  });

  test('keeps previous object on equal result', async () => {
    const selected = new ValueNotifier(1);
    const user = awaited(scope, async ({ watch }) => ({ name: 'ada', version: watch(selected) > 0 }));
    const first = await user.peekPromise();

    selected.set(2);

    expect(await user.peekPromise()).toBe(first);
    expect(user.peek().value).toBe(first);
  });

  test('is error when comparing results throws', async () => {
    const error = new Error('failed');
    class Point {
      equals(): boolean {
        throw error;
      }
    }
    const point = awaited(scope, async () => new Point());
    const first = await point.peekPromise();

    point.retry();

    await expect(point.peekPromise()).rejects.toBe(error);
    expect(point.peek()).toEqual({ status: 'error', error, value: first });
    expect(errors).toEqual([]);
  });
});

describe('peekPromise', () => {
  test('returns same promise while loading', () => {
    const user = awaited(scope, () => new Promise<string>(() => {}));

    expect(user.peekPromise()).toBe(user.peekPromise());
  });

  test('returns same promise after watched value changes while loading', async () => {
    const selected = new ValueNotifier('ada');
    const user = awaited(scope, async ({ watch }) => watch(selected));
    const first = user.peekPromise();

    selected.set('grace');

    expect(user.peekPromise()).toBe(first);
    expect(await first).toBe('grace');
  });

  test('returns same promise once resolved', async () => {
    const user = awaited(scope, async () => 'ada');
    const first = user.peekPromise();
    await first;

    expect(user.peekPromise()).toBe(first);
  });

  test('returns new promise once loading again', async () => {
    const selected = new ValueNotifier('ada');
    const user = awaited(scope, async ({ watch }) => watch(selected));
    const first = user.peekPromise();
    await first;

    selected.set('grace');

    expect(user.peekPromise()).not.toBe(first);
    expect(await user.peekPromise()).toBe('grace');
  });

  test('returns new promise when effect starts load on data', async () => {
    const selected = new ValueNotifier(1);
    const user = awaited(scope, async ({ watch }) => `user ${watch(selected)}`);
    effect(scope, ({ watch }) => {
      const state = watch(user);
      if (state.status === 'data' && state.value === 'user 1') {
        selected.set(2);
      }
    });

    expect(await user.peekPromise()).toBe('user 1');

    expect(user.peek()).toEqual({ status: 'loading', value: 'user 1' });
    expect(await user.peekPromise()).toBe('user 2');
  });

  test('returns new promise when effect starts load on error', async () => {
    const error = new Error('failed');
    const selected = new ValueNotifier(1);
    const user = awaited(scope, async ({ watch }) => {
      if (watch(selected) === 1) {
        throw error;
      }
      return 'user 2';
    });
    effect(scope, ({ watch }) => {
      if (watch(user).status === 'error') {
        selected.set(2);
      }
    });

    await expect(user.peekPromise()).rejects.toBe(error);

    expect(await user.peekPromise()).toBe('user 2');
  });

  test('rejects when load throws', async () => {
    const error = new Error('failed');
    const user = awaited<string>(scope, () => {
      throw error;
    });

    await expect(user.peekPromise()).rejects.toBe(error);
  });

  test('does not leave rejection of second load unhandled', async () => {
    const selected = new ValueNotifier('ada');
    const user = awaited(scope, async ({ watch }) => {
      const name = watch(selected);
      if (name === 'grace') {
        throw new Error('failed');
      }
      return name;
    });
    await user.peekPromise();

    selected.set('grace');
    await new Promise((resolve) => setTimeout(resolve));

    expect(user.peek().status).toBe('error');
  });
});

describe('retry', () => {
  test('runs load again', async () => {
    let runs = 0;
    const user = awaited(scope, async () => ++runs);
    await user.peekPromise();

    user.retry();

    expect(user.peek()).toEqual({ status: 'loading', value: 1 });
    expect(await user.peekPromise()).toBe(2);
  });

  test('runs load again each time', async () => {
    let runs = 0;
    const user = awaited(scope, async () => ++runs);
    await user.peekPromise();
    user.retry();
    await user.peekPromise();

    user.retry();

    expect(await user.peekPromise()).toBe(3);
  });

  test('runs load again while loading', () => {
    let runs = 0;
    const user = awaited(scope, () => {
      runs++;
      return new Promise<string>(() => {});
    });

    user.retry();

    expect(runs).toBe(2);
    expect(user.peek()).toEqual({ status: 'loading' });
  });

  test('runs load again after error', async () => {
    const error = new Error('failed');
    let runs = 0;
    const user = awaited(scope, async () => {
      if (++runs === 1) {
        throw error;
      }
      return 'ada';
    });
    await expect(user.peekPromise()).rejects.toBe(error);

    user.retry();

    expect(await user.peekPromise()).toBe('ada');
    expect(user.peek()).toEqual({ status: 'data', value: 'ada' });
  });

  test('does nothing after scope is disposed', async () => {
    let runs = 0;
    const user = awaited(scope, async () => ++runs);
    await user.peekPromise();
    scope.dispose();

    user.retry();

    expect(runs).toBe(1);
    expect(user.peek()).toEqual({ status: 'data', value: 1 });
  });
});

describe('dispose', () => {
  test('keeps value', async () => {
    const user = awaited(scope, async () => 'ada');
    await user.peekPromise();

    scope.dispose();

    expect(user.peek()).toEqual({ status: 'data', value: 'ada' });
  });

  test('rejects pending promise', async () => {
    const user = awaited(scope, () => new Promise<string>(() => {}));
    const pending = user.peekPromise();

    scope.dispose();

    await expect(pending).rejects.toEqual(new Error('awaited was disposed'));
    expect(user.peek()).toEqual({ status: 'loading' });
  });

  test('ignores result after scope is disposed', async () => {
    const loading = Promise.withResolvers<string>();
    const user = awaited(scope, () => loading.promise);

    scope.dispose();
    loading.resolve('ada');
    await Promise.resolve();

    expect(user.peek()).toEqual({ status: 'loading' });
  });

  test('ignores error thrown after scope is disposed', () => {
    const user = awaited<string>(scope, () => {
      scope.dispose();
      throw new Error('failed');
    });

    expect(user.peek()).toEqual({ status: 'loading' });
  });

  test('rejects promise in disposed scope', async () => {
    scope.dispose();

    const user = awaited(scope, async () => 'ada');

    await expect(user.peekPromise()).rejects.toEqual(new Error('awaited was disposed'));
    expect(user.peek()).toEqual({ status: 'loading' });
  });
});

describe('effect', () => {
  test('runs effect when status changes', async () => {
    const user = awaited(scope, async () => 'ada');
    effect(scope, ({ watch }) => void logs.push(watch(user)));

    await user.peekPromise();

    expect(logs).toEqual([{ status: 'loading' }, { status: 'data', value: 'ada' }]);
  });

  test('runs effect when loading again', async () => {
    const selected = new ValueNotifier('ada');
    const user = awaited(scope, async ({ watch }) => watch(selected));
    await user.peekPromise();
    effect(scope, ({ watch }) => void logs.push(watch(user).status));

    selected.set('grace');
    await user.peekPromise();

    expect(logs).toEqual(['data', 'loading', 'data']);
  });
});
