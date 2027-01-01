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
  test('keeps disposable until disposed', () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');

    scope.add(() => void events.push('dispose'));

    expect(events).toEqual([]);
    scope.dispose();
    expect(events).toEqual(['dispose']);
  });

  test('disposes at once in disposed scope', () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    scope.dispose();

    scope.add(() => void events.push('dispose'));

    expect(events).toEqual(['dispose']);
  });

  test('disposes at once while disposing', () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    scope.add(() => scope.add(() => void events.push('late')));

    scope.dispose();

    expect(events).toEqual(['late']);
  });

  test('disposes at once in child of disposing scope', () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    const child = scope.child();
    scope.add(() => child.add(() => void events.push('late')));

    scope.dispose();

    expect(events).toEqual(['late']);
  });

  test('handles throwing disposable in disposed scope', () => {
    const scope = new TreeScope('@test/a');
    scope.dispose();
    const error = new Error('failed');

    scope.add(() => {
      throw error;
    });

    expect(console.error).toHaveBeenCalledWith('Scope @test/a failed', error);
  });

  test('returns function that disposes', () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');

    const remove = scope.add(() => void events.push('dispose'));
    remove();

    expect(events).toEqual(['dispose']);
  });

  test('disposes once when removed and then disposed', () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    const remove = scope.add(() => void events.push('dispose'));

    remove();
    scope.dispose();

    expect(events).toEqual(['dispose']);
  });

  test('disposes once when removed twice', () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    const remove = scope.add(() => void events.push('dispose'));

    remove();
    remove();

    expect(events).toEqual(['dispose']);
  });

  test('disposes once when disposed and then removed', () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    const remove = scope.add(() => void events.push('dispose'));

    scope.dispose();
    remove();

    expect(events).toEqual(['dispose']);
  });

  test('disposes once when added to disposed scope and then removed', () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    scope.dispose();

    const remove = scope.add(() => void events.push('dispose'));
    remove();

    expect(events).toEqual(['dispose']);
  });

  test('keeps other disposables when one is removed', () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    scope.add(() => void events.push('first'));
    const remove = scope.add(() => void events.push('second'));
    scope.add(() => void events.push('third'));

    remove();
    scope.dispose();

    expect(events).toEqual(['second', 'third', 'first']);
  });

  test('sends error of removed disposable to handler', () => {
    const errors: unknown[] = [];
    const error = new Error('failed');
    const scope = new TreeScope('@test/a', { onError: (error) => void errors.push(error) });
    const remove = scope.add(() => {
      throw error;
    });

    remove();

    expect(errors).toEqual([error]);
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

  test('uses parent handler in child of disposed scope', () => {
    const onError = vi.fn();
    const scope = new TreeScope('@test/a', { onError });
    scope.dispose();
    const child = scope.child();
    const error = new Error('failed');

    child.handle(error);

    expect(onError).toHaveBeenCalledWith(error, child, expect.any(Function));
  });

  test('uses handler after dispose', () => {
    const onError = vi.fn();
    const scope = new TreeScope('@test/a', { onError });
    const child = scope.child();
    child.dispose();
    const error = new Error('failed');

    child.handle(error);

    expect(onError).toHaveBeenCalledWith(error, child, expect.any(Function));
  });
});

describe('child', () => {
  test('has scope as parent', () => {
    const scope = new TreeScope('@test/a');

    expect(scope.parent).toBeUndefined();
    expect(scope.child().parent).toBe(scope);
  });

  test('inherits id', () => {
    expect(new TreeScope('@test/a').child().id).toBe('@test/a');
  });

  test('is disposed with parent', () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    const child = scope.child();
    child.add(() => void events.push('dispose'));

    scope.dispose();

    expect(child.disposed).toBe(true);
    expect(events).toEqual(['dispose']);
  });

  test('is disposed in place among disposables', () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    scope.add(() => void events.push('first'));
    const child = scope.child();
    scope.add(() => void events.push('third'));
    child.add(() => void events.push('second'));

    scope.dispose();

    expect(events).toEqual(['third', 'second', 'first']);
  });

  test('is disposed in disposed scope', () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    scope.dispose();

    const child = scope.child();
    child.add(() => void events.push('dispose'));

    expect(child.disposed).toBe(true);
    expect(events).toEqual(['dispose']);
  });
});

