import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { whichCommand } from 'which-command';
import { ARGUMENTS, TestShell } from '../../../test/terminal/shell';
import { nushell } from './nushell';

const NU = await whichCommand('nu');

describe.skipIf(!NU)('nushell', () => {
  const nu = NU ?? '';
  let shell: TestShell;

  beforeEach(async () => {
    shell = await TestShell.create();
  });

  afterEach(async () => {
    await shell.close();
  });

  describe('commandLine', () => {
    test('quotes the words that are not plain', () => {
      const line = nushell.commandLine(['claude', '--resume', 'a b', '', 'say "hi"', 'c:\\dir\\', '$HOME']);
      expect(line).toBe(String.raw`claude --resume "a b" "" "say \"hi\"" "c:\\dir\\" "$HOME"`);
    });

    test('escapes what expands from the history', () => {
      expect(nushell.commandLine(['claude', 'fix !this'])).toBe(String.raw`claude "fix \u{21}this"`);
    });

    test('runs a quoted program', () => {
      expect(nushell.commandLine(['/opt/my tools/claude', '-c'])).toBe('^"/opt/my tools/claude" -c');
    });

    test('types a program with its arguments quoted', async () => {
      await shell.typeArguments(nu, ['-l'], ARGUMENTS);
      await expect.poll(() => shell.receivedArguments()).toEqual(ARGUMENTS);
    });
  });
});
