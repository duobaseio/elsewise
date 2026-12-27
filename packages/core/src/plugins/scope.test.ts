import { describe, expect, test } from 'vitest';
import { APPLICATION_SCOPE } from './scope';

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
