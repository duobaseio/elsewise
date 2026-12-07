import { PLATFORM } from '@elsewise/components/lib/platform';
import { describe, expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { mount, PANELS, sidebar } from '../../../../test/settings';

describe('ScopeSelect', () => {
  const LOCAL = { mac: 'This Mac', windows: 'This PC', linux: 'This machine' }[PLATFORM];

  function select() {
    return page.getByRole('combobox', { name: 'Settings for' });
  }

  test('names local scope', async () => {
    await mount(['/settings/local/terminal']);

    await expect.poll(() => select().element().textContent).toContain(LOCAL);
  });

  test('lists local, then projects', async () => {
    await mount(['/settings/local/terminal']);

    await select().click();

    await expect
      .poll(() =>
        page
          .getByRole('option')
          .elements()
          .map((option) => option.textContent),
      )
      .toEqual([LOCAL, 'Elsewise', 'Forui']);
  });

  test('opens project, naming it and listing its panels', async () => {
    const router = await mount(['/settings/local/terminal'], [PANELS]);
    await select().click();

    await page.getByRole('option', { name: 'Forui' }).click();

    await expect.element(page.getByRole('heading', { name: 'Workspace' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/settings/project/local/forui/workspace');
    await expect.poll(() => select().element().textContent).toContain('Forui');
    await expect.element(sidebar().getByRole('treeitem', { name: 'Workspace' })).toHaveAttribute('data-active');
    await expect.element(sidebar().getByRole('treeitem', { name: 'Owners' })).toBeVisible();
    await expect.element(sidebar().getByRole('treeitem', { name: 'Appearance' })).not.toBeInTheDocument();
  });

  test('returns to local', async () => {
    const router = await mount(['/settings/project/local/forui'], [PANELS]);
    await expect.element(sidebar().getByRole('treeitem', { name: 'Owners' })).toBeVisible();
    await select().click();

    await page.getByRole('option', { name: LOCAL }).click();

    await expect.element(page.getByRole('heading', { name: 'Appearance' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/settings/local/appearance');
  });

  test('finds project by name', async () => {
    await mount(['/settings/local/terminal']);
    await select().click();

    await page.getByRole('dialog').getByPlaceholder('Search').fill('for');

    await expect
      .poll(() =>
        page
          .getByRole('option')
          .elements()
          .map((option) => option.textContent),
      )
      .toEqual(['Forui']);
  });

  test('opens project for user', async () => {
    const router = await mount(['/settings/project/local/elsewise?target=workspace&workspace=feature']);
    await expect.poll(() => page.getByRole('combobox', { name: 'Scope' }).element().textContent).toContain('feature');
    await select().click();

    await page.getByRole('option', { name: 'Forui' }).click();

    await expect.poll(() => router.state.location.pathname).toBe('/settings/project/local/forui/workspace');
    await expect.poll(() => page.getByRole('combobox', { name: 'Scope' }).element().textContent).toContain('User');
  });
});
