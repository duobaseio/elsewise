import fs from 'node:fs';
import { describe, expect, test } from 'vitest';
import { CliError, messageOf } from './error';
import { ISSUES } from './links';

function thrownBy(action: () => void): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('messageOf', () => {
  test('returns the message of a failure alone', () => {
    expect(messageOf(new CliError('Not signed in.'))).toBe('Not signed in.');
  });

  test('returns the message of a system error alone', () => {
    const error = thrownBy(() => fs.readFileSync('missing'));

    expect(messageOf(error)).toBe("ENOENT: no such file or directory, open 'missing'");
  });

  test('asks for a report of any other error with its stack trace', () => {
    const error = new TypeError('id is not a function');

    expect(messageOf(error)).toContain(ISSUES);
    expect(messageOf(error)).toContain(error.stack);
  });
});
