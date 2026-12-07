import { DEFAULT_DAEMON_SETTINGS, DEFAULT_FRONTEND_SETTINGS } from '@elsewise/frontend-plugin';
import { describe, expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { add, choose, mount, PAGES, target } from '../../../../../../../test/project-settings';

describe('ProjectWorkspace', () => {
  const prefix = () => page.getByRole('textbox', { name: 'Default branch prefix' });

  test('saves branch prefix locally on blur', async () => {
    const { save } = await mount(PAGES.workspace);

    await userEvent.fill(prefix(), 'matthias/');
    expect(save).not.toHaveBeenCalled();
    await userEvent.keyboard('{Enter}');

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(
      { daemon: 'local', project: 'forui' },
      { workspace: { defaultBranchPrefix: 'matthias/' } },
    );
    await expect.element(page.getByRole('button', { name: 'Reset Default branch prefix' })).toBeVisible();
  });

  test('saves branch prefix in workspace', async () => {
    const { update } = await mount(`${PAGES.workspace}?target=workspace&workspace=main`);
    await expect.poll(() => target().element().textContent).toContain('main');

    await userEvent.fill(prefix(), 'team/');
    await userEvent.keyboard('{Enter}');

    await expect.poll(() => update.mock.calls.length).toBe(1);
    expect(update).toHaveBeenCalledWith({
      projectId: 'forui',
      workspaceId: 'main',
      updates: [{ path: ['workspace', 'defaultBranchPrefix'], value: { case: 'json', value: '"team/"' } }],
    });
    await expect.element(prefix()).toHaveValue('team/');
  });

  test('resets branch prefix', async () => {
    const { save } = await mount(PAGES.workspace, { user: { workspace: { defaultBranchPrefix: 'matthias/' } } });
    await expect.element(prefix()).toHaveValue('matthias/');

    await userEvent.click(page.getByRole('button', { name: 'Reset Default branch prefix' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith({ daemon: 'local', project: 'forui' }, { workspace: {} });
    await expect.element(prefix()).toHaveValue(DEFAULT_FRONTEND_SETTINGS.workspace.defaultBranchPrefix);
  });

  test('disables exclusions for user', async () => {
    await mount(PAGES.workspace);
    expect(page.getByRole('textbox', { name: 'Add pattern' }).element().closest('[inert]')).not.toBeNull();

    await choose('main');

    await expect.poll(() => target().element().textContent).toContain('main');
    expect(page.getByRole('textbox', { name: 'Add pattern' }).element().closest('[inert]')).toBeNull();
  });

  test('saves exclusions in workspace', async () => {
    const { update } = await mount(`${PAGES.workspace}?target=workspace&workspace=feature`);
    await expect.poll(() => target().element().textContent).toContain('feature');

    await add('dist/');

    await expect.poll(() => update.mock.calls.length).toBe(1);
    expect(update).toHaveBeenCalledWith({
      projectId: 'forui',
      workspaceId: 'feature',
      updates: [
        {
          path: ['fileSystem', 'exclusions'],
          value: { case: 'json', value: JSON.stringify([...DEFAULT_DAEMON_SETTINGS.fileSystem.exclusions, 'dist/']) },
        },
      ],
    });
  });
});
