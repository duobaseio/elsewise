import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ShellIntegrations } from './integrations';

const env = { HOME: '/home/demo' };
let directory: string;

beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'elsewise-integration-'));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(directory, { recursive: true, force: true });
});

describe('apply', () => {
  test('leaves a shell without a startup script unchanged', async () => {
    const command = { program: '/bin/fish', args: ['-l'], env };
    expect(await new ShellIntegrations(directory).apply(command)).toEqual(command);
  });

  test.skipIf(process.platform === 'win32')(
    'leaves a shell whose startup script cannot be written unchanged',
    async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const command = { program: '/bin/zsh', args: ['-l'], env };
      expect(await new ShellIntegrations(import.meta.filename).apply(command)).toEqual(command);
      expect(console.error).toHaveBeenCalledOnce();
    },
  );

  test.skipIf(process.platform === 'win32')('points the shell to an absolute path', async () => {
    const command = { program: '/bin/zsh', args: ['-l'], env };
    const { env: integrated } = await new ShellIntegrations(path.relative('', directory)).apply(command);
    expect(integrated.ZDOTDIR).toBe(path.join(directory, 'zsh'));
  });
});
