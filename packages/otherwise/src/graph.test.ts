import { expect, test } from 'vitest';
import { DIRTY, MUTABLE, NONE, PENDING, RECURSED_CHECK, WATCHING } from './graph';

test('flags match alien-signals', async () => {
  const system: object = await import('alien-signals/system');

  expect(Reflect.get(system, 'ReactiveFlags')).toMatchObject({
    None: NONE,
    Mutable: MUTABLE,
    Watching: WATCHING,
    RecursedCheck: RECURSED_CHECK,
    Dirty: DIRTY,
    Pending: PENDING,
  });
});
