import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { APPLICATION_SCOPE, PluginScope } from './scope';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('APPLICATION_SCOPE', () => {
  test('never disposes added disposable', async () => {
    const events: string[] = [];

    APPLICATION_SCOPE.add(() => void events.push('dispose'));
    await Promise.resolve();

    expect(events).toEqual([]);
  });

  test('returns disposable child', async () => {
    const events: string[] = [];
    const child = APPLICATION_SCOPE.child();
    child.add(() => void events.push('dispose'));

    await child.dispose();

    expect(child.id).toBe('@elsewise');
    expect(events).toEqual(['dispose']);
  });
});

describe('add', () => {
  test('keeps disposable until disposed', async () => {
    const events: string[] = [];
    const scope = new PluginScope('@test/a');

    scope.add(() => void events.push('dispose'));

    expect(events).toEqual([]);
    await scope.dispose();
    expect(events).toEqual(['dispose']);
  });

  test('disposes at once in disposed scope', async () => {
    const events: string[] = [];
    const scope = new PluginScope('@test/a');
    await scope.dispose();

    scope.add(() => void events.push('dispose'));

    expect(events).toEqual(['dispose']);
  });

  test('disposes at once while disposing', async () => {
    const events: string[] = [];
    const scope = new PluginScope('@test/a');
    scope.add(() => scope.add(() => void events.push('late')));

    await scope.dispose();

    expect(events).toEqual(['late']);
  });

  test('disposes at once in child of disposing scope', async () => {
    const events: string[] = [];
    const gate = Promise.withResolvers<void>();
    const scope = new PluginScope('@test/a');
    const child = scope.child();
    scope.add(() => gate.promise);
    const disposed = scope.dispose();

    child.add(() => void events.push('late'));

    expect(events).toEqual(['late']);
    gate.resolve();
    await disposed;
  });

  test('logs throwing disposable in disposed scope', async () => {
    const scope = new PluginScope('@test/a');
    await scope.dispose();
    const error = new Error('failed');

    scope.add(() => {
      throw error;
    });

    await vi.waitFor(() => expect(console.error).toHaveBeenCalledWith('Scope @test/a failed to dispose', error));
  });
});

describe('child', () => {
  test('inherits id', () => {
    expect(new PluginScope('@test/a').child().id).toBe('@test/a');
  });

  test('is disposed with parent', async () => {
    const events: string[] = [];
    const scope = new PluginScope('@test/a');
    const child = scope.child();
    child.add(() => void events.push('dispose'));

    await scope.dispose();

    expect(child.disposed).toBe(true);
    expect(events).toEqual(['dispose']);
  });

  test('is disposed in order created', async () => {
    const events: string[] = [];
    const scope = new PluginScope('@test/a');
    scope.add(() => void events.push('first'));
    const child = scope.child();
    scope.add(() => void events.push('third'));
    child.add(() => void events.push('second'));

    await scope.dispose();

    expect(events).toEqual(['third', 'second', 'first']);
  });

  test('is disposed in disposed scope', async () => {
    const events: string[] = [];
    const scope = new PluginScope('@test/a');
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
    const scope = new PluginScope('@test/a');
    scope.add(() => void events.push('first'));
    scope.add(() => void events.push('second'));

    await scope.dispose();

    expect(events).toEqual(['second', 'first']);
  });

  test('waits for each disposable', async () => {
    const events: string[] = [];
    const scope = new PluginScope('@test/a');
    scope.add(() => void events.push('first'));
    scope.add(async () => {
      await Promise.resolve();
      events.push('second');
    });

    await scope.dispose();

    expect(events).toEqual(['second', 'first']);
  });

  test('marks scope disposed at once', () => {
    const scope = new PluginScope('@test/a');

    void scope.dispose();

    expect(scope.disposed).toBe(true);
  });

  test('marks children disposed at once', async () => {
    const gate = Promise.withResolvers<void>();
    const scope = new PluginScope('@test/a');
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
    const scope = new PluginScope('@test/a');
    scope.add(() => void events.push('dispose'));

    await Promise.all([scope.dispose(), scope.dispose()]);
    await scope.dispose();

    expect(events).toEqual(['dispose']);
  });

  test('continues past throwing disposable', async () => {
    const events: string[] = [];
    const scope = new PluginScope('@test/a');
    const error = new Error('failed');
    scope.add(() => void events.push('first'));
    scope.add(() => {
      throw error;
    });

    await scope.dispose();

    expect(events).toEqual(['first']);
    expect(console.error).toHaveBeenCalledWith('Scope @test/a failed to dispose', error);
  });

  test('leaves parent', async () => {
    const events: string[] = [];
    const scope = new PluginScope('@test/a');
    const child = scope.child();
    child.add(() => void events.push('dispose'));

    await child.dispose();
    await scope.dispose();

    expect(events).toEqual(['dispose']);
  });

  test('keeps parent', async () => {
    const scope = new PluginScope('@test/a');

    await scope.child().dispose();

    expect(scope.disposed).toBe(false);
  });
});
