import { describe, expect, test } from 'vitest';
import { unixCommandLine } from './unix';

describe('unixCommandLine', () => {
  test('escapes quotes and backslashes outside the quotes', () => {
    const line = unixCommandLine(['claude', '--resume', 'a b', '', "it's", 'c:\\dir\\']);
    expect(line).toBe(String.raw`claude --resume 'a b' '' 'it'\''s' 'c:'\\'dir'\\''`);
  });
});
