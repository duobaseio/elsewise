import { describe, expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { chevron, LANGUAGES, mount, PANELS, sidebar } from '../../../../test/settings';

describe('Item', () => {
  test('lists panels in panel under it, expanded on demand or when open', async () => {
    const router = await mount(['/settings'], [PANELS]);
    await expect.element(sidebar().getByRole('treeitem', { name: 'Words' })).toBeVisible();
    await expect.element(sidebar().getByRole('treeitem', { name: 'Spelling' })).not.toBeInTheDocument();

    await userEvent.click(chevron('Words'));
    await expect.element(sidebar().getByRole('treeitem', { name: 'Spelling' })).toBeVisible();

    await userEvent.dblClick(sidebar().getByRole('treeitem', { name: 'Words' }));
    await expect.element(sidebar().getByRole('treeitem', { name: 'Spelling' })).not.toBeInTheDocument();

    await router.navigate({ to: '/settings/local/$id', params: { id: '@example/words/spelling' } });
    await expect.element(sidebar().getByRole('treeitem', { name: 'Spelling' })).toHaveAttribute('data-active');
    await expect.poll(() => page.getByRole('main').element().textContent).toContain('Spelling');
  });

  test('expands and enters panel by arrows, opening each', async () => {
    const router = await mount(['/settings'], [PANELS]);
    sidebar().getByRole('treeitem', { name: 'Words' }).element().focus();

    await userEvent.keyboard('{ArrowRight}');
    await expect.element(sidebar().getByRole('treeitem', { name: 'Spelling' })).toBeVisible();
    await userEvent.keyboard('{ArrowRight}');
    await expect.element(sidebar().getByRole('treeitem', { name: 'Spelling' })).toHaveAttribute('data-active');
    expect(router.state.location.pathname).toBe('/settings/local/%40example%2Fwords%2Fspelling');
    await userEvent.keyboard('{ArrowLeft}');

    await expect.element(sidebar().getByRole('treeitem', { name: 'Words' })).toHaveFocus();
    await expect.element(sidebar().getByRole('treeitem', { name: 'Words' })).toHaveAttribute('data-active');
  });

  test('keeps focus on row opening split page', async () => {
    const router = await mount(['/settings/local/workspace']);
    sidebar().getByRole('treeitem', { name: 'Workspace' }).element().focus();

    await userEvent.keyboard('{ArrowDown}');
    await expect.poll(() => router.state.location.pathname).toBe('/settings/local/editor');
    await expect.element(page.getByRole('heading', { name: 'Editor' })).toBeVisible();

    await expect.element(sidebar().getByRole('treeitem', { name: 'Editor' })).toHaveFocus();
  });

  test('moves past add language by arrows', async () => {
    await mount(['/settings/local/editor/Markdown'], [], LANGUAGES);
    sidebar().getByRole('treeitem', { name: 'Markdown' }).element().focus();

    await userEvent.keyboard('{ArrowDown}');
    await expect.element(sidebar().getByRole('combobox', { name: 'Add language' })).toHaveFocus();
    await userEvent.keyboard('{ArrowUp}');

    await expect.element(sidebar().getByRole('treeitem', { name: 'Markdown' })).toHaveFocus();
    await expect.element(page.getByRole('listbox')).not.toBeInTheDocument();
  });

  test('shows open language page under editor', async () => {
    await mount(['/settings/local/editor/Markdown'], [], LANGUAGES);
    await expect.element(page.getByRole('heading', { name: 'Markdown' })).toBeVisible();
    await expect.element(sidebar().getByRole('treeitem', { name: 'Markdown' })).toHaveAttribute('data-active');
  });
});
