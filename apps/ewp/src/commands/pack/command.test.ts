import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createProgram } from '../../program';
import { pack } from './pack';

vi.mock('./pack', () => ({ pack: vi.fn() }));

const ewpPack = (...args: string[]) => createProgram().parseAsync(['pack', ...args], { from: 'user' });

beforeEach(() => {
  vi.spyOn(process, 'exit').mockImplementation((code) => {
    throw new Error(`exited with ${code}`);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ewp pack', () => {
  test('refuses an unknown target', async () => {
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    await expect(ewpPack('--target', 'linux')).rejects.toThrow('exited with 1');
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining('Expected one of'));
    expect(pack).not.toHaveBeenCalled();
  });
});
