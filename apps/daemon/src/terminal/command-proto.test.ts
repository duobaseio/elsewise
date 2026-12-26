import os from 'node:os';
import type { TerminalCommand } from '@elsewise/daemon-plugin';
import { Code } from '@elsewise/transport';
import { describe, expect, test } from 'vitest';
import { fromProtoCommand, toProtoCommand } from './command-proto';

describe('toProtoCommand', () => {
  test.each<TerminalCommand>([
    { program: 'claude', args: [], env: {} },
    { program: 'claude', args: ['--resume', 'a b'], env: { TOKEN: 'secret' }, cwd: os.tmpdir() },
  ])('converts %j to message fromProtoCommand converts back', (command) => {
    expect(fromProtoCommand(toProtoCommand(command))).toEqual(command);
  });
});

describe('fromProtoCommand', () => {
  test.each([
    ['without program', { program: '' }],
    ['with line break in program', { program: 'a\nb' }],
    ['with line break in argument', { args: ['a\nb'] }],
    ['with relative folder', { absolutePath: 'app' }],
  ])('throws INVALID_ARGUMENT for command %s', (_name, fields) => {
    const message = { program: 'claude', args: [], env: {}, absolutePath: '', ...fields };
    expect(() => fromProtoCommand(message)).toThrow(expect.objectContaining({ code: Code.INVALID_ARGUMENT }));
  });
});
