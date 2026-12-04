import { describe, expect, test } from 'vitest';
import { UserProjectSettings } from './user-project-settings';

describe('UserProjectSettings', () => {
  test('keeps valid settings', () => {
    const settings = {
      editor: { tabSize: 2, visualGuides: [100], languages: { Go: { tabSize: 8, visualGuides: [] } } },
      fileTree: { hidden: ['notes/'] },
      workspace: { defaultBranchPrefix: 'matthias/' },
      terminal: { environment: { API_URL: 'http://localhost:8080' }, shell: '/bin/zsh -l' },
    };

    expect(UserProjectSettings.parse(settings)).toStrictEqual(settings);
  });

  test('omits missing sections', () => {
    expect(UserProjectSettings.parse({})).toStrictEqual({});
  });

  test('drops shared-only settings', () => {
    expect(
      UserProjectSettings.parse({
        editor: { indentUnit: '\t', lineSeparator: '\n', tabSize: 2, languages: { Go: { indentUnit: '\t' } } },
        fileSystem: { exclusions: ['target/'] },
      }),
    ).toStrictEqual({ editor: { tabSize: 2, languages: { Go: {} } } });
  });

  test('drops invalid value', () => {
    expect(UserProjectSettings.parse({ editor: { tabSize: 0, visualGuides: [80] } })).toStrictEqual({
      editor: { visualGuides: [80] },
    });
  });

  test.each([null, 'none', []])('drops section of %j', (section) => {
    expect(UserProjectSettings.parse({ terminal: section, fileTree: { hidden: [] } })).toStrictEqual({
      fileTree: { hidden: [] },
    });
  });

  test('keeps null shell', () => {
    expect(UserProjectSettings.parse({ terminal: { shell: null } })).toStrictEqual({ terminal: { shell: null } });
  });

  test('drops invalid shell', () => {
    expect(UserProjectSettings.parse({ terminal: { shell: "it's" } })).toStrictEqual({ terminal: {} });
  });

  test('drops environment with invalid name', () => {
    expect(UserProjectSettings.parse({ terminal: { environment: { 'A=B': 'vim' } } })).toStrictEqual({ terminal: {} });
  });
});
