import path from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test.each([
  { production: undefined, name: 'elsewise-dev' },
  { production: false, name: 'elsewise-dev' },
  { production: true, name: 'elsewise' },
])('names the directories $name when production is $production', async ({ production, name }) => {
  if (production !== undefined) {
    vi.stubGlobal('ELSEWISE_PRODUCTION', production);
  }

  const { configLocalDir, dataLocalDir, projectDir } = await import('./dirs');

  expect(path.basename(projectDir())).toBe(name);
  for (const directory of [configLocalDir(), dataLocalDir()]) {
    expect(directory.split(path.sep).some((segment) => segment === name || segment.endsWith(`.${name}`))).toBe(true);
  }
});
