import fs from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { whichCommand } from 'which-command';
import { osc133, TestShell } from '../../../test/terminal/shell';

const BASH = process.platform === 'win32' ? undefined : await whichCommand('bash');

describe.skipIf(!BASH)('bash', () => {
  const bash = BASH ?? '';
  let shell: TestShell;

  beforeEach(async () => {
    shell = await TestShell.create();
  });

  afterEach(async () => {
    await shell.close();
  });

  test('sends a sequence at each prompt', async () => {
    await shell.start(bash, []);
    shell.write('echo $((20 + 1))\r');
    await expect.poll(() => shell.output.split('21\r\n')[1]).toContain(osc133('A'));
  });

  test('reads the startup file in the home folder', async () => {
    await fs.writeFile(path.join(shell.home, '.bashrc'), 'echo "loaded rc"\n');
    await shell.start(bash, []);
    await expect.poll(() => shell.screen()).toContain('loaded rc');
  });

  test.each(['-l', '-il'])('reads the profile in place of the startup file with %s', async (arg) => {
    await fs.writeFile(path.join(shell.home, '.bash_profile'), 'echo "loaded profile"\n');
    await fs.writeFile(path.join(shell.home, '.bashrc'), 'echo "loaded rc"\n');
    await shell.start(bash, [arg]);
    await expect.poll(() => shell.screen()).toContain('loaded profile');
    expect(await shell.screen()).not.toContain('loaded rc');
  });

  test('keeps an exported prompt command working in a nested bash', async () => {
    await fs.writeFile(path.join(shell.home, '.bashrc'), `export PROMPT_COMMAND='echo "code $?"'\n`);
    await shell.start(bash, []);
    shell.write(`${bash} --norc\r`);
    shell.write('(exit 3)\r');
    await expect.poll(() => shell.screen()).toContain('code 3');
    expect(await shell.screen()).not.toContain('command not found');
  });

  test('leaves an ERR trap to the commands the user runs', async () => {
    await fs.writeFile(path.join(shell.home, '.bashrc'), `trap 'echo "trapped $?"' ERR\n`);
    await shell.start(bash, []);
    shell.write('false\r');
    shell.write('echo $((20 + 1))\r');
    await expect.poll(() => shell.output.split('21\r\n')[1]).toContain(osc133('A'));
    expect(shell.output.split('trapped 1')).toHaveLength(2);
  });

  test.each(['set -u', 'shopt -u promptvars'])('prints nothing but the sequences after %s', async (option) => {
    await fs.writeFile(path.join(shell.home, '.bashrc'), `${option}\n`);
    await shell.start(bash, []);
    shell.write('echo $((20 + 1))\r');
    await expect.poll(() => shell.output.split('21\r\n')[1]).toContain(osc133('A'));
    expect(shell.output).not.toContain('_elsewise');
  });

  test('starts unchanged with arguments of its own', async () => {
    await fs.writeFile(path.join(shell.home, '.bashrc'), 'echo "loaded rc"\n');
    await shell.start(bash, ['--norc']);
    shell.write('echo $((20 + 1))\r');
    await expect.poll(() => shell.screen()).toContain('21');
    expect(shell.output).not.toContain(osc133('A'));
  });
});
