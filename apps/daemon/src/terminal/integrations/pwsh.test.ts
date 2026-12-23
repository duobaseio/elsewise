import fs from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { whichCommand } from 'which-command';
import { ARGUMENTS, osc133, TestShell } from '../../../test/terminal/shell';
import { pwsh } from './pwsh';

const PWSH = await whichCommand('pwsh');

describe.skipIf(!PWSH)('pwsh', { timeout: 60_000 }, () => {
  const program = PWSH ?? '';
  let shell: TestShell;

  beforeEach(async () => {
    shell = await TestShell.create();
  });

  afterEach(async () => {
    await shell.close();
  });

  async function start(args: string[] = []): Promise<void> {
    await shell.start(program, args);
    await expect.poll(() => shell.output, { timeout: 30_000 }).toContain(osc133('A'));
  }

  describe('startup script', () => {
    test('sends a sequence at each prompt and command', async () => {
      await start();
      shell.write('echo $(20 + 1)\r');
      await expect.poll(() => shell.output.split(osc133('D;0'))[1]).toContain(osc133('A'));
      expect(shell.output).toContain(osc133('C'));
      await expect.poll(() => shell.output.split(osc133('A'))[2]).toContain(osc133('B'));
    });

    test('sends the exit code of a program and 1 after a command that fails without one', async () => {
      await start();
      shell.write(`& '${process.execPath}' -e 'process.exit(3)'\r`);
      await expect.poll(() => shell.output).toContain(osc133('D;3'));
      shell.write('Get-Item no-such-file\r');
      await expect.poll(() => shell.output).toContain(osc133('D;1'));
    });

    test('leaves the startup script out of the history', async () => {
      await start();
      shell.write('echo "history $(@(Get-History).Count)"\r');
      await expect.poll(() => shell.screen()).toContain('history 0');
    });

    test.skipIf(process.platform === 'win32')('keeps the prompt of the profile', async () => {
      const profile = path.join(shell.home, '.config', 'powershell', 'Microsoft.PowerShell_profile.ps1');
      await fs.mkdir(path.dirname(profile), { recursive: true });
      await fs.writeFile(profile, 'Set-StrictMode -Version Latest\nfunction prompt { "last $? > " }\n');
      await start(['-l']);
      await expect.poll(() => shell.screen()).toContain('last True >');
      shell.write('Get-Item no-such-file\r');
      await expect.poll(() => shell.screen()).toContain('last False >');
    });

    test('starts unchanged with arguments of its own', async () => {
      await shell.start(program, ['-NoProfile', '-NoExit', '-Command', 'echo "own $(20 + 1)"']);
      await expect.poll(() => shell.screen(), { timeout: 10_000 }).toContain('own 21');
      expect(shell.output).not.toContain(osc133('A'));
    });
  });

  describe('commandLine', () => {
    test('quotes the words that are not plain', () => {
      const line = pwsh.commandLine(['claude', 'say "hi"', '"a b"', '', 'c:\\my dir\\']);
      expect(line).toBe(String.raw`claude 'say "hi"' '"a b"' '' 'c:\my dir\'`);
    });

    test('types a program with its arguments quoted', async () => {
      await shell.typeArguments(program, [], ARGUMENTS);
      await expect.poll(() => shell.receivedArguments(), { timeout: 10_000 }).toEqual(ARGUMENTS);
    });

    test('types a line longer than the 1,024 characters macOS holds', async () => {
      const long = 'x'.repeat(3_000);
      await shell.typeArguments(program, [], [long]);
      await expect.poll(() => shell.receivedArguments(), { timeout: 30_000 }).toEqual([long]);
    });

    test('types a program into a PowerShell with an execution policy', async () => {
      await shell.typeArguments(program, ['-NoProfile', '-ExecutionPolicy', 'Bypass'], ['a b']);
      await expect.poll(() => shell.receivedArguments(), { timeout: 30_000 }).toEqual(['a b']);
    });

    test.skipIf(process.platform === 'win32')('types a program in the constrained language mode', async () => {
      const profile = path.join(shell.home, '.config', 'powershell', 'Microsoft.PowerShell_profile.ps1');
      await fs.mkdir(path.dirname(profile), { recursive: true });
      await fs.writeFile(profile, "$ExecutionContext.SessionState.LanguageMode = 'ConstrainedLanguage'\n");
      await shell.typeArguments(program, ['-l'], ['a b']);
      await expect.poll(() => shell.receivedArguments(), { timeout: 30_000 }).toEqual(['a b']);
    });
  });
});
