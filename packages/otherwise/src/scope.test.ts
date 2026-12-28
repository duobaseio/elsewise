import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { TreeScope } from './scope';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('label', () => {
  test('is undefined by default', () => {
    expect(new TreeScope('@test/a').label).toBeUndefined();
  });

  test('is not inherited', () => {
    const scope = new TreeScope('@test/a', { label: 'parent' });

    expect(scope.label).toBe('parent');
    expect(scope.child().label).toBeUndefined();
    expect(scope.child({ label: 'child' }).label).toBe('child');
  });
});

describe('add', () => {
  test('keeps disposable until disposed', async () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');

    scope.add(() => void events.push('dispose'));

    expect(events).toEqual([]);
    await scope.dispose();
    expect(events).toEqual(['dispose']);
  });

  test('disposes at once in disposed scope', async () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    await scope.dispose();

    scope.add(() => void events.push('dispose'));

    expect(events).toEqual(['dispose']);
  });

  test('disposes at once while disposing', async () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    scope.add(() => scope.add(() => void events.push('late')));

    await scope.dispose();

    expect(events).toEqual(['late']);
  });

  test('disposes at once in child of disposing scope', async () => {
    const events: string[] = [];
    const gate = Promise.withResolvers<void>();
    const scope = new TreeScope('@test/a');
    const child = scope.child();
    scope.add(() => gate.promise);
    const disposed = scope.dispose();

    child.add(() => void events.push('late'));

    expect(events).toEqual(['late']);
    gate.resolve();
    await disposed;
  });

  test('handles throwing disposable in disposed scope', async () => {
    const scope = new TreeScope('@test/a');
    await scope.dispose();
    const error = new Error('failed');

    scope.add(() => {
      throw error;
    });

    await vi.waitFor(() => expect(console.error).toHaveBeenCalledWith('Scope @test/a failed', error));
  });
});

describe('handle', () => {
  test('logs label of failed scope without handler', () => {
    const child = new TreeScope('@test/a', { label: 'parent' }).child({ label: 'terminal 3' });
    const error = new Error('failed');

    child.handle(error);

    expect(console.error).toHaveBeenCalledWith('Scope @test/a (terminal 3) failed', error);
  });

  test('calls handler with error and scope', () => {
    const onError = vi.fn();
    const scope = new TreeScope('@test/a', { onError });
    const error = new Error('failed');

    scope.handle(error);

    expect(onError).toHaveBeenCalledWith(error, scope, expect.any(Function));
  });

  test('logs error without handler', () => {
    const error = new Error('failed');

    new TreeScope('@test/a').handle(error);

    expect(console.error).toHaveBeenCalledWith('Scope @test/a failed', error);
  });

  test('reports error without handler', () => {
    const reportError = vi.fn();
    vi.stubGlobal('reportError', reportError);
    const error = new Error('failed');

    new TreeScope('@test/a', { label: 'terminal 3' }).handle(error);

    expect(reportError).toHaveBeenCalledWith(new Error('Scope @test/a (terminal 3) failed', { cause: error }));
    expect(reportError.mock.calls[0]?.[0].cause).toBe(error);
    expect(console.error).not.toHaveBeenCalled();
  });

  test('uses parent handler in child without handler', () => {
    const onError = vi.fn();
    const child = new TreeScope('@test/a', { onError }).child();
    const error = new Error('failed');

    child.handle(error);

    expect(onError).toHaveBeenCalledWith(error, child, expect.any(Function));
  });

  test('calls child handler instead of parent handler', () => {
    const parent = vi.fn();
    const onError = vi.fn();
    const child = new TreeScope('@test/a', { onError: parent }).child({ onError });

    child.handle(new Error('failed'));

    expect(onError).toHaveBeenCalledOnce();
    expect(parent).not.toHaveBeenCalled();
  });

  test('calls parent handler on next', () => {
    const parent = vi.fn();
    const child = new TreeScope('@test/a', { onError: parent }).child({
      onError: (_error, _scope, next) => next(new Error('passed on')),
    });

    child.handle(new Error('failed'));

    expect(parent).toHaveBeenCalledWith(new Error('passed on'), child, expect.any(Function));
  });

  test('logs error on next in scope without parent', () => {
    const scope = new TreeScope('@test/a', { onError: (error, _scope, next) => next(error) });
    const error = new Error('failed');

    scope.handle(error);

    expect(console.error).toHaveBeenCalledWith('Scope @test/a failed', error);
  });

  test('sends error thrown by handler to parent handler', () => {
    const parent = vi.fn();
    const thrown = new Error('thrown');
    const child = new TreeScope('@test/a', { onError: parent }).child({
      onError: () => {
        throw thrown;
      },
    });

    child.handle(new Error('failed'));

    expect(parent).toHaveBeenCalledWith(thrown, child, expect.any(Function));
  });

  test('uses parent handler in child of disposed scope', async () => {
    const onError = vi.fn();
    const scope = new TreeScope('@test/a', { onError });
    await scope.dispose();
    const child = scope.child();
    const error = new Error('failed');

    child.handle(error);

    expect(onError).toHaveBeenCalledWith(error, child, expect.any(Function));
  });

  test('uses handler after dispose', async () => {
    const onError = vi.fn();
    const scope = new TreeScope('@test/a', { onError });
    const child = scope.child();
    await child.dispose();
    const error = new Error('failed');

    child.handle(error);

    expect(onError).toHaveBeenCalledWith(error, child, expect.any(Function));
  });
});

