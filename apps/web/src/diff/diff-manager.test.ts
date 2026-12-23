import { APPLICATION_SCOPE } from '@elsewise/core';
import type { DiffSource } from '@elsewise/frontend-plugin';
import { reaction } from 'mobx';
import { describe, expect, test, vi } from 'vitest';
import { DiffManager } from '@/diff/diff-manager';

// Returns a source with `id` whose revision is empty.
function source(id: string): DiffSource {
  return { id, label: id, revision: async () => ({ content: null }) };
}

describe('addSources', () => {
  test('adds sources until disposed, notifying', async () => {
    const listener = vi.fn();
    const manager = new DiffManager();
    reaction(() => manager.sources.get(), listener);
    const a = source('a');
    const scope = APPLICATION_SCOPE.child();
    manager.addSources(scope, [a]);

    expect(manager.sources.get()).toEqual([a]);

    await scope.dispose();

    expect(manager.sources.get()).toEqual([]);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  test('adds nothing in disposed scope', async () => {
    const scope = APPLICATION_SCOPE.child();
    await scope.dispose();

    const listener = vi.fn();
    const manager = new DiffManager();
    reaction(() => manager.sources.get(), listener);
    manager.addSources(scope, [source('a')]);

    expect(manager.sources.get()).toEqual([]);
    expect(listener).not.toHaveBeenCalled();
  });
});
