import { APPLICATION_SCOPE } from '@elsewise/core';
import type { DiffSource } from '@elsewise/frontend-plugin';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { DiffManager } from '@/diff/diff-manager';

// Returns a source with `id` whose revision is empty.
function source(id: string): DiffSource {
  return { id, label: id, revision: async () => ({ content: null }) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('addSources', () => {
  test('adds sources until disposed, notifying', async () => {
    const notify = vi.fn();
    const manager = new DiffManager();
    manager.onChange(notify);
    const a = source('a');
    const scope = APPLICATION_SCOPE.child();
    manager.addSources(scope, [a]);

    expect(manager.list()).toEqual([a]);

    await scope.dispose();

    expect(manager.list()).toEqual([]);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  test('adds nothing in disposed scope', async () => {
    const scope = APPLICATION_SCOPE.child();
    await scope.dispose();

    const notify = vi.fn();
    const manager = new DiffManager();
    manager.onChange(notify);
    manager.addSources(scope, [source('a')]);

    expect(manager.list()).toEqual([]);
    expect(notify).not.toHaveBeenCalled();
  });
});

describe('get', () => {
  test('returns source by id, else null', () => {
    const manager = new DiffManager();
    const a = source('a');
    manager.addSources(APPLICATION_SCOPE, [a]);

    expect(manager.get('a')).toBe(a);
    expect(manager.get('b')).toBeNull();
  });
});
