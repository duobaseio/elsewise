import fs from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { whichCommand } from 'which-command';
import { osc133, TestShell } from '../../../test/terminal/shell';

// TODO: Test Windows PowerShell on arm64 once its first command on a GitHub runner takes less than a minute.
const WINDOWS_X64 = process.platform === 'win32' && process.arch === 'x64';
const SHELLS = WINDOWS_X64 ? ['pwsh', 'powershell'] : ['pwsh'];

for (const name of SHELLS) {
  const program = (await whichCommand(name)) ?? '';
  describe.skipIf(program === '')(name, () => {
    let shell: TestShell;

    beforeEach(async () => {
      shell = await TestShell.create();
    });

    afterEach(async () => {
      await shell.close();
    });

    async function start(args: string[] = []): Promise<void> {
      await shell.start(program, args);
      await expect.poll(() => shell.output, { timeout: 10_000 }).toContain(osc133('A'));
    }

    test('sends a sequence at each prompt and command', async () => {
      await start();
      shell.write('echo $(20 + 1)\r');
      await expect.poll(() => shell.output.split(osc133('D;0'))[1]).toContain(osc133('A'));
      expect(shell.output).toContain(osc133('C'));
    });

    test('sends the exit code of a program', async () => {
      await start();
      shell.write(`& '${process.execPath}' -e 'process.exit(3)'\r`);
      await expect.poll(() => shell.output).toContain(osc133('D;3'));
    });

    test('sends 1 after a command that fails without an exit code', async () => {
      await start();
      shell.write('Get-Item no-such-file\r');
      await expect.poll(() => shell.output).toContain(osc133('D;1'));
    });

    test('sends 1 after a command that fails without an exit code once a program has failed', async () => {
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
}
