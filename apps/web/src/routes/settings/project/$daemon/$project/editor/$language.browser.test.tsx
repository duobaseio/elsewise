import { DEFAULT_FRONTEND_SETTINGS } from '@elsewise/frontend-plugin';
import { describe, expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { mount, PAGES, PROJECT, target } from '../../../../../../../test/project-settings';

describe('ProjectLanguage', () => {
  const GO = `${PROJECT}/editor/Go`;
  const width = () => page.getByRole('textbox', { name: 'Tab width' });

  test('lists languages of project under Editor', async () => {
    await mount(PAGES.editor, { user: { editor: { languages: { Go: {}, Rust: {} } } } });

    await expect.element(page.getByRole('treeitem', { name: 'Go' })).toBeVisible();
    await expect.element(page.getByRole('treeitem', { name: 'Rust' })).toBeVisible();
  });

  test('adds language without override, opening it', async () => {
    const { router, save } = await mount(PAGES.editor, { user: { editor: { tabSize: 2 } } });

    await userEvent.click(page.getByRole('combobox', { name: 'Add language' }));
    await userEvent.fill(page.getByPlaceholder('Search languages'), 'Go');
    await userEvent.click(page.getByRole('option', { name: 'Go', exact: true }));

    await expect.element(page.getByRole('heading', { name: 'Go' })).toBeVisible();
    expect(router.state.location.pathname).toBe(GO);
    await expect.element(page.getByRole('treeitem', { name: 'Go' })).toHaveAttribute('data-active');
    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(
      { daemon: 'local', project: 'forui' },
      { editor: { tabSize: 2, languages: { Go: {} } } },
    );
  });

  test('shows project value until language overrides it', async () => {
    await mount(GO, { user: { editor: { tabSize: 2, languages: { Go: {} } } } });

    await expect.element(width()).toHaveValue('2');
    await expect.element(page.getByRole('button', { name: 'Reset Tab width' })).not.toBeInTheDocument();
  });

  test('saves override under language only', async () => {
    const { save } = await mount(GO, { user: { editor: { tabSize: 2, languages: { Go: {} } } } });
    await expect.element(width()).toHaveValue('2');

    await userEvent.fill(width(), '8');

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(
      { daemon: 'local', project: 'forui' },
      { editor: { tabSize: 2, languages: { Go: { tabSize: 8 } } } },
    );
    await expect.element(page.getByRole('button', { name: 'Reset Tab width' })).toBeVisible();
  });

  test('resets override, keeping language', async () => {
    const { save } = await mount(GO, { user: { editor: { languages: { Go: { tabSize: 8 } } } } });
    await expect.element(width()).toHaveValue('8');

    await userEvent.click(page.getByRole('button', { name: 'Reset Tab width' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith({ daemon: 'local', project: 'forui' }, { editor: { languages: { Go: {} } } });
    await expect.element(width()).toHaveValue(String(DEFAULT_FRONTEND_SETTINGS.editor.tabSize));
  });

  test('removes language, returning to Editor', async () => {
    const { router, save } = await mount(GO, { user: { editor: { languages: { Go: { tabSize: 8 } } } } });

    await userEvent.click(page.getByRole('button', { name: 'Remove language' }));

    await expect.element(page.getByRole('heading', { name: 'Editor' })).toBeVisible();
    expect(router.state.location.pathname).toBe(PAGES.editor);
    expect(save).toHaveBeenCalledWith({ daemon: 'local', project: 'forui' }, { editor: { languages: {} } });
    await expect.element(page.getByRole('treeitem', { name: 'Go' })).not.toBeInTheDocument();
  });

  test('redirects to language listed as', async () => {
    const { router } = await mount(`${PROJECT}/editor/JSX`, { user: { editor: { languages: { JavaScript: {} } } } });

    expect(router.state.location.pathname).toBe(`${PROJECT}/editor/JavaScript`);
  });

  test('redirects to Editor for language not added', async () => {
    const { router } = await mount(GO);

    await expect.element(page.getByRole('heading', { name: 'Editor' })).toBeVisible();
    expect(router.state.location.pathname).toBe(PAGES.editor);
  });

  test('disables rows for workspace', async () => {
    await mount(`${GO}?target=workspace&workspace=main`, { user: { editor: { languages: { Go: {} } } } });

    await expect.poll(() => document.querySelector('[data-slot="page-rows"]')?.hasAttribute('inert')).toBe(true);
    await expect.element(target()).toBeEnabled();
  });
});
