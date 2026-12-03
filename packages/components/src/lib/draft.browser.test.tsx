import { describe, expect, test } from 'vitest';
import { renderHook } from 'vitest-browser-react';
import { useDraft } from './draft';

function parse(text: string): number | undefined {
  return /^\d+(?:\.\d+)?$/.test(text) ? Number(text) : undefined;
}

describe('useDraft', () => {
  test('starts from saved', async () => {
    const { result } = await renderHook(() => useDraft(1.5, { parse }));

    expect(result.current[0]).toBe('1.5');
  });

  test('replaces draft with new saved', async () => {
    const { result, rerender } = await renderHook((saved: number = 1) => useDraft(saved, { parse }));
    await result.current[1]('abc');

    await rerender(2);

    expect(result.current[0]).toBe('2');
  });

  test('keeps draft parsing to new saved', async () => {
    const { result, rerender } = await renderHook((saved: number = 1) => useDraft(saved, { parse }));
    await result.current[1]('1.50');
    await rerender(1);
    expect(result.current[0]).toBe('1.50');

    await rerender(1.5);

    expect(result.current[0]).toBe('1.50');
  });

  test('replaces draft without parse', async () => {
    const { result, rerender } = await renderHook((saved: string = 'a') => useDraft(saved));
    await result.current[1]('b');
    await rerender('a');
    expect(result.current[0]).toBe('b');

    await rerender('c');

    expect(result.current[0]).toBe('c');
  });

  test('starts from initial of saved', async () => {
    const saved = ['a', 'b'];
    const { result } = await renderHook(() => useDraft(saved, { initial: (list) => list }));

    expect(result.current[0]).toBe(saved);
  });
});
