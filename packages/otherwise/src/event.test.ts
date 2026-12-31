import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { effect } from './effect';
import { Notifier } from './event';
import { batch } from './graph';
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

afterEach(() => {
  vi.restoreAllMocks();
});

describe('listen', () => {
  test('stops calling listener after it is removed', () => {
    const opened = new Notifier<string>();
    const unsubscribe = opened.listen(scope, (value) => void logs.push(value));
    opened.notify('a');

    unsubscribe();
    opened.notify('b');

    expect(logs).toEqual(['a']);
  });

  test('stops calling listener after scope is disposed', () => {
    const opened = new Notifier<string>();
    opened.listen(scope, (value) => void logs.push(value));
    opened.notify('a');

    scope.dispose();
    opened.notify('b');

    expect(logs).toEqual(['a']);
  });

  test('never calls listener of disposed scope', () => {
    const opened = new Notifier<string>();
    scope.dispose();

    opened.listen(scope, (value) => void logs.push(value));
    opened.notify('a');

    expect(logs).toEqual([]);
  });

  test('keeps other listener when listener is removed twice', () => {
    const opened = new Notifier<string>();
    const unsubscribe = opened.listen(scope, (value) => void logs.push(`first ${value}`));
    opened.listen(scope, (value) => void logs.push(`second ${value}`));

    unsubscribe();
    unsubscribe();
    opened.notify('a');

    expect(logs).toEqual(['second a']);
  });

  test('does not call listener for notify by later disposable of its scope', () => {
    const closed = new Notifier<string>();
    closed.listen(scope, (value) => void logs.push(value));
    scope.add(() => closed.notify('a'));

    scope.dispose();

    expect(logs).toEqual([]);
  });

  test('skips listener removed by earlier listener in same notify', () => {
    const opened = new Notifier<string>();
    opened.listen(scope, () => unsubscribe());
    const unsubscribe = opened.listen(scope, (value) => void logs.push(value));

    opened.notify('a');

    expect(logs).toEqual([]);
  });

  test('calls listener added during notify from next notify', () => {
    const opened = new Notifier<string>();
    let added = false;
    opened.listen(scope, () => {
      if (!added) {
        added = true;
        opened.listen(scope, (value) => void logs.push(value));
      }
    });

    opened.notify('a');
    opened.notify('b');

    expect(logs).toEqual(['b']);
  });
});

describe('listenUnscoped', () => {
  test('calls listeners in order added', () => {
    const opened = new Notifier<string>();
    opened.listenUnscoped((value) => void logs.push(`first ${value}`));
    opened.listen(scope, (value) => void logs.push(`second ${value}`));
    opened.listenUnscoped((value) => void logs.push(`third ${value}`));

    opened.notify('a');

    expect(logs).toEqual(['first a', 'second a', 'third a']);
  });

  test('stops calling listener after it is removed', () => {
    const opened = new Notifier<string>();
    const stop = opened.listenUnscoped((value) => void logs.push(value));
    opened.notify('a');

    stop();
    opened.notify('b');

    expect(logs).toEqual(['a']);
  });

  test('keeps other listener when listener is removed twice', () => {
    const opened = new Notifier<string>();
    const stop = opened.listenUnscoped((value) => void logs.push(`first ${value}`));
    opened.listenUnscoped((value) => void logs.push(`second ${value}`));

    stop();
    stop();
    opened.notify('a');

    expect(logs).toEqual(['second a']);
  });

  test('skips listener removed by earlier listener in same notify', () => {
    const opened = new Notifier<string>();
    opened.listenUnscoped(() => stop());
    const stop = opened.listenUnscoped((value) => void logs.push(value));

    opened.notify('a');

    expect(logs).toEqual([]);
  });

  test('reports error and calls other listeners', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const opened = new Notifier<string>();
    const error = new Error('failed');
    opened.listenUnscoped(() => {
      throw error;
    });
    opened.listenUnscoped((value) => void logs.push(value));

    opened.notify('a');

    expect(console.error).toHaveBeenCalledExactlyOnceWith('Unscoped listener failed', error);
    expect(logs).toEqual(['a']);
    expect(errors).toEqual([]);
  });

  test('reports rejection', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const opened = new Notifier<string>();
    const error = new Error('failed');
    opened.listenUnscoped(() => Promise.reject(error));

    opened.notify('a');

    await vi.waitFor(() => expect(console.error).toHaveBeenCalledExactlyOnceWith('Unscoped listener failed', error));
  });

  test('ignores rejection after listener is removed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const opened = new Notifier<string>();
    const completer = Promise.withResolvers<void>();
    const stop = opened.listenUnscoped(() => completer.promise);
    opened.notify('a');

    stop();
    completer.reject(new Error('failed'));
    await Promise.resolve();
    await Promise.resolve();

    expect(console.error).not.toHaveBeenCalled();
  });
});