describe('addChild', () => {
  test('keeps parent of child that is not added', () => {
    class Scope extends TreeScope {
      protected override addChild(): void {}
    }
    const events: string[] = [];
    const scope = new Scope('@test/a');
    const child = scope.child();
    child.add(() => void events.push('dispose'));

    scope.dispose();

    expect(child.parent).toBe(scope);
    expect(child.disposed).toBe(true);
    expect(events).toEqual([]);
  });
});

describe('dispose', () => {
  test('disposes in reverse order', () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    scope.add(() => void events.push('first'));
    scope.add(() => void events.push('second'));

    scope.dispose();

    expect(events).toEqual(['second', 'first']);
  });

  test('calls disposables before returning', () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    scope.add(() => void events.push('dispose'));

    scope.dispose();
    events.push('returned');

    expect(events).toEqual(['dispose', 'returned']);
  });

  test('sends rejection of async disposable to handler', async () => {
    const onError = vi.fn();
    const scope = new TreeScope('@test/a', { onError });
    const error = new Error('failed');
    scope.add(async () => {
      throw error;
    });

    scope.dispose();

    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(error, scope, expect.any(Function)));
  });

  test('marks scope disposed at once', () => {
    const scope = new TreeScope('@test/a');

    scope.dispose();

    expect(scope.disposed).toBe(true);
  });

  test('marks scope and children disposed before calling disposables', () => {
    const disposed: boolean[] = [];
    const scope = new TreeScope('@test/a');
    const child = scope.child();
    const grandchild = child.child();
    scope.add(() => void disposed.push(scope.disposed, child.disposed, grandchild.disposed));

    scope.dispose();

    expect(disposed).toEqual([true, true, true]);
  });

  test('disposes once', () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    scope.add(() => void events.push('dispose'));

    scope.dispose();
    scope.dispose();

    expect(events).toEqual(['dispose']);
  });

  test('continues past throwing disposable', () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    const error = new Error('failed');
    scope.add(() => void events.push('first'));
    scope.add(() => {
      throw error;
    });

    scope.dispose();

    expect(events).toEqual(['first']);
    expect(console.error).toHaveBeenCalledWith('Scope @test/a failed', error);
  });

  test('sends throwing disposable to handler', () => {
    const onError = vi.fn();
    const scope = new TreeScope('@test/a', { onError });
    const error = new Error('failed');
    scope.add(() => {
      throw error;
    });

    scope.dispose();

    expect(onError).toHaveBeenCalledWith(error, scope, expect.any(Function));
  });

  test('leaves parent', () => {
    const events: string[] = [];
    const scope = new TreeScope('@test/a');
    const child = scope.child();
    child.add(() => void events.push('dispose'));

    child.dispose();
    scope.dispose();

    expect(events).toEqual(['dispose']);
  });

  test('keeps parent', () => {
    const scope = new TreeScope('@test/a');

    scope.child().dispose();

    expect(scope.disposed).toBe(false);
  });
});

describe('toAbortSignal', () => {
  test('aborts signal at once when disposed', () => {
    const scope = new TreeScope('@test/a');
    const signal = scope.toAbortSignal();

    scope.dispose();

    expect(signal.aborted).toBe(true);
  });

  test('aborts child signal when parent is disposed', () => {
    const scope = new TreeScope('@test/a');
    const signal = scope.child().child().toAbortSignal();

    scope.dispose();

    expect(signal.aborted).toBe(true);
  });

  test('keeps parent signal when child is disposed', () => {
    const scope = new TreeScope('@test/a');
    const signal = scope.toAbortSignal();

    scope.child().dispose();

    expect(signal.aborted).toBe(false);
  });

  test('returns aborted signal in disposed scope', () => {
    const scope = new TreeScope('@test/a');
    const child = scope.child();
    scope.dispose();

    expect(scope.toAbortSignal().aborted).toBe(true);
    expect(child.toAbortSignal().aborted).toBe(true);
    expect(child.child().toAbortSignal().aborted).toBe(true);
  });

  test('returns same signal', () => {
    const scope = new TreeScope('@test/a');

    expect(scope.toAbortSignal()).toBe(scope.toAbortSignal());
  });
});
