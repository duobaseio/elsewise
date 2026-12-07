import { describe, expect, test } from 'vitest';
import { ProjectSettings } from './project-settings';

describe('ProjectSettings', () => {
  test('keeps valid settings', () => {
    const settings = {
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
    expect(ProjectSettings.parse({ fileTree: {}, workspace: {} })).toStrictEqual({ fileTree: {}, workspace: {} });
  });

  test('drops invalid value', () => {
    expect(
      ProjectSettings.parse({ fileTree: { hidden: [''] }, workspace: { defaultBranchPrefix: 'feature/' } }),
    ).toStrictEqual({ fileTree: {}, workspace: { defaultBranchPrefix: 'feature/' } });
  });

  test.each([null, 'none', []])('drops section of %j', (section) => {
    expect(ProjectSettings.parse({ fileTree: section, workspace: { defaultBranchPrefix: '' } })).toStrictEqual({
      workspace: { defaultBranchPrefix: '' },
    });
  });

  test('drops unknown keys', () => {
    expect(
      ProjectSettings.parse({
        editor: { tabSize: 2 },
        workspace: { closeActivation: 'left', defaultBranchPrefix: '' },
      }),
    ).toStrictEqual({ workspace: { defaultBranchPrefix: '' } });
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
