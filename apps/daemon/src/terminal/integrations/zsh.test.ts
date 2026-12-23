import fs from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { whichCommand } from 'which-command';
import { ARGUMENTS, osc133, TestShell } from '../../../test/terminal/shell';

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

  describe('startup script', () => {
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

    test.each(['', 'unset zle_bracketed_paste'])(
      'sends a sequence once the prompt has ended with "%s"',
      async (line) => {
        const rc = ['build() { PS1="[$?] " }', 'precmd_functions+=(build)', line];
        await fs.writeFile(path.join(shell.home, '.zshrc'), rc.join('\n'));
        await shell.start(zsh, ['-l']);
        await expect.poll(() => shell.output.split('[0] ')[1]).toContain(osc133('B'));
        shell.write('(exit 3)\r');
        await expect.poll(() => shell.output.split('[3] ')[1]).toContain(osc133('B'));
      },
    );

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

  describe('commandLine', () => {
    test('types a program with its arguments quoted', async () => {
      await fs.writeFile(path.join(shell.home, '.zshrc'), '');
      await shell.typeArguments(zsh, ['-l'], ARGUMENTS);
      await expect.poll(() => shell.receivedArguments()).toEqual(ARGUMENTS);
    });

    test('types arguments that an alias, a correction and a key binding would change', async () => {
      const pair = ['pair() { LBUFFER+="("; RBUFFER=")$RBUFFER" }', 'zle -N pair', 'bindkey "(" pair'];
      const rc = ["alias -g ...='../..' json='| cat'", 'setopt correct_all', ...pair];
      await fs.writeFile(path.join(shell.home, '.zshrc'), rc.join('\n'));
      await fs.writeFile(path.join(shell.home, 'reviews'), '');
      const words = ['...', 'json', 'review', 'a (b'];
      await shell.typeArguments(zsh, ['-l'], words);
      await expect.poll(() => shell.receivedArguments()).toEqual(words);
    });

    test('types a long line once a slow prompt reads input', async () => {
      await fs.writeFile(path.join(shell.home, '.zshrc'), 'slow() { sleep 1 }\nprecmd_functions+=(slow)\n');
      const long = 'x'.repeat(5_000);
      await shell.typeArguments(zsh, ['-l'], [long]);
      await expect.poll(() => shell.receivedArguments()).toEqual([long]);
    });
  });
});
