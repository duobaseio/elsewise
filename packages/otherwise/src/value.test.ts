import { describe, expect, test, vi } from 'vitest';
import { ValueNotifier } from './value';

describe('peek', () => {
  test('returns initial value', () => {
    expect(new ValueNotifier('a').peek()).toBe('a');
  });
});

describe('set', () => {
  test('replaces value', () => {
    const active = new ValueNotifier('a');

    active.set('b');

    expect(active.peek()).toBe('b');
  });

  test('keeps previous object on equal value', () => {
    const initial = { width: 10, height: 10 };
    const size = new ValueNotifier(initial);

    size.set({ width: 10, height: 10 });

    expect(size.peek()).toBe(initial);
  });

  test('replaces object on different value', () => {
    const next = { width: 20, height: 10 };
    const size = new ValueNotifier({ width: 10, height: 10 });

    size.set(next);

    expect(size.peek()).toBe(next);
  });

  test('compares with equals', () => {
    const equals = vi.fn((a: { id: number }, b: { id: number }) => a.id === b.id);
    const initial = { id: 1, name: 'a' };
    const user = new ValueNotifier(initial, { equals });

    user.set({ id: 1, name: 'b' });

    expect(equals).toHaveBeenCalledWith(initial, { id: 1, name: 'b' });
    expect(user.peek()).toBe(initial);
  });

  test('throws error of equals and keeps value', () => {
    const error = new Error('failed');
    const active = new ValueNotifier('a', {
      equals: () => {
        throw error;
      },
    });

    expect(() => active.set('b')).toThrow(error);
    expect(active.peek()).toBe('a');
  });
});
