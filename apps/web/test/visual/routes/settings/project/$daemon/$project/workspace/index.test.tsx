import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { ProjectWorkspace } from '@/routes/settings/project/$daemon/$project/workspace';
import { mount } from '../../../../../../../project-page';
import { THEMES } from '../../../../../../../sheet';

test.each(THEMES)('project workspace for user (%s)', async (theme) => {
  await mount(theme, { path: 'workspace', entry: 'workspace', component: ProjectWorkspace, width: 800 });
  await expect.element(page.getByRole('combobox', { name: 'Scope' })).toBeVisible();
  await expect.element(page.getByRole('textbox', { name: 'Add pattern' })).toBeInTheDocument();

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`workspace-user-${theme}`);
});
