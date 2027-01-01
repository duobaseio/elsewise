import { describe, expect, test } from 'vitest';
import { APPLICATION_SCOPE } from './scope';

describe('APPLICATION_SCOPE', () => {
  test('never disposes added disposable', async () => {
    const events: string[] = [];

    APPLICATION_SCOPE.add(() => void events.push('dispose'));
    await Promise.resolve();

    expect(events).toEqual([]);
  });

  test('returns function that disposes', () => {
    const events: string[] = [];

    const dispose = APPLICATION_SCOPE.add(() => void events.push('dispose'));
    dispose();
    dispose();

    expect(events).toEqual(['dispose']);
  });

  test('returns disposable child', async () => {
    const events: string[] = [];
    const child = APPLICATION_SCOPE.child();
    child.add(() => void events.push('dispose'));

    child.dispose();

    expect(child.id).toBe('@elsewise');
    expect(child.parent).toBe(APPLICATION_SCOPE);
    expect(events).toEqual(['dispose']);
  });
});