describe('notify', () => {
  test('calls listener with each value', () => {
    const opened = new Notifier<string>();
    opened.listen(scope, (value) => void logs.push(value));

    opened.notify('a');
    opened.notify('b');

    expect(logs).toEqual(['a', 'b']);
  });

  test('calls listener for equal value', () => {
    const opened = new Notifier<string>();
    opened.listen(scope, (value) => void logs.push(value));

    opened.notify('a');
    opened.notify('a');

    expect(logs).toEqual(['a', 'a']);
  });

  test('calls listeners in order added', () => {
    const opened = new Notifier<string>();
    opened.listen(scope, (value) => void logs.push(`first ${value}`));
    opened.listen(scope, (value) => void logs.push(`second ${value}`));

    opened.notify('a');

    expect(logs).toEqual(['first a', 'second a']);
  });

  test('does not call listener for earlier notify', () => {
    const opened = new Notifier<string>();
    opened.notify('a');

    opened.listen(scope, (value) => void logs.push(value));

    expect(logs).toEqual([]);
  });
});

describe('errors', () => {
  test('sends error to scope handler and calls other listeners', () => {
    const error = new Error('failed');
    const opened = new Notifier<string>();
    opened.listen(scope, () => {
      throw error;
    });
    opened.listen(scope, (value) => void logs.push(value));

    opened.notify('a');

    expect(errors).toEqual([error]);
    expect(logs).toEqual(['a']);
  });

  test('sends error to scope of listener', () => {
    const other: unknown[] = [];
    const error = new Error('failed');
    const opened = new Notifier<string>();
    opened.listen(scope, (value) => void logs.push(value));
    opened.listen(new TreeScope('@test/b', { onError: (error) => void other.push(error) }), () => {
      throw error;
    });

    opened.notify('a');

    expect(errors).toEqual([]);
    expect(other).toEqual([error]);
  });

  test('keeps listener that threw', () => {
    const opened = new Notifier<string>();
    opened.listen(scope, (value) => {
      throw new Error(value);
    });

    opened.notify('a');
    opened.notify('b');

    expect(errors).toEqual([new Error('a'), new Error('b')]);
  });

  test('sends rejection to scope handler', async () => {
    const error = new Error('failed');
    const opened = new Notifier<string>();
    opened.listen(scope, async () => {
      throw error;
    });

    opened.notify('a');
    await Promise.resolve();

    expect(errors).toEqual([error]);
  });

  test('sends rejection of listener that removed itself to scope handler', async () => {
    const error = new Error('failed');
    const opened = new Notifier<string>();
    const unsubscribe = opened.listen(scope, async () => {
      unsubscribe();
      throw error;
    });

    opened.notify('a');
    await Promise.resolve();

    expect(errors).toEqual([error]);
  });

  test('ignores rejection after scope is disposed', async () => {
    const opened = new Notifier<string>();
    opened.listen(scope, async () => {
      await Promise.resolve();
      throw new Error('failed');
    });

    opened.notify('a');
    scope.dispose();
    await Promise.resolve();
    await Promise.resolve();

    expect(errors).toEqual([]);
  });
});