describe('child', () => {
  test('inherits id', () => {
    expect(new TreeScope('@test/a').child().id).toBe('@test/a');
  });

  test('is disposed with parent', async () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    const child = scope.child();
    child.add(() => void events.push('dispose'));

    await scope.dispose();

    expect(child.disposed).toBe(true);
    expect(events).toEqual(['dispose']);
  });

  test('is disposed in place among disposables', async () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    scope.add(() => void events.push('first'));
    const child = scope.child();
    scope.add(() => void events.push('third'));
    child.add(() => void events.push('second'));

    await scope.dispose();

    expect(events).toEqual(['third', 'second', 'first']);
  });

  test('is disposed in disposed scope', async () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    await scope.dispose();

    const child = scope.child();
    child.add(() => void events.push('dispose'));

    expect(child.disposed).toBe(true);
    expect(events).toEqual(['dispose']);
  });
});

describe('dispose', () => {
  test('disposes in reverse order', async () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    scope.add(() => void events.push('first'));
    scope.add(() => void events.push('second'));

    await scope.dispose();

    expect(events).toEqual(['second', 'first']);
  });

  test('waits for each disposable', async () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    scope.add(() => void events.push('first'));
    scope.add(async () => {
      await Promise.resolve();
      events.push('second');
    });

    await scope.dispose();

    expect(events).toEqual(['second', 'first']);
  });

  test('marks scope disposed at once', () => {
    const scope = new TreeScope('@test/a');

    void scope.dispose();

    expect(scope.disposed).toBe(true);
  });

  test('marks children disposed at once', async () => {
    const gate = Promise.withResolvers<void>();
    const scope = new TreeScope('@test/a');
    const child = scope.child();
    const grandchild = child.child();
    scope.add(() => gate.promise);

    const disposed = scope.dispose();

    expect(child.disposed).toBe(true);
    expect(grandchild.disposed).toBe(true);
    gate.resolve();
    await disposed;
  });

  test('disposes once', async () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    scope.add(() => void events.push('dispose'));

    await Promise.all([scope.dispose(), scope.dispose()]);
    await scope.dispose();

    expect(events).toEqual(['dispose']);
  });

  test('continues past throwing disposable', async () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    const error = new Error('failed');
    scope.add(() => void events.push('first'));
    scope.add(() => {
      throw error;
    });

    await scope.dispose();

    expect(events).toEqual(['first']);
    expect(console.error).toHaveBeenCalledWith('Scope @test/a failed', error);
  });

  test('sends throwing disposable to handler', async () => {
    const onError = vi.fn();
    const scope = new TreeScope('@test/a', { onError });
    const error = new Error('failed');
    scope.add(() => {
      throw error;
    });

    await scope.dispose();

    expect(onError).toHaveBeenCalledWith(error, scope, expect.any(Function));
  });

  test('leaves parent', async () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    const child = scope.child();
    child.add(() => void events.push('dispose'));

    await child.dispose();
    await scope.dispose();

    expect(events).toEqual(['dispose']);
  });

  test('keeps parent', async () => {
    const scope = new TreeScope('@test/a');

    await scope.child().dispose();

    expect(scope.disposed).toBe(false);
  });
});

describe('toAbortSignal', () => {
  test('aborts signal at once when disposed', () => {
    const scope = new TreeScope('@test/a');
    const signal = scope.toAbortSignal();

    void scope.dispose();

    expect(signal.aborted).toBe(true);
  });

  test('aborts child signal when parent is disposed', () => {
    const scope = new TreeScope('@test/a');
    const signal = scope.child().child().toAbortSignal();

    void scope.dispose();

    expect(signal.aborted).toBe(true);
  });

  test('keeps parent signal when child is disposed', () => {
    const scope = new TreeScope('@test/a');
    const signal = scope.toAbortSignal();

    void scope.child().dispose();

    expect(signal.aborted).toBe(false);
  });

  test('returns aborted signal in disposed scope', () => {
    const scope = new TreeScope('@test/a');
    const child = scope.child();
    void scope.dispose();

    expect(scope.toAbortSignal().aborted).toBe(true);
    expect(child.toAbortSignal().aborted).toBe(true);
    expect(child.child().toAbortSignal().aborted).toBe(true);
  });

  test('returns same signal', () => {
    const scope = new TreeScope('@test/a');

    expect(scope.toAbortSignal()).toBe(scope.toAbortSignal());
  });
});
