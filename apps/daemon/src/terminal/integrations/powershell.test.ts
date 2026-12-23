import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { whichCommand } from 'which-command';
import { ARGUMENTS, osc133, TestShell } from '../../../test/terminal/shell';
import { powershell } from './powershell';

// TODO: Test Windows PowerShell on arm64 once its first command on a GitHub runner takes less than a minute.
const WINDOWS_X64 = process.platform === 'win32' && process.arch === 'x64';
const POWERSHELL = WINDOWS_X64 ? await whichCommand('powershell') : undefined;

describe.skipIf(!POWERSHELL)('powershell', { timeout: 60_000 }, () => {
  const program = POWERSHELL ?? '';
  let shell: TestShell;

  beforeEach(async () => {
    shell = await TestShell.create();
  });

  afterEach(async () => {
    await shell.close();
  });

  describe('startup script', () => {
    test('sends a sequence at each prompt and command', async () => {
      await shell.start(program, []);
      await expect.poll(() => shell.output, { timeout: 30_000 }).toContain(osc133('A'));
      shell.write('echo $(20 + 1)\r');
      await expect.poll(() => shell.output.split(osc133('D;0'))[1]).toContain(osc133('A'));
      expect(shell.output).toContain(osc133('C'));
      await expect.poll(() => shell.output.split(osc133('A'))[2]).toContain(osc133('B'));
    });
  });

  describe('commandLine', () => {
    test('escapes the quotes in the arguments', () => {
      const line = powershell.commandLine(['claude', 'say "hi"', '"a b"', '', 'c:\\my dir\\']);
      expect(line).toBe(String.raw`claude 'say \"hi\"' '""a b""' '""' 'c:\my dir\\'`);
    });

    test('types a program with its arguments quoted', async () => {
      await shell.typeArguments(program, [], ARGUMENTS);
      await expect.poll(() => shell.receivedArguments(), { timeout: 10_000 }).toEqual(ARGUMENTS);
    });
  });
});
