/**
 * Returns the folder name from a git clone URL.
 *
 * Examples:
 * - https://github.com/foo/bar.git/ → bar
 * - git@github.com:foo/bar.git → bar
 * - C:\repos\bar → bar
 */
export function repositoryName(url: string): string {
  const segment =
    url
      .replace(/[/\\]+$/, '')
      .split(/[/\\:]/)
      .at(-1) ?? '';
  const name = segment.replace(/\.git$/, '');
  return name === '.' || name === '..' ? '' : name;
}

/**
 * Returns a random animal name.
 */
export function randomAnimal(): string {
  return ANIMALS[Math.floor(Math.random() * ANIMALS.length)] ?? 'fox';
}

/**
 * Land animals by their IUCN Red List status, where `common` is Least Concern and domestic animals.
 */
const ANIMAL_TIERS: Record<string, { weight: number; animals: readonly string[] }> = {
  common: {
    weight: 64,
    animals: [
      'armadillo',
      'badger',
      'bear',
      'beaver',
      'camel',
      'capybara',
      'cougar',
      'deer',
      'donkey',
      'fox',
      'gazelle',
      'goat',
      'hamster',
      'horse',
      'hyena',
      'kangaroo',
      'llama',
      'lynx',
      'meerkat',
      'mole',
      'monkey',
      'moose',
      'porcupine',
      'possum',
      'raccoon',
      'sheep',
      'skunk',
      'sloth',
      'squirrel',
      'warthog',
      'weasel',
      'wolf',
      'wolverine',
      'wombat',
      'yak',
    ],
  },
  nearThreatened: {
    weight: 32,
    animals: ['bison', 'hedgehog', 'otter', 'rabbit', 'zebra'],
  },
  vulnerable: {
    weight: 16,
    animals: ['cheetah', 'giraffe', 'hippo', 'koala', 'leopard', 'lion', 'panda'],
  },
  endangered: {
    weight: 8,
    animals: ['chimpanzee', 'elephant', 'gibbon', 'lemur', 'okapi', 'tapir', 'tiger'],
  },
  criticallyEndangered: {
    weight: 4,
    animals: ['gorilla', 'orangutan', 'pangolin', 'rhino'],
  },
  extinct: {
    weight: 1,
    animals: [],
  },
};

/**
 * Every animal, repeated as many times as its tier's weight.
 */
export const ANIMALS: readonly string[] = Object.values(ANIMAL_TIERS).flatMap(({ weight, animals }) =>
  animals.flatMap((animal) => Array<string>(weight).fill(animal)),
);
