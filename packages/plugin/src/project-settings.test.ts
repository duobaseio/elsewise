import { describe, expect, test } from 'vitest';
import { ProjectSettings } from './project-settings';

describe('ProjectSettings', () => {
  test('keeps valid settings', () => {
    const settings = {
      editor: {
        tabSize: 2,
        indentUnit: '\t',
        lineSeparator: '\n',
        visualGuides: [80, 120],
        languages: { Go: { tabSize: 8, indentUnit: '\t', lineSeparator: null, visualGuides: [] } },
      },
      fileTree: { hidden: ['dist/'] },
      workspace: { defaultBranchPrefix: 'feature/' },
      fileSystem: { exclusions: ['target/'] },
    };

    expect(ProjectSettings.parse(settings)).toStrictEqual(settings);
  });

  test('omits missing sections', () => {
    expect(ProjectSettings.parse({})).toStrictEqual({});
  });

  test('omits missing values', () => {
    expect(ProjectSettings.parse({ editor: { languages: { Go: {} } }, fileTree: {} })).toStrictEqual({
      editor: { languages: { Go: {} } },
      fileTree: {},
    });
  });

  test('drops invalid value', () => {
    expect(ProjectSettings.parse({ editor: { tabSize: 0, indentUnit: '  ' } })).toStrictEqual({
      editor: { indentUnit: '  ' },
    });
  });

  test('drops invalid language value', () => {
    expect(
      ProjectSettings.parse({ editor: { languages: { Go: { tabSize: 'wide', visualGuides: [100] } } } }),
    ).toStrictEqual({ editor: { languages: { Go: { visualGuides: [100] } } } });
  });

  test.each([null, 'none', []])('drops section of %j', (section) => {
    expect(ProjectSettings.parse({ editor: section, workspace: { defaultBranchPrefix: '' } })).toStrictEqual({
      workspace: { defaultBranchPrefix: '' },
    });
  });

  test('drops unknown keys', () => {
    expect(
      ProjectSettings.parse({ appearance: { brightness: 'dark' }, editor: { lineNumbers: false, tabSize: 2 } }),
    ).toStrictEqual({ editor: { tabSize: 2 } });
  });

  test('keeps null line separator', () => {
    expect(ProjectSettings.parse({ editor: { lineSeparator: null } })).toStrictEqual({
      editor: { lineSeparator: null },
    });
  });

  test('keeps empty list', () => {
    expect(ProjectSettings.parse({ fileTree: { hidden: [] }, fileSystem: { exclusions: [] } })).toStrictEqual({
      fileTree: { hidden: [] },
      fileSystem: { exclusions: [] },
    });
  });

  test('dedupes hidden', () => {
    expect(ProjectSettings.parse({ fileTree: { hidden: ['dist/', 'dist/'] } }).fileTree?.hidden).toEqual(['dist/']);
  });
});
