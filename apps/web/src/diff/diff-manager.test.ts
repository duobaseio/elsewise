import { APPLICATION_SCOPE } from '@elsewise/core';
import type { DiffSource } from '@elsewise/frontend-plugin';
import { describe, expect, test } from 'vitest';
import { DiffManager } from '@/diff/diff-manager';

// Returns a source with `id` whose revision is empty.
function source(id: string): DiffSource {
  return { id, label: id, revision: async () => ({ content: null }) };
}

describe('addSources', () => {
  test('adds sources until disposed', async () => {
    const manager = new DiffManager();
    const a = source('a');
    const scope = APPLICATION_SCOPE.child();
    manager.addSources(scope, [a]);

    expect(manager.sources.peek()).toEqual([a]);

    scope.dispose();

    expect(manager.sources.peek()).toEqual([]);
  });

  test('adds nothing in disposed scope', async () => {
    const scope = APPLICATION_SCOPE.child();
    scope.dispose();

    const manager = new DiffManager();
    manager.addSources(scope, [source('a')]);

    expect(manager.sources.peek()).toEqual([]);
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
