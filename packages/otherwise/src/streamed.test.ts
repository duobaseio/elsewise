import { beforeEach, describe, expect, test } from 'vitest';
import { effect } from './effect';
import { TreeScope } from './scope';
import { type StreamedContext, streamed } from './streamed';

let scope: TreeScope;
let errors: unknown[];
let logs: unknown[];

beforeEach(() => {
  errors = [];
  logs = [];
  scope = new TreeScope('@test/a', { onError: (error) => void errors.push(error) });
});

describe('start', () => {
  test('runs immediately', () => {
    let runs = 0;

    streamed(scope, 0, () => void runs++);

    expect(runs).toBe(1);
  });

  test('does not run again when value is set', () => {
    let runs = 0;
    let context: StreamedContext<number> | undefined;
    streamed(scope, 0, (current) => {
      runs++;
      context = current;
    });

    context?.set(1);

    expect(runs).toBe(1);
  });

  test('does not run in disposed scope', () => {
    let runs = 0;
    scope.dispose();

    streamed(scope, 0, () => void runs++);

    expect(runs).toBe(0);
  });

  test('sends thrown error to scope handler', () => {
    const error = new Error('failed');

    const count = streamed(scope, 0, () => {
      throw error;
    });

    expect(errors).toEqual([error]);
    expect(count.peek()).toBe(0);
  });

  test('sends rejection to scope handler', async () => {
    const error = new Error('failed');

    const count = streamed(scope, 0, async ({ set }) => {
      set(1);
      await Promise.resolve();
      throw error;
    });
    await new Promise((resolve) => setTimeout(resolve));

    expect(errors).toEqual([error]);
    expect(count.peek()).toBe(1);
  });

  test('does not send rejection to scope handler after scope is disposed', async () => {
    const failing = Promise.withResolvers<void>();
    streamed(scope, 0, () => failing.promise);

    scope.dispose();
    failing.reject(new Error('failed'));
    await new Promise((resolve) => setTimeout(resolve));

    expect(errors).toEqual([]);
  });
});

describe('set', () => {
  test('sets value', () => {
    let context: StreamedContext<number> | undefined;
    const count = streamed(scope, 0, (current) => {
      context = current;
    });

    context?.set(1);

    expect(count.peek()).toBe(1);
  });

  test('sets each value', () => {
    let context: StreamedContext<number> | undefined;
    const count = streamed(scope, 0, (current) => {
      context = current;
    });

    context?.set(1);
    context?.set(2);

    expect(count.peek()).toBe(2);
  });

  test('sets value during start', () => {
    const count = streamed(scope, 0, ({ set }) => set(1));

    expect(count.peek()).toBe(1);
  });

  test('sets value after await', async () => {
    const loading = Promise.withResolvers<number>();
    const count = streamed(scope, 0, async ({ set }) => set(await loading.promise));

    loading.resolve(1);
    await new Promise((resolve) => setTimeout(resolve));

    expect(count.peek()).toBe(1);
  });

  test('sets value after start resolves', async () => {
    let context: StreamedContext<number> | undefined;
    const count = streamed(scope, 0, async (current) => {
      context = current;
    });
    await new Promise((resolve) => setTimeout(resolve));

    context?.set(1);

    expect(count.peek()).toBe(1);
  });

  test('sets each stream item', async () => {
    async function* numbers() {
      yield 1;
      await Promise.resolve();
      yield 2;
    }
    const count = streamed(scope, 0, async ({ set }) => {
      for await (const number of numbers()) {
        set(number);
      }
    });
    effect(scope, ({ watch }) => void logs.push(watch(count)));

    await new Promise((resolve) => setTimeout(resolve));

    expect(logs).toEqual([0, 1, 2]);
  });

  test('does nothing after scope is disposed', () => {
    let context: StreamedContext<number> | undefined;
    const count = streamed(scope, 0, (current) => {
      context = current;
    });
    context?.set(1);

    scope.dispose();
    context?.set(2);

    expect(count.peek()).toBe(1);
  });
});

describe('peek', () => {
  test('is initial value until set', () => {
    const count = streamed(scope, 0, () => {});

    expect(count.peek()).toBe(0);
  });
});

describe('dispose', () => {
  test('does not abort signal before scope is disposed', async () => {
    let signal: AbortSignal | undefined;
    streamed(scope, 0, async ({ scope }) => {
      signal = scope.toAbortSignal();
    });

    await new Promise((resolve) => setTimeout(resolve));

    expect(signal?.aborted).toBe(false);
  });

  test('aborts signal', () => {
    let signal: AbortSignal | undefined;
    streamed(scope, 0, ({ scope }) => {
      signal = scope.toAbortSignal();
    });

    scope.dispose();

    expect(signal?.aborted).toBe(true);
  });

  test('keeps value', () => {
    const count = streamed(scope, 0, ({ set }) => set(1));

    scope.dispose();

    expect(count.peek()).toBe(1);
  });
});

describe('effect', () => {
  test('runs effect when value is set', () => {
    let context: StreamedContext<number> | undefined;
    const count = streamed(scope, 0, (current) => {
      context = current;
    });
    effect(scope, ({ watch }) => void logs.push(watch(count)));

    context?.set(1);

    expect(logs).toEqual([0, 1]);
  });

  test('does not run effect when equal value is set', () => {
    let context: StreamedContext<{ id: number }> | undefined;
    const user = streamed(scope, { id: 1 }, (current) => {
      context = current;
    });
    effect(scope, ({ watch }) => void logs.push(watch(user)));

    context?.set({ id: 1 });

    expect(logs).toEqual([{ id: 1 }]);
  });
});