describe('batch', () => {
  test('calls listener at once in batch', () => {
    const opened = new Notifier<string>();
    opened.listen(scope, (value) => void logs.push(value));

    batch(() => {
      opened.notify('a');
      logs.push('end');
    });

    expect(logs).toEqual(['a', 'end']);
  });

  test('calls listener before effects of batch', () => {
    const opened = new Notifier<string>();
    const count = new ValueNotifier(0);
    opened.listen(scope, (value) => void logs.push(`listener ${value}`));
    effect(scope, ({ watch }) => void logs.push(`effect ${watch(count)}`));
    logs = [];

    batch(() => {
      count.set(1);
      opened.notify('a');
    });

    expect(logs).toEqual(['listener a', 'effect 1']);
  });

  test('calls listener with value set earlier in batch', () => {
    const opened = new Notifier<string>();
    const active = new ValueNotifier('a');
    opened.listen(scope, () => void logs.push(active.peek()));

    batch(() => {
      active.set('b');
      opened.notify('b');
    });

    expect(logs).toEqual(['b']);
  });
});

describe('effect', () => {
  test('calls listener during run of effect that notified', () => {
    const opened = new Notifier<string>();
    const active = new ValueNotifier('a');
    opened.listen(scope, (value) => void logs.push(`listener ${value}`));

    effect(scope, ({ watch }) => {
      opened.notify(watch(active));
      logs.push(`effect ${watch(active)}`);
    });
    active.set('b');

    expect(logs).toEqual(['listener a', 'effect a', 'listener b', 'effect b']);
  });

  test('runs effects for value set by listener before next listener', () => {
    const opened = new Notifier<string>();
    const active = new ValueNotifier('');
    opened.listen(scope, (value) => active.set(value));
    effect(scope, ({ watch }) => void logs.push(`effect ${watch(active)}`));
    opened.listen(scope, (value) => void logs.push(`listener ${value}`));
    logs = [];

    opened.notify('a');

    expect(logs).toEqual(['effect a', 'listener a']);
  });
});

describe('notify in listener', () => {
  test('calls listeners of notify in listener before other listeners', () => {
    const opened = new Notifier<string>();
    const closed = new Notifier<string>();
    opened.listen(scope, (value) => {
      closed.notify(value);
      logs.push(`first ${value}`);
    });
    opened.listen(scope, (value) => void logs.push(`second ${value}`));
    closed.listen(scope, (value) => void logs.push(`closed ${value}`));

    opened.notify('a');

    expect(logs).toEqual(['closed a', 'first a', 'second a']);
  });

  test('throws when notify is nested more than 100 deep', () => {
    const count = new Notifier<number>();
    count.listen(scope, (value) => {
      logs.push(value);
      count.notify(value + 1);
    });

    count.notify(1);

    expect(logs).toHaveLength(100);
    expect(errors).toEqual([new Error('notify nested more than 100 deep')]);
  });

  test('skips other listeners after notify is nested more than 100 deep', () => {
    const count = new Notifier<number>();
    const listener = (value: number) => {
      logs.push(value);
      count.notify(value + 1);
    };
    count.listen(scope, listener);
    count.listen(scope, listener);

    count.notify(1);

    expect(logs).toHaveLength(100);
    expect(errors).toEqual([new Error('notify nested more than 100 deep')]);
  });

  test('calls listeners again after notify was nested more than 100 deep', () => {
    const count = new Notifier<number>();
    count.listen(scope, (value) => {
      if (value > 0) {
        count.notify(value + 1);
      }
    });
    count.listen(scope, (value) => void logs.push(value));
    count.notify(1);
    logs = [];

    count.notify(0);

    expect(logs).toEqual([0]);
  });

  test('calls listener for more than 100 notifies in a row', () => {
    const count = new Notifier<number>();
    count.listen(scope, (value) => void logs.push(value));

    for (let value = 0; value < 150; value++) {
      count.notify(value);
    }

    expect(logs).toHaveLength(150);
    expect(errors).toEqual([]);
  });
});
