import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { whichCommand } from 'which-command';
import { ARGUMENTS, TestShell } from '../../../test/terminal/shell';

const FISH = process.platform === 'win32' ? undefined : await whichCommand('fish');

describe.skipIf(!FISH)('fish', () => {
  const fish = FISH ?? '';
  let shell: TestShell;

  beforeEach(async () => {
    shell = await TestShell.create();
  });

  afterEach(async () => {
    await shell.close();
  });

  describe('commandLine', () => {
    test('types a program with its arguments quoted', async () => {
      await shell.typeArguments(fish, ['-l'], ARGUMENTS);
      await expect.poll(() => shell.receivedArguments()).toEqual(ARGUMENTS);
    });
  });
});
