import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { ProjectLanguage } from '@/routes/settings/project/$daemon/$project/editor/$language';
import { settlePreview } from '../../../../../../../preview';
import { mount } from '../../../../../../../project-page';
import { THEMES } from '../../../../../../../sheet';

test.each(THEMES)('project language (%s)', async (theme) => {
  // Wide enough for the preview's longest line.
  await page.viewport(1700, 640);
  await mount(theme, {
    path: 'editor/$language',
    entry: 'editor/Go',
    component: ProjectLanguage,
    user: { editor: { languages: { Go: {} } } },
    width: 1700,
    height: 640,
  });
  await expect.element(page.getByRole('heading', { name: 'Go' })).toBeVisible();
  await settlePreview();

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`language-${theme}`);
});
