import { describe, expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { add, choose, HIDDEN, mount, PAGES, pattern, target } from '../../../../../../../test/project-settings';

describe('ProjectFileTree', () => {
  test('lists machine patterns while unset', async () => {
    await mount(PAGES.fileTree);

    for (const name of HIDDEN) {
      await expect.element(pattern(name)).toBeVisible();
    }
    await expect.element(page.getByRole('button', { name: 'Reset Hidden files' })).not.toBeInTheDocument();
  });

  test('saves patterns locally', async () => {
    const { save, update } = await mount(PAGES.fileTree);

    await add('dist/');

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(
      { daemon: 'local', project: 'forui' },
      { fileTree: { hidden: [...HIDDEN, 'dist/'] } },
    );
    expect(update).not.toHaveBeenCalled();
    await expect.element(page.getByRole('button', { name: 'Reset Hidden files' })).toBeVisible();
  });

  test('saves patterns in workspace', async () => {
    const { save, update } = await mount(`${PAGES.fileTree}?target=workspace&workspace=feature`);
    await expect.poll(() => target().element().textContent).toContain('feature');

    await add('dist/');

    await expect.poll(() => update.mock.calls.length).toBe(1);
    expect(update).toHaveBeenCalledWith({
      projectId: 'forui',
      workspaceId: 'feature',
      updates: [{ path: ['fileTree', 'hidden'], value: { case: 'json', value: JSON.stringify([...HIDDEN, 'dist/']) } }],
    });
    expect(save).not.toHaveBeenCalled();
    await expect.element(pattern('dist/')).toBeVisible();
  });

  test('lists patterns of each target', async () => {
    await mount(PAGES.fileTree, {
      user: { fileTree: { hidden: ['mine/'] } },
      main: { fileTree: { hidden: ['ours/'] } },
    });
    await expect.element(pattern('mine/')).toBeVisible();

    await choose('main');

    await expect.element(pattern('ours/')).toBeVisible();
    await expect.element(pattern('mine/')).not.toBeInTheDocument();
  });

  test('resets local patterns to machine patterns', async () => {
    const { save } = await mount(PAGES.fileTree, { user: { fileTree: { hidden: ['mine/'] } } });
    await expect.element(pattern('mine/')).toBeVisible();

    await userEvent.click(page.getByRole('button', { name: 'Reset Hidden files' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith({ daemon: 'local', project: 'forui' }, { fileTree: {} });
    await expect.element(pattern('mine/')).not.toBeInTheDocument();
    for (const name of HIDDEN) {
      await expect.element(pattern(name)).toBeVisible();
    }
  });

  test('resets workspace patterns', async () => {
    const { update } = await mount(`${PAGES.fileTree}?target=workspace&workspace=main`, {
      main: { fileTree: { hidden: ['ours/'] } },
    });
    await expect.element(pattern('ours/')).toBeVisible();

    await userEvent.click(page.getByRole('button', { name: 'Reset Hidden files' }));

    await expect.poll(() => update.mock.calls.length).toBe(1);
    expect(update).toHaveBeenCalledWith({
      projectId: 'forui',
      workspaceId: 'main',
      updates: [{ path: ['fileTree', 'hidden'], value: { case: 'unset', value: {} } }],
    });
    await expect.element(pattern('ours/')).not.toBeInTheDocument();
  });
});
