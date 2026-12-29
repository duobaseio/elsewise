import { beforeEach, describe, expect, test } from 'vitest';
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
  test('calls listener when batch ends', () => {
    const opened = new Notifier<string>();
    opened.listen(scope, (value) => void logs.push(value));

    batch(() => {
      opened.notify('a');
      logs.push('end');
    });

    expect(logs).toEqual(['end', 'a']);
  });

  test('calls listener after effects of batch', () => {
    const opened = new Notifier<string>();
    const count = new ValueNotifier(0);
    opened.listen(scope, (value) => void logs.push(`listener ${value}`));
    effect(scope, ({ watch }) => void logs.push(`effect ${watch(count)}`));
    logs = [];

    batch(() => {
      opened.notify('a');
      count.set(1);
    });

    expect(logs).toEqual(['effect 1', 'listener a']);
  });

  test('calls listeners in order notified', () => {
    const opened = new Notifier<string>();
    const closed = new Notifier<string>();
    opened.listen(scope, (value) => void logs.push(`opened ${value}`));
    closed.listen(scope, (value) => void logs.push(`closed ${value}`));

    batch(() => {
      closed.notify('a');
      opened.notify('b');
      closed.notify('c');
    });

    expect(logs).toEqual(['closed a', 'opened b', 'closed c']);
  });

  test('does not call listener added after notify in batch', () => {
    const opened = new Notifier<string>();
    opened.listen(scope, (value) => void logs.push(`first ${value}`));

    batch(() => {
      opened.notify('a');
      opened.listen(scope, (value) => void logs.push(`second ${value}`));
    });

    expect(logs).toEqual(['first a']);
  });

  test('does not call listener removed after notify in batch', () => {
    const opened = new Notifier<string>();
    const unsubscribe = opened.listen(scope, (value) => void logs.push(value));

    batch(() => {
      opened.notify('a');
      unsubscribe();
    });

    expect(logs).toEqual([]);
  });

  test('calls listener when batch that threw ends', () => {
    const opened = new Notifier<string>();
    opened.listen(scope, (value) => void logs.push(value));

    expect(() =>
      batch(() => {
        opened.notify('a');
        throw new Error('failed');
      }),
    ).toThrow(new Error('failed'));

    expect(logs).toEqual(['a']);
  });
});

describe('effect', () => {
  test('calls listener after effect that notified ended', () => {
    const opened = new Notifier<string>();
    const active = new ValueNotifier('a');
    opened.listen(scope, (value) => void logs.push(`listener ${value}`));

    effect(scope, ({ watch }) => {
      opened.notify(watch(active));
      logs.push(`effect ${watch(active)}`);
    });
    active.set('b');

    expect(logs).toEqual(['effect a', 'listener a', 'effect b', 'listener b']);
  });

  test('does not call listener that effect added after notify in batch', () => {
    const opened = new Notifier<string>();
    const version = new ValueNotifier(0);
    effect(scope, ({ watch, scope }) => {
      const current = watch(version);
      opened.listen(scope, (value) => void logs.push(`${value} ${current}`));
    });

    batch(() => {
      opened.notify('a');
      version.set(1);
    });
    opened.notify('b');

    expect(logs).toEqual(['b 1']);
  });

  test('counts runs of effect per notify', () => {
    const changed = new Notifier<number>();
    const count = new ValueNotifier(-1);
    changed.listen(scope, (value) => count.set(value));
    effect(scope, ({ watch }) => void logs.push(watch(count)));
    logs = [];

    batch(() => {
      for (let value = 0; value < 150; value++) {
        changed.notify(value);
      }
    });

    expect(logs).toHaveLength(150);
    expect(errors).toEqual([]);
  });

  test('runs effects for value set by listener before next notify', () => {
    const opened = new Notifier<string>();
    const active = new ValueNotifier('');
    opened.listen(scope, (value) => active.set(value));
    effect(scope, ({ watch }) => void logs.push(`effect ${watch(active)}`));
    opened.listen(scope, (value) => void logs.push(`listener ${value}`));
    logs = [];

    batch(() => {
      opened.notify('a');
      opened.notify('b');
    });

    expect(logs).toEqual(['listener a', 'effect a', 'listener b', 'effect b']);
  });
});

describe('notify in listener', () => {
  test('calls listeners of notify in listener after other listeners', () => {
    const opened = new Notifier<string>();
    const closed = new Notifier<string>();
    opened.listen(scope, (value) => {
      closed.notify(value);
      logs.push(`first ${value}`);
    });
    opened.listen(scope, (value) => void logs.push(`second ${value}`));
    closed.listen(scope, (value) => void logs.push(`closed ${value}`));

    opened.notify('a');

    expect(logs).toEqual(['first a', 'second a', 'closed a']);
  });

  test('throws when listener notifies itself more than 10000 times', () => {
    const count = new Notifier<number>();
    count.listen(scope, (value) => {
      logs.push(value);
      count.notify(value + 1);
    });

    count.notify(1);

    expect(logs).toHaveLength(10001);
    expect(errors).toEqual([new Error('notify caused more than 10000 notifies')]);
  });

  test('throws when listener and effect keep notifying each other', () => {
    const count = new Notifier<number>();
    const latest = new ValueNotifier(0);
    count.listen(scope, (value) => latest.set(value));
    effect(scope, ({ watch }) => {
      if (watch(latest) > 0) {
        count.notify(watch(latest) + 1);
      }
    });

    count.notify(1);

    expect(errors).toEqual([new Error('notify caused more than 10000 notifies')]);
  });

  test('throws when listeners that each notify again cause more than 10000 notifies', () => {
    const count = new Notifier<number>();
    let calls = 0;
    const listener = (value: number) => {
      if (++calls < 60000) {
        count.notify(value + 1);
      }
    };
    count.listen(scope, listener);
    count.listen(scope, listener);

    count.notify(1);

    expect(calls).toBeLessThan(60000);
    expect(errors).toContainEqual(new Error('notify caused more than 10000 notifies'));
  });

  test('calls listener for more than 100 notifies in batch', () => {
    const count = new Notifier<number>();
    count.listen(scope, (value) => void logs.push(value));

    batch(() => {
      for (let value = 0; value < 150; value++) {
        count.notify(value);
      }
    });

    expect(logs).toHaveLength(150);
    expect(errors).toEqual([]);
  });

  test('calls listeners for more than 10000 notifies in batch that each cause notify', () => {
    const opened = new Notifier<number>();
    const closed = new Notifier<number>();
    opened.listen(scope, (value) => closed.notify(value));
    closed.listen(scope, (value) => void logs.push(value));

    batch(() => {
      for (let value = 0; value < 10001; value++) {
        opened.notify(value);
      }
    });

    expect(logs).toHaveLength(10001);
    expect(errors).toEqual([]);
  });

  test('calls listeners of other notify after notify caused more than 10000 notifies', () => {
    const count = new Notifier<number>();
    const listener = (value: number) => count.notify(value + 1);
    count.listen(scope, listener);
    count.listen(scope, listener);
    const other = new Notifier<number>();
    other.listen(scope, (value) => {
      logs.push(value);
      if (value < 100) {
        other.notify(value + 1);
      }
    });

    batch(() => {
      count.notify(1);
      other.notify(1);
    });

    expect(logs).toHaveLength(100);
    expect(errors).toContainEqual(new Error('notify caused more than 10000 notifies'));
  });
});
