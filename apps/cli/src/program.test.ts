import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createProgram } from './program';

const run = (...args: string[]) => createProgram().parseAsync(args, { from: 'user' });

const write = vi.fn(() => true);

beforeEach(() => {
  vi.spyOn(process.stdout, 'write').mockImplementation(write);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('hello', () => {
  test('greets the world', async () => {
    await run('hello');

    expect(write).toHaveBeenCalledWith('Hello, world!\n');
  });

  test('greets the given name', async () => {
    await run('hello', 'Elsewise');

    expect(write).toHaveBeenCalledWith('Hello, Elsewise!\n');
  });
});
