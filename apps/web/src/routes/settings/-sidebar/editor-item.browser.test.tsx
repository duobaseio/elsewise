import { describe, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { LANGUAGES, mount, sidebar } from '../../../../test/settings';

describe('AddLanguage', () => {
  test('saves language without override, excluding listed and those listed under another, and opens it', async () => {
    const save = vi.fn(async () => {});
    window.bridge = {
      settings: {
        frontend: async () => LANGUAGES,
        setFrontend: save,
        userProject: async () => ({}),
        setUserProject: async () => {},
        deleteUserProject: async () => {},
        pluginFrontend: async () => ({}),
        setPluginFrontend: async () => {},
        pluginUserProject: async () => ({}),
        setPluginUserProject: async () => {},
        userThemes: async () => [],
        setUserTheme: async () => {},
        deleteUserTheme: async () => {},
        userKeymaps: async () => [],
        setUserKeymap: async () => {},
        deleteUserKeymap: async () => {},
        userSystemIconThemes: async () => [],
        userFileIconThemes: async () => [],
        onChange: () => {},
      },
    };
    const router = await mount(['/settings/local/editor'], [], LANGUAGES);
    await userEvent.click(sidebar().getByRole('combobox', { name: 'Add language' }));
    await userEvent.fill(page.getByPlaceholder('Search languages'), 'J');

    const options = page
      .getByRole('option')
      .elements()
      .map((option) => option.textContent);
    expect(options).toContain('Java');
    expect(options).not.toContain('JavaScript/JSX');
    expect(options).not.toContain('JSX');

    await userEvent.click(page.getByRole('option', { name: 'Java', exact: true }));

    await expect.element(page.getByRole('heading', { name: 'Java' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/settings/local/editor/Java');
    await expect.element(sidebar().getByRole('treeitem', { name: 'Java' })).toHaveAttribute('data-active');
    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith({
      ...LANGUAGES,
      editor: { ...LANGUAGES.editor, languages: { ...LANGUAGES.editor.languages, Java: {} } },
    });
  });
});
