import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { ProjectEditor } from '@/routes/settings/project/$daemon/$project/editor';
import { settlePreview } from '../../../../../../../preview';
import { mount } from '../../../../../../../project-page';
import { THEMES } from '../../../../../../../sheet';

test.each(THEMES)('project editor for workspace (%s)', async (theme) => {
  // Wide enough for the preview's longest line.
  await page.viewport(1700, 640);
  await mount(theme, {
    path: 'editor',
    entry: 'editor?target=workspace&workspace=main',
    component: ProjectEditor,
    width: 1700,
    height: 640,
  });
  await expect.element(page.getByRole('heading', { name: 'Editor' })).toBeVisible();
  await expect.poll(() => document.querySelector('[data-slot="page-rows"]')?.hasAttribute('inert')).toBe(true);
  await settlePreview();

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`editor-workspace-${theme}`);
});
