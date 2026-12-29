import { describe, expect, test } from 'vitest';
import { env } from './env';

describe('env', () => {
  test('defaults to the hosted service and no token', () => {
    expect(env({})).toEqual({ apiUrl: 'https://api.elsewise.dev', token: undefined });
  });

  test('reads the origin of the service and the token', () => {
    expect(env({ ELSEWISE_API_URL: 'http://localhost:3000/v1/', ELSEWISE_TOKEN: 'ew_u_ci' })).toEqual({
      apiUrl: 'http://localhost:3000',
      token: 'ew_u_ci',
    });
  });

  test('takes a blank variable as unset', () => {
    expect(env({ ELSEWISE_API_URL: '', ELSEWISE_TOKEN: '' })).toEqual(env({}));
  });

  test.each(['localhost', 'ftp://localhost'])('refuses the origin %s', (url) => {
    expect(() => env({ ELSEWISE_API_URL: url })).toThrow('ELSEWISE_API_URL: Must be an http or https URL.');
  });
});
