import { describe, expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { choose, mount, PAGES, target } from '../../../../../../test/project-settings';

describe('TargetSelect', () => {
  test('edits user settings by default', async () => {
    await mount(PAGES.fileTree);

    await expect.poll(() => target().element().textContent).toContain('User');
  });

  test('lists user before workspaces', async () => {
    await mount(PAGES.fileTree);

    await userEvent.click(target());

    await expect
      .poll(() =>
        [...document.querySelectorAll('[data-slot="combobox-content"] [role="option"]')].map(
          (option) => option.textContent,
        ),
      )
      .toEqual(['User', 'main', 'feature']);
  });

  test('edits chosen workspace, staying on page', async () => {
    const { router } = await mount(PAGES.fileTree);

    await choose('feature');

    await expect.poll(() => target().element().textContent).toContain('feature');
    expect(router.state.location.search).toEqual({ target: 'workspace', workspace: 'feature' });
    expect(router.state.location.pathname).toBe(PAGES.fileTree);
  });

  test('edits user settings again, dropping workspace', async () => {
    const { router } = await mount(`${PAGES.fileTree}?target=workspace&workspace=feature`);
    await expect.poll(() => target().element().textContent).toContain('feature');

    await choose('User');

    await expect.poll(() => target().element().textContent).toContain('User');
    expect(router.state.location.search).toEqual({ target: 'user' });
  });

  test('edits main workspace for unknown one', async () => {
    await mount(`${PAGES.fileTree}?target=workspace&workspace=gone`);

    await expect.poll(() => target().element().textContent).toContain('main');
  });

  test('keeps target across pages', async () => {
    await mount(`${PAGES.fileTree}?target=workspace&workspace=feature`);
    await expect.poll(() => target().element().textContent).toContain('feature');

    await userEvent.click(page.getByRole('treeitem', { name: 'Workspace' }));

    await expect.element(page.getByRole('heading', { name: 'Workspace' })).toBeVisible();
    await expect.poll(() => target().element().textContent).toContain('feature');
  });

  test.each([
    ['Editor', PAGES.editor],
    ['Terminal', PAGES.terminal],
  ])('opens %s for workspace, disabled', async (name, path) => {
    const { router } = await mount(`${PAGES.fileTree}?target=workspace&workspace=main`);

    await userEvent.click(page.getByRole('treeitem', { name }));

    await expect.element(page.getByRole('heading', { name })).toBeVisible();
    expect(router.state.location.pathname).toBe(path);
    await expect.poll(() => document.querySelector('[data-slot="page-rows"]')?.hasAttribute('inert')).toBe(true);
  });

  test('disables open page that workspace cannot hold', async () => {
    const { router } = await mount(PAGES.editor);
    const rows = () => document.querySelector('[data-slot="page-rows"]');
    expect(rows()).toBeNull();

    await choose('main');

    await expect.poll(() => rows()?.hasAttribute('inert')).toBe(true);
    expect(router.state.location.pathname).toBe(PAGES.editor);
    await expect.element(page.getByRole('heading', { name: 'Editor' })).toBeVisible();

    await choose('User');

    await expect.poll(() => rows()).toBeNull();
  });
});

describe('useTarget', () => {
  test('suspends until workspaces load', async () => {
    const workspaces = Promise.withResolvers<void>();
    const { save } = await mount(`${PAGES.workspace}?target=workspace&workspace=main`, {
      workspaces: workspaces.promise,
    });
    await expect.element(page.getByRole('treeitem', { name: 'Workspace' })).toBeVisible();

    expect(page.getByRole('textbox', { name: 'Default branch prefix' }).query()).toBeNull();
    expect(target().query()).toBeNull();
    expect(save).not.toHaveBeenCalled();

    workspaces.resolve();

    await expect.poll(() => target().element().textContent).toContain('main');
    await expect.element(page.getByRole('textbox', { name: 'Default branch prefix' })).toBeVisible();
  });
});
