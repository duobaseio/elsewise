import { log } from '@clack/prompts';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { step } from './step';

const indicator = vi.hoisted(() => ({ start: vi.fn(), stop: vi.fn(), error: vi.fn() }));

vi.mock('@clack/prompts', () => ({ log: { step: vi.fn() }, spinner: () => indicator }));

function terminal(isTTY: boolean): void {
  vi.spyOn(process, 'stderr', 'get').mockReturnValue({ isTTY } as typeof process.stderr);
}

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('step', () => {
  test('spins in a terminal until the work is done', async () => {
    terminal(true);
    const { promise, resolve } = Promise.withResolvers<string>();

    const done = step('Uploading', promise);
    expect(indicator.start).toHaveBeenCalledWith('Uploading');
    expect(indicator.stop).not.toHaveBeenCalled();
    resolve('uploaded');

    expect(await done).toBe('uploaded');
    expect(indicator.stop).toHaveBeenCalledWith('Uploading');
  });

  test('marks work that fails', async () => {
    terminal(true);

    await expect(step('Uploading', Promise.reject(new Error('refused')))).rejects.toThrow('refused');
    expect(indicator.error).toHaveBeenCalledWith('Uploading');
    expect(indicator.stop).not.toHaveBeenCalled();
  });

  test('prints a line without a terminal', async () => {
    terminal(false);

    expect(await step('Uploading', Promise.resolve('uploaded'))).toBe('uploaded');
    expect(log.step).toHaveBeenCalledWith('Uploading', { output: process.stderr });
    expect(indicator.start).not.toHaveBeenCalled();
  });
});
