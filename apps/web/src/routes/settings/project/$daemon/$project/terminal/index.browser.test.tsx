import { describe, expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { mount, PAGES } from '../../../../../../../test/project-settings';

describe('ProjectTerminal', () => {
  test('saves variable locally', async () => {
    const { save } = await mount(PAGES.terminal);

    await userEvent.click(page.getByRole('button', { name: 'Add variable' }));
    await userEvent.keyboard('EDITOR{Tab}vim{Enter}');

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(
      { daemon: 'local', project: 'forui' },
      { terminal: { environment: { EDITOR: 'vim' } } },
    );
  });

  test('removes environment once empty', async () => {
    const { save } = await mount(PAGES.terminal, { user: { terminal: { environment: { EDITOR: 'vim' } } } });

    await userEvent.click(page.getByRole('button', { name: 'Reset Environment' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith({ daemon: 'local', project: 'forui' }, { terminal: {} });
  });
});
