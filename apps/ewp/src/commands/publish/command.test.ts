import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createProgram } from '../../program';
import { publish } from './publish';

vi.mock('./publish', () => ({ publish: vi.fn() }));

const ewpPublish = (...args: string[]) => createProgram().parseAsync(['publish', ...args], { from: 'user' });

beforeEach(() => {
  vi.spyOn(process, 'exit').mockImplementation((code) => {
    throw new Error(`exited with ${code}`);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ewp publish', () => {
  test.each(['packed', ''])("refuses a plugin's folder with `--bundles '%s'`", async (bundles) => {
    await expect(ewpPublish('plugin', '--bundles', bundles)).rejects.toThrow("leave out the plugin's folder.");
    expect(publish).not.toHaveBeenCalled();
  });

  test('refuses --target with --bundles', async () => {
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    await expect(ewpPublish('--bundles', 'packed', '--target', 'linux-x64')).rejects.toThrow('exited with 1');
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining('cannot be used with'));
    expect(publish).not.toHaveBeenCalled();
  });
});
