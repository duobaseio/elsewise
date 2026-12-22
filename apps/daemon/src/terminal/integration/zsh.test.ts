import fs from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { whichCommand } from 'which-command';
import { osc133, TestShell } from '../../../test/terminal/shell';

const ZSH = process.platform === 'win32' ? undefined : await whichCommand('zsh');

describe.skipIf(!ZSH)('zsh', () => {
  const zsh = ZSH ?? '';
  let shell: TestShell;

  beforeEach(async () => {
    shell = await TestShell.create();
  });

  afterEach(async () => {
    await shell.close();
  });

  test.each(['-l', '-il'])('sends a sequence at each prompt and command with %s', async (arg) => {
    await fs.writeFile(path.join(shell.home, '.zshrc'), '');
    await shell.start(zsh, [arg]);
    shell.write('echo $((20 + 1))\r');
    await expect.poll(() => shell.output).toContain(`${osc133('D;0')}${osc133('A')}`);
    expect(shell.output).toContain(osc133('C'));
  });

  test('reads the startup files in the home folder', async () => {
    await fs.writeFile(path.join(shell.home, '.zshenv'), 'FROM_ZSHENV=environment\n');
    await fs.writeFile(path.join(shell.home, '.zshrc'), 'echo "loaded $FROM_ZSHENV"\n');
    await shell.start(zsh, ['-l']);
    await expect.poll(() => shell.screen()).toContain('loaded environment');
  });

  test('reads the startup files in a ZDOTDIR of the environment', async () => {
    const folder = path.join(shell.home, 'dotfiles');
    await fs.mkdir(folder);
    await fs.writeFile(path.join(folder, '.zshrc'), 'echo "loaded from $ZDOTDIR"\n');
    await shell.start(zsh, [], { ZDOTDIR: folder });
    await expect.poll(() => shell.screen()).toContain(`loaded from ${folder}`);
  });

  test('prints no warning with warn_create_global', async () => {
    await fs.writeFile(path.join(shell.home, '.zshrc'), 'setopt warn_create_global\n');
    await shell.start(zsh, ['-l']);
    shell.write('echo $((20 + 1))\r');
    await expect.poll(() => shell.output).toContain(`${osc133('D;0')}${osc133('A')}`);
    expect(shell.output).not.toContain('_elsewise');
  });

  test('starts unchanged with arguments of its own', async () => {
    await shell.start(zsh, ['-f']);
    shell.write('echo "dotfiles [$ZDOTDIR]"\r');
    await expect.poll(() => shell.screen()).toContain('dotfiles []');
    expect(shell.output).not.toContain(osc133('A'));
  });
});
