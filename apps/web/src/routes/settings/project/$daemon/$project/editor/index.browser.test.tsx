import { DEFAULT_FRONTEND_SETTINGS } from '@elsewise/frontend-plugin';
import { describe, expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { mount, PAGES } from '../../../../../../../test/project-settings';

describe('ProjectEditor', () => {
  const width = () => page.getByRole('textbox', { name: 'Tab width' });

  test('previews code with project tab width', async () => {
    await mount(PAGES.editor, { user: { editor: { tabSize: 2 } } });

    await expect.poll(() => document.querySelector('[data-slot="split-page"] .cm-content')).not.toBeNull();
    const content = document.querySelector('[data-slot="split-page"] .cm-content');
    expect(content === null ? undefined : getComputedStyle(content).tabSize).toBe('2');
  });

  test('saves tab width locally, keeping language overrides', async () => {
    const { save } = await mount(PAGES.editor, { user: { editor: { languages: { Go: { tabSize: 8 } } } } });
    await expect.element(width()).toHaveValue(String(DEFAULT_FRONTEND_SETTINGS.editor.tabSize));

    await userEvent.fill(width(), '2');

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(
      { daemon: 'local', project: 'forui' },
      { editor: { languages: { Go: { tabSize: 8 } }, tabSize: 2 } },
    );
  });

  test('saves tab width, keeping visual guides', async () => {
    const { save } = await mount(PAGES.editor, { user: { editor: { tabSize: 2, visualGuides: [100] } } });
    await expect.element(width()).toHaveValue('2');

    await userEvent.fill(width(), '8');

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(
      { daemon: 'local', project: 'forui' },
      { editor: { tabSize: 8, visualGuides: [100] } },
    );
  });

  test('resets tab width', async () => {
    const { save } = await mount(PAGES.editor, { user: { editor: { tabSize: 2 } } });
    await expect.element(width()).toHaveValue('2');

    await userEvent.click(page.getByRole('button', { name: 'Reset Tab width' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith({ daemon: 'local', project: 'forui' }, { editor: {} });
    await expect.element(width()).toHaveValue(String(DEFAULT_FRONTEND_SETTINGS.editor.tabSize));
  });

  test('shows only tab width and visual guides', async () => {
    await mount(PAGES.editor);

    await expect.element(page.getByText('Visual guides')).toBeVisible();
    await expect.element(page.getByText('Indent with')).not.toBeInTheDocument();
    await expect.element(page.getByText('Line endings')).not.toBeInTheDocument();
  });
});
