import { DEFAULT_FRONTEND_SETTINGS } from '@elsewise/frontend-plugin';
import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { frontendSettingsQuery, resolveFrontendSettings } from '@/settings/settings';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('frontendSettingsQuery', () => {
  test('returns defaults without bridge', async () => {
    vi.stubGlobal('window', {});

    await expect(new QueryClient().query(frontendSettingsQuery)).resolves.toBe(DEFAULT_FRONTEND_SETTINGS);
  });
});

describe('resolveFrontendSettings', () => {
  const frontend = {
    ...DEFAULT_FRONTEND_SETTINGS,
    editor: { ...DEFAULT_FRONTEND_SETTINGS.editor, tabSize: 4, visualGuides: [120], languages: { Go: { tabSize: 8 } } },
    fileTree: { ...DEFAULT_FRONTEND_SETTINGS.fileTree, hidden: ['.git/'] },
    workspace: { ...DEFAULT_FRONTEND_SETTINGS.workspace, defaultBranchPrefix: 'me/' },
  };

  test('returns frontend settings without project settings', () => {
    expect(resolveFrontendSettings(frontend, undefined, undefined)).toBe(frontend);
  });

  test('takes project value over frontend', () => {
    const resolved = resolveFrontendSettings(
      frontend,
      { fileTree: { hidden: ['dist/'] }, workspace: { defaultBranchPrefix: 'feature/' } },
      {},
    );

    expect(resolved.fileTree.hidden).toEqual(['dist/']);
    expect(resolved.workspace.defaultBranchPrefix).toBe('feature/');
  });

  test('takes user value over project', () => {
    const resolved = resolveFrontendSettings(
      frontend,
      { fileTree: { hidden: ['dist/'] }, workspace: { defaultBranchPrefix: 'feature/' } },
      { fileTree: { hidden: [] }, workspace: { defaultBranchPrefix: '' } },
    );

    expect(resolved.fileTree.hidden).toEqual([]);
    expect(resolved.workspace.defaultBranchPrefix).toBe('');
  });

  test('keeps frontend value project settings leave out', () => {
    const resolved = resolveFrontendSettings(frontend, { fileTree: {} }, { editor: {}, workspace: {} });

    expect(resolved).toEqual(frontend);
  });

  test('takes user editor values', () => {
    const { editor } = resolveFrontendSettings(frontend, {}, { editor: { tabSize: 2, visualGuides: [80] } });

    expect(editor.tabSize).toBe(2);
    expect(editor.visualGuides).toEqual([80]);
    expect(editor.indentUnit).toBe(frontend.editor.indentUnit);
  });

  test('merges user language values into frontend language', () => {
    const { editor } = resolveFrontendSettings(
      frontend,
      {},
      { editor: { languages: { Go: { visualGuides: [100] }, Rust: { tabSize: 3 } } } },
    );

    expect(editor.languages.Go).toEqual({ tabSize: 8, visualGuides: [100] });
    expect(editor.languages.Rust).toEqual({ tabSize: 3 });
  });

  test('keeps frontend language value over user general value', () => {
    const { editor } = resolveFrontendSettings(frontend, {}, { editor: { tabSize: 2 } });

    expect(editor.languages.Go?.tabSize).toBe(8);
  });
});
