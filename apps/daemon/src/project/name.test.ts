import { afterEach, describe, expect, test, vi } from 'vitest';
import { ANIMALS, randomAnimal, repositoryName } from './name';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('repositoryName', () => {
  test.each([
    ['https://github.com/duobase/elsewise.git', 'elsewise'],
    ['https://github.com/duobase/elsewise', 'elsewise'],
    ['https://github.com/duobase/elsewise/', 'elsewise'],
    ['git@github.com:duobase/elsewise.git', 'elsewise'],
    ['/tmp/repos/local.git', 'local'],
    ['C:\\repos\\local', 'local'],
    ['https://github.com/duobase/..', ''],
    ['https://github.com/duobase/./', ''],
    ['', ''],
  ])('%j -> %j', (url, expected) => {
    expect(repositoryName(url)).toBe(expected);
  });
});

describe('randomAnimal', () => {
  test('draws an animal less often the more endangered it is', () => {
    const random = vi.spyOn(Math, 'random');
    const draws: Record<string, number> = {};
    for (let i = 0; i < ANIMALS.length; i++) {
      random.mockReturnValue((i + 0.5) / ANIMALS.length);
      const animal = randomAnimal();
      draws[animal] = (draws[animal] ?? 0) + 1;
    }
    expect(draws).toMatchObject({ fox: 64, bison: 32, lion: 16, tiger: 8, gorilla: 4 });
  });
});
