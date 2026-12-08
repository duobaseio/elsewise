import { expect, onTestFinished, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { TargetRow } from '@/routes/settings/project/$daemon/$project/-target-select';
import { mount, PROJECT } from '../../../../../../project-page';
import { THEMES } from '../../../../../../sheet';

test.each(THEMES)('target select (%s)', async (theme) => {
  // The popup is portalled to the body, outside the sheet's brightness, so the page takes it as the app does.
  document.documentElement.dataset.brightness = theme;
  onTestFinished(() => {
    delete document.documentElement.dataset.brightness;
  });
  await mount(theme, {
    path: '/',
    entry: '',
    component: () => (
      <div className="p-8">
        <TargetRow project={PROJECT} />
      </div>
    ),
    width: 800,
    height: 240,
  });

  await userEvent.click(page.getByRole('combobox', { name: 'Scope' }));
  await expect.poll(() => document.querySelectorAll('[data-slot="combobox-content"] [role="option"]').length).toBe(3);

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`target-select-${theme}`);
});
