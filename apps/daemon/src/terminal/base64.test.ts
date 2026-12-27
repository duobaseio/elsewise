import { describe, expect, test } from 'vitest';
import { decodeText } from './base64';

describe('decodeText', () => {
  test.each([
    ['', ''],
    ['YQ==', 'a'],
    ['YQ', 'a'],
    ['w7w=', 'ü'],
  ])('decodes %j to %j', (value, text) => {
    expect(decodeText(value)).toBe(text);
  });

  test.each([
    ['the wrong padding', 'YQ='],
    ['a length no text encodes to', 'YWJjZ'],
    ['characters outside of base64', 'YQ-_'],
    ['bytes that are not UTF-8', '/w=='],
  ])('returns undefined for %s', (_, value) => {
    expect(decodeText(value)).toBeUndefined();
  });
});
